import test from 'node:test'
import assert from 'node:assert/strict'
import { credential } from '../src/shared.js'
import { DatabaseSync } from 'node:sqlite'
import { readdirSync } from 'node:fs'
import { randomUUID } from 'node:crypto'

// Only targets local Wrangler; run with npm run dev in another terminal.
const origin = 'http://127.0.0.1:8787'
test('access controls, draft, scheduling, media, library, social, removal', async () => {
  const dir = '.wrangler/state/v3/d1/miniflare-D1DatabaseObject/'
  const file = readdirSync(dir).find((n) => n.endsWith('.sqlite') && n !== 'metadata.sqlite')
  const db = new DatabaseSync(dir + file)
  let cookie = ''
  async function req(path, data, status = 200, method) {
    const r = await fetch(origin + '/' + path, {
      method: method || (data ? 'POST' : 'GET'),
      headers: {
        cookie,
        Origin: origin,
        'X-Moon': '1',
        'Content-Type': Buffer.isBuffer(data) ? 'image/png' : 'application/json',
      },
      body: data == null ? undefined : Buffer.isBuffer(data) ? data : JSON.stringify(data),
    })
    if (r.headers.has('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0]
    const body = r.headers.get('content-type')?.includes('json') ? await r.json() : null
    assert.equal(r.status, status, path + ' ' + JSON.stringify(body))
    return body
  }
  const name = 'test_' + randomUUID().slice(0, 8)
  const info = { name, proof: await credential(name, randomUUID()) }
  const coverData = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4////fwAJ+wP9KobjigAAAABJRU5ErkJggg==',
    'base64',
  )
  await req('api/admin/dashboard', null, 401)
  await req('api/admin/analytics', null, 401)
  await req('api/visit', { visitor: 'invalid' }, 400)
  await req('api/auth/signup', info)
  await req('api/admin/dashboard', null, 403)
  await req('api/admin/analytics', null, 403)
  await req('api/auth/setup', { code: 'wrong' }, 403)
  const setup = db.prepare('SELECT code FROM setup').get()
  if (setup) await req('api/auth/setup', setup)
  else db.prepare('UPDATE users SET admin=1 WHERE name=?').run(name)
  await req('api/auth/logout', {})
  await req('api/auth/login', info)
  await req('api/admin/dashboard')
  await req('api/admin/upload?kind=page', Buffer.from('not an image file'), 400)
  const cover = (await req('api/admin/upload?kind=cover', coverData)).id
  const page = (await req('api/admin/upload?kind=page', coverData)).id
  const banner = (await req('api/admin/upload?kind=cover', coverData)).id
  const meta = {
    banner,
    featured: true,
    title: name,
    author: '',
    summary: '',
    cover,
    genres: ['แฟนตาซี'],
    published: false,
  }
  const book = (await req('api/admin/book', meta)).id
  const ch = { book, pages: [page], number: 1, title: '', released: Date.now() + 600000 }
  const chapter = (await req('api/admin/chapter', ch)).id
  await req('api/admin/analytics?days=5', null, 400)
  const before = await req('api/admin/analytics')
  const visitor = randomUUID()
  const session = cookie
  cookie = ''
  await req('media/' + page, null, 404)
  await req('media/' + banner, null, 404)
  await req('api/read/' + chapter, null, 404)
  await req('api/view/' + chapter, { visitor: randomUUID() })
  await req('api/visit', { visitor })
  await req('api/visit', { visitor })
  cookie = session
  await req('api/admin/book', { ...meta, id: book, published: true })
  assert(!(await req('api/books')).some((b) => b.id === book))
  await req('api/admin/chapter', { ...ch, id: chapter, pages: undefined, released: Date.now() - 5000 })
  cookie = ''
  await req('media/' + page)
  await req('media/' + cover)
  await req('media/' + banner)
  const featured = (await req('api/books')).find((b) => b.id === book)
  assert.equal(featured.banner, banner)
  assert.equal(featured.firstChapter, chapter)
  assert.equal(featured.featured, 1)
  assert.deepEqual((await req('api/read/' + chapter)).pages, [page])
  await req('api/view/' + chapter, { visitor })
  cookie = session
  await req('api/view/' + chapter, { visitor })
  const stats = await req('api/admin/analytics?days=7')
  assert.equal(stats.today.visitors, before.today.visitors + 1)
  assert.equal(stats.today.readers, before.today.readers + 1)
  assert.equal(stats.today.opens, before.today.opens + 2)
  assert.equal(stats.points.length, 7)
  assert(!JSON.stringify(stats).includes(visitor))
  assert.equal(db.prepare('SELECT sum(opens) AS n FROM title_opens WHERE book=?').get(book).n, 2)
  await req('api/library/shelf', { book, add: true })
  await req('api/library/history', { book, chapter, page: 0 })
  await req('api/library/rate', { book, score: 5 })
  await req('api/library/comment', { book, body: 'hello' })
  assert((await req('api/me')).shelf.includes(book))
  assert.equal((await req('api/books/' + book)).comments[0].body, 'hello')
  await req('api/admin/books/' + book, null, 200, 'DELETE')
  assert(!(await req('api/me')).history.some((h) => h.book === book))
  cookie = ''
  await req('media/' + page, null, 404)
  await req('media/' + banner, null, 404)
  db.close()
})
