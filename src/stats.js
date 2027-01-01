const HOUR = 3600000
const DAY = 24 * HOUR
export function bangkokTime(stamp) {
  const local = stamp + 7 * HOUR
  return { day: Math.floor(local / DAY), hour: Math.floor(local / HOUR) % 24 }
}

// A refresh cannot add a second visitor. A direct chapter link also counts as an arrival.
// The conditional insert and chapter update run in a single D1 transaction.
export async function track(db, stamp, visitor, chapter) {
  const { day, hour } = bangkokTime(stamp)
  const statements = []
  const valid =
    'SELECT c.book FROM chapters c JOIN books b ON b.id=c.book WHERE c.id=? AND c.released<=? AND b.published=1'
  const params = chapter ? [chapter, stamp] : []
  if (visitor) {
    const read = chapter ? hour : null
    statements.push(
      db
        .prepare(
          `INSERT INTO audience_days(day,visitor,arrival,first_read)
      SELECT ?,?,?,? WHERE ${chapter ? 'EXISTS (' + valid + ')' : '1'}
      ON CONFLICT(day,visitor) DO UPDATE SET first_read=excluded.first_read
      WHERE audience_days.first_read IS NULL AND excluded.first_read IS NOT NULL`,
        )
        .bind(day, visitor, hour, read, ...params),
    )
  }
  if (chapter) {
    statements.push(
      db
        .prepare(
          `INSERT INTO title_opens(day,book,opens) SELECT ?,book,1 FROM (${valid}) WHERE 1
        ON CONFLICT(day,book) DO UPDATE SET opens=opens+1`,
        )
        .bind(day, ...params),
      db
        .prepare(
          'UPDATE chapters SET views=views+1 WHERE id=? AND released<=? AND book IN (SELECT id FROM books WHERE published=1)',
        )
        .bind(...params),
    )
  }
  // Remove old rows in bounded batches. Counts are never sampled.
  if (Math.random() < 0.05) {
    for (const [table, key] of [
      ['audience_days', 'visitor'],
      ['title_opens', 'book'],
    ]) {
      statements.push(
        db
          .prepare(
            `DELETE FROM ${table} WHERE (day,${key}) IN
        (SELECT day,${key} FROM ${table} WHERE day<? LIMIT 500)`,
          )
          .bind(day - 29),
      )
    }
  }
  await db.batch(statements)
}

export async function analytics(db, stamp, days) {
  const { day, hour } = bangkokTime(stamp)
  const start = day - days + 1
  const [since, totals, opens, ranking, arrivals, reads] = (
    await db.batch([
      db.prepare('SELECT stamp FROM analytics_start WHERE id=1'),
      db
        .prepare(
          `SELECT day,count(*) AS visitors,count(first_read) AS readers
      FROM audience_days WHERE day BETWEEN ? AND ? GROUP BY day`,
        )
        .bind(start, day),
      db.prepare('SELECT coalesce(sum(opens),0) AS n FROM title_opens WHERE day=?').bind(day),
      db
        .prepare(
          `SELECT b.id,b.title,b.cover,sum(t.opens) AS opens FROM title_opens t JOIN books b ON b.id=t.book
      WHERE t.day BETWEEN ? AND ? GROUP BY b.id ORDER BY opens DESC,b.title,b.id LIMIT 10`,
        )
        .bind(start, day),
      ...(days === 1
        ? [
            db
              .prepare(
                'SELECT arrival AS slot,count(*) AS n FROM audience_days WHERE day=? GROUP BY arrival',
              )
              .bind(day),
            db
              .prepare(
                'SELECT first_read AS slot,count(*) AS n FROM audience_days WHERE day=? AND first_read IS NOT NULL GROUP BY first_read',
              )
              .bind(day),
          ]
        : []),
    ])
  ).map((r) => r.results)
  const startedAt = since[0].stamp
  const first = bangkokTime(startedAt)
  const daily = (d) => totals.find((row) => row.day === d) || { day: d, visitors: 0, readers: 0 }
  let visitors = 0,
    readers = 0
  const points =
    days === 1
      ? Array.from({ length: 24 }, (_, slot) => {
          if (slot > hour || (first.day === day && slot < first.hour)) return null
          visitors += arrivals.find((row) => row.slot === slot)?.n || 0
          readers += reads.find((row) => row.slot === slot)?.n || 0
          return { slot, visitors, readers }
        })
      : Array.from({ length: days }, (_, i) => (start + i < first.day ? null : daily(start + i)))
  return { stamp, startedAt, today: { ...daily(day), opens: opens[0].n }, days, points, ranking }
}
