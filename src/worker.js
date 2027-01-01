import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'
import { bodyLimit } from 'hono/body-limit'
import { genres, maxImage, maxPages, stretch, hex } from './shared.js'
import { analytics, bangkokTime, track } from './stats.js'
import { installRecovery } from './recovery.js'
import { installMailbox, receiveMail, acceptRelay } from './mail.js'

const app = new Hono()
const uid = () => crypto.randomUUID()
const now = () => Date.now()
const digest = async (v) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)))
const sql = (c, query, ...params) => c.env.DB.prepare(query).bind(...params)
const all = async (...args) => (await sql(...args).all()).results
const one = (...args) => sql(...args).first()
const run = (...args) => sql(...args).run()
function check(condition, message = 'ข้อมูลไม่ถูกต้อง', status = 400) {
  if (!condition) throw new HTTPException(status, { message })
}
function field(value, max, required = true) {
  check(typeof value === 'string' && value.length <= max && (!required || value.trim()))
  return value.trim()
}
const ok = (c) => c.json({ ok: true })
function member(c) {
  const u = c.get('user')
  check(u, 'กรุณาเข้าสู่ระบบ', 401)
  return u
}
function admin(c) {
  const user = member(c)
  check(user.admin, 'เฉพาะผู้ดูแลระบบ', 403)
  return user
}
async function limit(c, key, count, ms = 60000) {
  const bucket = Math.floor(now() / ms)
  const row = await one(
    c,
    'INSERT INTO limits VALUES(?,1,?) ON CONFLICT(id) DO UPDATE SET n=n+1 RETURNING n',
    key + ':' + bucket,
    (bucket + 1) * ms,
  )
  check(row.n <= count, 'ทำรายการบ่อยเกินไป ลองอีกครั้งภายหลัง', 429)
  if (Math.random() < 0.02) await run(c, 'DELETE FROM limits WHERE expires<?', now())
}
app.onError((e, c) => {
  if (e instanceof HTTPException) return c.json({ error: e.message }, e.status)
  if (e instanceof SyntaxError) return c.json({ error: 'รูปแบบข้อมูลไม่ถูกต้อง' }, 400)
  if (String(e.message).includes('UNIQUE constraint'))
    return c.json({ error: 'ชื่อผู้ใช้หรือเลขตอนนี้มีอยู่แล้ว' }, 409)
  console.error({ route: c.req.routePath, type: e.name, reason: String(e.message).split(':')[0] })
  return c.json({ error: 'ระบบขัดข้อง กรุณาลองอีกครั้ง' }, 500)
})
app.use(
  '/api/*',
  bodyLimit({ maxSize: maxImage, onError: (c) => c.json({ error: 'ไฟล์เกิน 8 MB' }, 413) }),
)
// This optional, secret-authenticated relay has no cookie/session privileges.
app.post('/api/mail/incoming', acceptRelay)
app.use('/api/*', async (c, next) => {
  c.header('Cache-Control', 'no-store')
  if (c.req.method !== 'GET') {
    check(
      c.req.header('Origin') === new URL(c.req.url).origin && c.req.header('X-Moon') === '1',
      'คำขอไม่ถูกต้อง',
      403,
    )
    if (c.req.path !== '/api/admin/upload')
      check(Number(c.req.header('content-length') || 0) <= 64000, 'ข้อมูลใหญ่เกินไป', 413)
  }
  const token = getCookie(c, 'ms_session')
  if (token) {
    const id = await digest(token)
    c.set('session', id)
    c.set(
      'user',
      await one(
        c,
        'SELECT u.id,u.name,u.admin FROM users u JOIN sessions s ON u.id=s.user WHERE s.id=? AND s.expires>? AND u.blocked=0',
        id,
        now(),
      ),
    )
  }
  if (c.req.path.startsWith('/api/admin/')) admin(c)
  await next()
})

installRecovery(app, { sql, one, run, check, member, limit, digest, ok, uid, now })
installMailbox(app, { one, all, run, check, member, admin, limit, field, uid, now, ok })

app.post('/api/auth/:mode', async (c) => {
  const mode = c.req.param('mode')
  if (mode === 'logout') {
    if (c.get('session')) await run(c, 'DELETE FROM sessions WHERE id=?', c.get('session'))
    deleteCookie(c, 'ms_session', { path: '/' })
    return ok(c)
  }
  check(['login', 'signup', 'setup'].includes(mode))
  const ip = await digest(c.req.header('CF-Connecting-IP') || 'dev')
  await limit(c, 'auth:' + ip, 15, 300000)
  const data = await c.req.json()
  if (mode === 'setup') {
    const u = member(c)
    const result = await c.env.DB.batch([
      sql(
        c,
        'UPDATE users SET admin=1 WHERE id=? AND EXISTS(SELECT 1 FROM setup WHERE code=?)',
        u.id,
        field(data.code, 64),
      ),
      sql(c, 'DELETE FROM setup WHERE code=?', data.code.trim()),
    ])
    check(result[0].meta.changes === 1, 'รหัสไม่ถูกต้องหรือถูกใช้ไปแล้ว', 403)
    return ok(c)
  }
  const name = field(data.name, 32).toLowerCase()
  check(/^[a-z0-9_]{3,32}$/.test(name), 'ใช้ a-z, 0-9 หรือ _ จำนวน 3–32 ตัว')
  check(/^[a-f0-9]{64}$/.test(data.proof))
  const existing = await one(c, 'SELECT id,salt,hash,blocked FROM users WHERE name=?', name)
  const salt = existing?.salt || uid()
  // The client already stretches the password. Re-salt independently before persistence.
  const hash = await stretch(data.proof, salt, 12000)
  let id = existing?.id
  if (mode === 'signup') {
    check(!existing, 'ชื่อผู้ใช้นี้ถูกใช้แล้ว', 409)
    id = uid()
    await run(
      c,
      'INSERT INTO users(id,name,salt,hash,joined) VALUES(?,?,?,?,?)',
      id,
      name,
      salt,
      hash,
      now(),
    )
  } else {
    const enc = new TextEncoder()
    check(
      existing &&
        !existing.blocked &&
        crypto.subtle.timingSafeEqual(enc.encode(hash), enc.encode(existing.hash)),
      'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง',
      401,
    )
  }
  const token = uid() + uid(),
    ttl = 30 * 86400
  const login = await c.env.DB.batch([
    sql(c, 'DELETE FROM sessions WHERE expires<=?', now()),
    sql(
      c,
      'INSERT INTO sessions SELECT ?,id,? FROM users WHERE id=? AND salt=? AND blocked=0',
      await digest(token),
      now() + ttl * 1000,
      id,
      salt,
    ),
  ])
  check(login[1].meta.changes === 1, 'กรุณาเข้าสู่ระบบใหม่', 401)
  setCookie(c, 'ms_session', token, {
    path: '/',
    httpOnly: true,
    secure: new URL(c.req.url).protocol === 'https:',
    sameSite: 'Lax',
    maxAge: ttl,
  })
  return ok(c)
})

app.get('/api/me', async (c) => {
  const user = c.get('user')
  if (!user) return c.json({ user: null })
  const [s, h, mail] = await c.env.DB.batch([
    sql(c, 'SELECT book FROM shelf WHERE user=? ORDER BY added DESC', user.id),
    sql(c, 'SELECT * FROM history WHERE user=? ORDER BY stamp DESC LIMIT 500', user.id),
    sql(c, 'SELECT 1 FROM user_email WHERE user=? AND verified>0', user.id),
  ])
  return c.json({
    user: { ...user, emailVerified: !!mail.results.length },
    shelf: s.results.map((x) => x.book),
    history: h.results,
  })
})
const catalog = `SELECT b.*,s.banner,coalesce(s.featured,0) AS featured,
 (SELECT first.id FROM chapters first WHERE first.book=b.id AND first.released<=?1 ORDER BY first.number LIMIT 1) AS firstChapter,count(c.id) AS total,max(c.number) AS latest,coalesce(sum(c.views),0) AS views,
 coalesce(max(c.released),b.created) AS updated,(SELECT round(avg(score),1) FROM ratings WHERE book=b.id) AS rating
 FROM books b LEFT JOIN spotlights s ON s.book=b.id LEFT JOIN chapters c ON c.book=b.id AND c.released<=?1`
app.get('/api/books', async (c) =>
  c.json(
    await all(
      c,
      catalog + ' WHERE b.published=1 GROUP BY b.id HAVING count(c.id)>0 ORDER BY updated DESC',
      now(),
    ),
  ),
)
async function published(c, id) {
  check(
    await one(
      c,
      'SELECT 1 FROM books b JOIN chapters ch ON ch.book=b.id WHERE b.id=? AND b.published=1 AND ch.released<=? LIMIT 1',
      id,
      now(),
    ),
    'ไม่พบเรื่องนี้',
    404,
  )
}
app.get('/api/books/:id', async (c) => {
  const id = c.req.param('id')
  await published(c, id)
  const [chapters, comments, rating] = await c.env.DB.batch([
    sql(
      c,
      'SELECT id,number,title,released,json_array_length(pages) AS count FROM chapters WHERE book=? AND released<=? ORDER BY number',
      id,
      now(),
    ),
    sql(
      c,
      'SELECT c.id,c.body,c.stamp,u.name FROM comments c JOIN users u ON c.user=u.id WHERE c.book=? AND u.blocked=0 ORDER BY stamp DESC LIMIT 100',
      id,
    ),
    sql(c, 'SELECT score FROM ratings WHERE user=? AND book=?', c.get('user')?.id || '', id),
  ])
  return c.json({
    chapters: chapters.results,
    comments: comments.results,
    score: rating.results[0]?.score,
  })
})
app.get('/api/read/:id', async (c) => {
  const id = c.req.param('id')
  const row = await one(
    c,
    'SELECT c.* FROM chapters c JOIN books b ON b.id=c.book WHERE c.id=? AND c.released<=? AND b.published=1',
    id,
    now(),
  )
  check(row, 'ไม่พบตอนนี้', 404)
  const sizes = await all(
    c,
    'SELECT id,width,height FROM uploads WHERE chapter=? AND width>0 AND height>0',
    id,
  )
  return c.json({
    ...row,
    pages: JSON.parse(row.pages),
    dimensions: Object.fromEntries(sizes.map((s) => [s.id, s.width + '/' + s.height])),
  })
})
async function dailyVisitor(c, stamp) {
  const visitor = (await c.req.json())?.visitor
  if (
    typeof visitor !== 'string' ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(visitor)
  )
    return null
  return digest('stats:' + bangkokTime(stamp).day + ':' + visitor)
}
app.post('/api/visit', async (c) => {
  await limit(c, 'visit:' + (await digest(c.req.header('CF-Connecting-IP') || 'dev')), 120)
  const stamp = now(),
    visitor = await dailyVisitor(c, stamp)
  check(visitor)
  await track(c.env.DB, stamp, visitor)
  return ok(c)
})
app.post('/api/view/:id', async (c) => {
  await limit(c, 'view:' + (await digest(c.req.header('CF-Connecting-IP') || 'dev')), 60)
  const stamp = now()
  // Older clients only send {}. Keep their opens without fabricating a unique reader.
  await track(c.env.DB, stamp, await dailyVisitor(c, stamp), c.req.param('id'))
  return ok(c)
})
app.get('/api/admin/analytics', async (c) => {
  const days = Number(c.req.query('days') ?? 1)
  check([1, 7, 30].includes(days))
  return c.json(await analytics(c.env.DB, now(), days))
})
app.post('/api/library/:action', async (c) => {
  const u = member(c),
    action = c.req.param('action')
  const { book, chapter, page, score, body, add } = await c.req.json()
  if (action === 'clear') {
    await run(c, 'DELETE FROM history WHERE user=?', u.id)
    return ok(c)
  }
  if (action === 'shelf' && !add) {
    await run(c, 'DELETE FROM shelf WHERE user=? AND book=?', u.id, book)
    return ok(c)
  }
  await published(c, book)
  switch (action) {
    case 'shelf':
      await run(c, 'INSERT OR REPLACE INTO shelf VALUES(?,?,?)', u.id, book, now())
      break
    case 'history':
      check(Number.isInteger(page) && page >= 0)
      await run(
        c,
        'INSERT OR REPLACE INTO history SELECT ?,book,id,?,? FROM chapters WHERE id=? AND book=? AND released<=? AND json_array_length(pages)>?',
        u.id,
        page,
        now(),
        chapter,
        book,
        now(),
        page,
      )
      break
    case 'rate':
      check(Number.isInteger(score) && score >= 1 && score <= 5)
      await run(c, 'INSERT OR REPLACE INTO ratings VALUES(?,?,?)', u.id, book, score)
      break
    case 'report':
    case 'comment':
      await limit(c, 'post:' + u.id, 6)
      await run(
        c,
        'INSERT INTO ' + (action === 'comment' ? 'comments' : 'reports') + ' VALUES(?,?,?,?,?)',
        uid(),
        u.id,
        book,
        field(body, 1000),
        now(),
      )
      break
    default:
      check(false)
  }
  return ok(c)
})
app.delete('/api/comments/:id', async (c) => {
  const u = member(c)
  await run(c, 'DELETE FROM comments WHERE id=? AND (user=? OR ?=1)', c.req.param('id'), u.id, u.admin)
  return ok(c)
})

// Media stays private in R2. Serve only images belonging to visible chapters.
app.get('/media/:id', async (c) => {
  const id = c.req.param('id')
  const visible = await one(
    c,
    `SELECT 1 FROM uploads u JOIN books b ON b.id=u.book LEFT JOIN chapters ch ON ch.id=u.chapter
    WHERE u.id=? AND b.published=1 AND ((u.kind='cover' AND (b.cover=u.id OR EXISTS(SELECT 1 FROM spotlights WHERE book=b.id AND banner=u.id)) AND EXISTS(SELECT 1 FROM chapters WHERE book=b.id AND released<=?))
    OR (u.kind='page' AND ch.released<=?))`,
    id,
    now(),
    now(),
  )
  if (!visible) {
    const token = getCookie(c, 'ms_session')
    check(
      token &&
        (await one(
          c,
          'SELECT 1 FROM sessions s JOIN users u ON u.id=s.user WHERE s.id=? AND s.expires>? AND u.admin=1 AND u.blocked=0',
          await digest(token),
          now(),
        )),
      'ไม่พบภาพ',
      404,
    )
  }
  const item = await c.env.MEDIA.get(id)
  check(item, 'ไม่พบภาพ', 404)
  return new Response(item.body, {
    headers: {
      'Content-Type': item.httpMetadata.contentType,
      'Cache-Control': visible ? 'public, max-age=300' : 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin',
      ETag: item.httpEtag,
    },
  })
})
app.get('/api/admin/dashboard', async (c) => {
  const queries = [
    catalog + ' GROUP BY b.id ORDER BY b.created DESC',
    'SELECT id,book,number,title,released,views,json_array_length(pages) AS count FROM chapters ORDER BY number',
    'SELECT id,name,blocked,admin,joined FROM users ORDER BY joined DESC LIMIT 500',
    'SELECT c.*,u.name FROM comments c JOIN users u ON u.id=c.user ORDER BY stamp DESC LIMIT 200',
    'SELECT r.*,u.name FROM reports r JOIN users u ON u.id=r.user ORDER BY stamp DESC LIMIT 200',
    'SELECT count(*) AS count FROM users',
  ]
  const [books, chapters, users, comments, reports, count] = (
    await c.env.DB.batch(queries.map((q, i) => (i ? sql(c, q) : sql(c, q, now()))))
  ).map((r) => r.results)
  return c.json({ books, chapters, users, comments, reports, userCount: count[0].count })
})
app.post('/api/admin/upload', async (c) => {
  const kind = c.req.query('kind')
  check(['cover', 'page'].includes(kind))
  const bytes = new Uint8Array(await c.req.arrayBuffer())
  check(bytes.length <= maxImage && bytes.length > 12)
  const start = hex(bytes.slice(0, 12))
  const type = start.startsWith('ffd8ff')
    ? 'jpeg'
    : start.startsWith('89504e470d0a1a0a')
      ? 'png'
      : /^52494646.{8}57454250/.test(start)
        ? 'webp'
        : null
  check(type, 'รองรับเฉพาะ JPEG, PNG และ WebP')
  const id = uid()
  await c.env.MEDIA.put(id, bytes, { httpMetadata: { contentType: 'image/' + type } })
  try {
    const dim = (k) => Math.min(10000, Math.max(0, parseInt(c.req.query(k), 10) || 0))
    await run(
      c,
      'INSERT INTO uploads(id,owner,created,kind,width,height) VALUES(?,?,?,?,?,?)',
      id,
      admin(c).id,
      now(),
      kind,
      dim('width'),
      dim('height'),
    )
  } catch (e) {
    await c.env.MEDIA.delete(id)
    throw e
  }
  return c.json({ id })
})
app.post('/api/admin/book', async (c) => {
  const d = await c.req.json(),
    id = d.id || uid()
  const current = d.id
    ? await one(
        c,
        'SELECT b.cover,s.banner,s.featured FROM books b LEFT JOIN spotlights s ON s.book=b.id WHERE b.id=?',
        d.id,
      )
    : null
  check(!d.id || current, 'ไม่พบเรื่องนี้', 404)
  check(
    Array.isArray(d.genres) && d.genres.length > 0 && d.genres.every((g) => genres.includes(g)),
    'เลือกหมวดหมู่',
  )
  if (current?.cover !== d.cover)
    check(
      await one(
        c,
        "SELECT id FROM uploads WHERE id=? AND owner=? AND book IS NULL AND kind='cover'",
        d.cover,
        admin(c).id,
      ),
      'กรุณาอัปโหลดปก',
    )
  const banner = d.banner === undefined ? current?.banner || null : d.banner || null
  if (banner) {
    check(banner !== d.cover)
    if (current?.banner !== banner)
      check(
        await one(
          c,
          "SELECT id FROM uploads WHERE id=? AND owner=? AND book IS NULL AND kind='cover'",
          banner,
          admin(c).id,
        ),
        'อัปโหลดภาพแบนเนอร์อีกครั้ง',
      )
  }
  const values = [
    field(d.title, 150),
    field(d.author, 100, false),
    field(d.summary, 3000, false),
    d.genres.join(','),
    d.cover,
    +!!d.complete,
    +!!d.published,
  ]
  const ops = [
    current
      ? sql(
          c,
          'UPDATE books SET title=?,author=?,summary=?,genres=?,cover=?,complete=?,published=? WHERE id=?',
          ...values,
          id,
        )
      : sql(c, 'INSERT INTO books VALUES(?,?,?,?,?,?,?,?,?)', id, ...values, now()),
  ]
  if (current && current.cover !== d.cover)
    ops.push(sql(c, 'UPDATE uploads SET book=NULL WHERE id=?', current.cover))
  ops.push(sql(c, 'UPDATE uploads SET book=? WHERE id=?', id, d.cover))
  if (current?.banner && current.banner !== banner)
    ops.push(sql(c, 'UPDATE uploads SET book=NULL WHERE id=?', current.banner))
  if (banner) ops.push(sql(c, 'UPDATE uploads SET book=? WHERE id=?', id, banner))
  ops.push(
    sql(
      c,
      'INSERT OR REPLACE INTO spotlights(book,banner,featured) VALUES(?,?,?)',
      id,
      banner,
      +!!(d.featured ?? current?.featured),
    ),
  )
  await c.env.DB.batch(ops)
  return c.json({ id })
})
app.post('/api/admin/chapter', async (c) => {
  const d = await c.req.json(),
    id = d.id || uid(),
    title = field(d.title, 160, false)
  check(Number.isFinite(d.number) && d.number >= 0 && Number.isSafeInteger(d.released) && d.released > 0)
  if (d.id)
    check(await one(c, 'SELECT 1 FROM chapters WHERE id=? AND book=?', id, d.book), 'ไม่พบตอน', 404)
  if (d.id && !d.pages) {
    await run(
      c,
      'UPDATE chapters SET number=?,title=?,released=? WHERE id=?',
      d.number,
      title,
      d.released,
      id,
    )
    return ok(c)
  }
  check(Array.isArray(d.pages) && d.pages.length > 0 && d.pages.length <= maxPages, 'กรุณาเลือกภาพ')
  const pages = JSON.stringify(d.pages)
  const owned = await one(
    c,
    "SELECT count(*) AS n FROM uploads WHERE id IN (SELECT value FROM json_each(?)) AND owner=? AND book IS NULL AND kind='page'",
    pages,
    admin(c).id,
  )
  check(owned.n === d.pages.length, 'ภาพซ้ำหรืออัปโหลดไม่ครบ')
  await c.env.DB.batch([
    sql(c, 'UPDATE uploads SET book=NULL,chapter=NULL WHERE chapter=?', id),
    d.id
      ? sql(
          c,
          'UPDATE chapters SET number=?,title=?,pages=?,released=? WHERE id=?',
          d.number,
          title,
          pages,
          d.released,
          id,
        )
      : sql(
          c,
          'INSERT INTO chapters(id,book,number,title,pages,released) VALUES(?,?,?,?,?,?)',
          id,
          d.book,
          d.number,
          title,
          pages,
          d.released,
        ),
    sql(
      c,
      'UPDATE uploads SET book=?,chapter=? WHERE id IN (SELECT value FROM json_each(?))',
      d.book,
      id,
      pages,
    ),
  ])
  return c.json({ id })
})
app.put('/api/admin/users/:id', async (c) => {
  const { blocked } = await c.req.json(),
    id = c.req.param('id')
  check(typeof blocked === 'boolean')
  await c.env.DB.batch([
    sql(c, 'UPDATE users SET blocked=? WHERE id=? AND admin=0', +blocked, id),
    sql(c, 'DELETE FROM sessions WHERE user=? AND user IN (SELECT id FROM users WHERE blocked=1)', id),
  ])
  return ok(c)
})
app.delete('/api/admin/:kind/:id', async (c) => {
  const { kind, id } = c.req.param()
  check(['books', 'chapters', 'reports'].includes(kind))
  const ops = []
  if (kind === 'chapters')
    ops.push(sql(c, 'UPDATE uploads SET chapter=NULL,book=NULL WHERE chapter=?', id))
  ops.push(sql(c, 'DELETE FROM ' + kind + ' WHERE id=?', id))
  await c.env.DB.batch(ops)
  return ok(c)
})
// Explicit garbage collection for old covers, removed chapters and abandoned uploads.
app.post('/api/admin/cleanup', async (c) => {
  const keys = await all(
    c,
    'SELECT id FROM uploads WHERE book IS NULL AND created<? LIMIT 500',
    now() - 86400000,
  )
  if (keys.length) {
    const ids = keys.map((k) => k.id)
    await c.env.MEDIA.delete(ids)
    await run(
      c,
      'DELETE FROM uploads WHERE book IS NULL AND id IN (SELECT value FROM json_each(?))',
      JSON.stringify(ids),
    )
  }
  return c.json({ count: keys.length })
})
app.notFound((c) => c.json({ error: 'ไม่พบข้อมูล' }, 404))
export default { fetch: app.fetch, email: receiveMail }
