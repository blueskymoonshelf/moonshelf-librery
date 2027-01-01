import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { track, analytics, bangkokTime } from '../src/stats.js'

const at = Date.parse('2027-01-01T16:59:59.999Z')
test('Thai calendar changes day exactly at 17:00 UTC', () => {
  assert.equal(bangkokTime(at).hour, 23)
  assert.deepEqual(bangkokTime(at + 1), { day: bangkokTime(at).day + 1, hour: 0 })
})
test('deduplicated audience, cumulative hours, daily ranges and chapter rankings', async () => {
  const raw = new DatabaseSync(':memory:')
  raw.exec(`CREATE TABLE books(id TEXT PRIMARY KEY,title TEXT,cover TEXT,published INTEGER);
  CREATE TABLE chapters(id TEXT PRIMARY KEY,book TEXT,released INTEGER,views INTEGER DEFAULT 0);
  INSERT INTO books VALUES ('a','Alpha','a',1),('b','Beta','b',1),('c','Draft','c',0);
  INSERT INTO chapters(id,book,released) VALUES('1','a',0),('2','a',0),('3','b',0),('4','c',0),('5','b',${at + 5000});`)
  const migration = readFileSync('migrations/0004_analytics.sql', 'utf8')
  raw.exec(migration)
  raw.prepare('UPDATE analytics_start SET stamp=?').run(at - 3600000)
  raw.exec(migration)
  const db = {
    prepare(query) {
      const stmt = raw.prepare(query)
      const bind = (...args) => ({ execute: () => stmt.all(...args) })
      return { ...bind(), bind }
    },
    async batch(cmds) {
      return cmds.map((c) => ({ results: c.execute() }))
    },
  }
  await track(db, at - 3600000, 'violet')
  await track(db, at, 'violet')
  await track(db, at, 'violet', '1')
  await track(db, at, 'violet', '2')
  await track(db, at, 'violet', '2')
  await track(db, at, 'gold', '3')
  await track(db, at, 'red')
  for (const invalid of ['4', '5', 'unknown']) await track(db, at, 'invalid', invalid)
  const data = await analytics(db, at, 1)
  assert.deepEqual(data.today, { day: bangkokTime(at).day, visitors: 3, readers: 2, opens: 4 })
  assert.deepEqual(data.points[21], null)
  assert.deepEqual(data.points[22], { slot: 22, visitors: 1, readers: 0 })
  assert.deepEqual(data.points[23], { slot: 23, visitors: 3, readers: 2 })
  assert.deepEqual(
    data.ranking.map((x) => [x.id, x.opens]),
    [
      ['a', 3],
      ['b', 1],
    ],
  )
  await track(db, at + 1, 'violet', '3')
  const next = await analytics(db, at + 1, 1)
  assert.equal(next.points[1], null)
  assert.equal(next.today.visitors, 1)
  assert.equal(next.today.readers, 1)
  assert.equal(next.ranking.length, 1)
  const week = await analytics(db, at + 1, 7)
  assert.deepEqual(
    week.points.map((x) => x?.visitors ?? null),
    [null, null, null, null, null, 3, 1],
  )
  assert.equal(week.ranking[1].opens, 2)
  await track(db, at + 86400001, null, '3')
  const legacy = await analytics(db, at + 86400001, 1)
  assert.equal(legacy.today.opens, 1)
  assert.equal(legacy.today.visitors, 0)
  const month = await analytics(db, at + 30 * 86400000, 30)
  assert.equal(month.points.length, 30)
  assert.equal(month.points.at(-1).visitors, 0)
  assert.equal(month.ranking.length, 1)
  assert.equal(month.ranking[0].id, 'b')
  raw.close()
})
