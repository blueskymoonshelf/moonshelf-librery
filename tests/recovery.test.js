import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync, readdirSync } from 'node:fs'
import app from '../src/worker.js'

function fixture() {
  if (!crypto.subtle.timingSafeEqual) crypto.subtle.timingSafeEqual = timingSafeEqual
  const db = new DatabaseSync(':memory:')
  for (const path of readdirSync('migrations').sort())
    db.exec(readFileSync('migrations/' + path, 'utf8'))
  const inbox = [],
    pending = []
  const env = {
    OTP_SECRET: randomBytes(32).toString('hex'),
    EMAIL: {
      async send(message) {
        assert.equal(message.to, 'reader@example.test')
        const code = message.text.match(/\b\d{6}\b/)[0]
        assert(message.html.includes(code))
        inbox.push(code)
        return { messageId: 'local-test' }
      },
    },
    DB: {
      prepare(query) {
        return {
          bind(...args) {
            const s = db.prepare(query)
            return {
              first: () => s.get(...args),
              run: () => ({ meta: s.run(...args) }),
              all: () => {
                const results = s.all(...args)
                return { results, meta: db.prepare('select changes() as changes').get() }
              },
            }
          },
        }
      },
      batch(stmts) {
        db.exec('BEGIN')
        try {
          const res = stmts.map((s) => s.all())
          db.exec('COMMIT')
          return Promise.resolve(res)
        } catch (e) {
          db.exec('ROLLBACK')
          return Promise.reject(e)
        }
      },
    },
  }
  let cookie = ''
  const call = async (path, body, status = 200) => {
    const url = 'https://example.test'
    const r = await app.fetch(
      new Request(url + '/api/' + path, {
        method: body ? 'POST' : 'GET',
        headers: { cookie, origin: url, 'X-Moon': '1', 'content-type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      }),
      env,
      { waitUntil: (p) => pending.push(p) },
    )
    const response = await r.json()
    assert.equal(r.status, status, path + ' ' + response.error)
    if (r.headers.get('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0]
    await Promise.all(pending.splice(0))
    return response
  }
  return { call, db, inbox, env }
}
const name = 'reader',
  email = 'reader@example.test',
  proof = 'a'.repeat(64),
  fresh = 'b'.repeat(64)
test('link with password and OTP, private reset, single use, old sessions revoked', async () => {
  const { call, db, inbox } = fixture()
  const send = { name, email, purpose: 'reset' }
  await call('auth/signup', { name, proof })
  await call('recovery/request', send)
  await call('recovery/request', { ...send, name: 'unknown' })
  assert.equal(inbox.length, 0)
  await call('recovery/request', { email, proof: fresh, purpose: 'link' }, 403)
  await call('recovery/request', { email, proof, purpose: 'link' })
  assert.equal(inbox.length, 1)
  const link = { email, code: inbox.shift() }
  await call('recovery/link', { ...link, email: 'another@example.test' }, 400)
  await call('recovery/link', link)
  await call('recovery/link', link, 400)
  assert.equal((await call('me')).user.emailVerified, true)
  await call('recovery/request', send)
  await call('recovery/request', send)
  assert.equal(inbox.length, 1)
  const reset = { ...send, proof: fresh, code: inbox.shift() }
  assert.match(db.prepare('SELECT verifier FROM email_codes').get().verifier, /^[0-9a-f]{64}$/)
  await call('recovery/reset', reset)
  await call('recovery/reset', reset, 400)
  assert.equal((await call('me')).user, null)
  await call('auth/login', { name, proof }, 401)
  await call('auth/login', { name, proof: fresh })
  assert.equal((await call('me')).user.name, name)
  db.close()
})
test('only an operator can initiate emergency recovery and only for an existing unblocked admin', async () => {
  const { db, call } = fixture()
  await call('auth/signup', { name, proof })
  const key = db.prepare('INSERT INTO owner_recovery(name) VALUES(?) RETURNING code').get(name)
  const data = { name, purpose: 'owner', code: key.code, proof: fresh }
  await call('recovery/reset', data, 400)
  db.exec('UPDATE users SET admin=1,blocked=1')
  await call('recovery/reset', data, 400)
  db.exec('UPDATE users SET blocked=0; UPDATE owner_recovery SET expires=0')
  await call('recovery/reset', data, 400)
  db.exec('UPDATE owner_recovery SET expires=unixepoch()+60')
  await call('recovery/reset', data)
  await call('recovery/reset', data, 400)
  assert.equal((await call('me')).user, null)
  await call('auth/login', { name, proof: fresh })
  assert.equal((await call('me')).user.admin, 1)
  db.close()
})
test('expiry, wrong guesses and changing address invalidate OTPs', async () => {
  const { db, call, inbox } = fixture()
  await call('auth/signup', { name, proof })
  db.prepare('INSERT INTO user_email SELECT id,?,0 FROM users').run(email)
  const send = { name, email, purpose: 'reset' }
  await call('recovery/request', send)
  assert.equal(inbox.length, 0)
  db.exec('UPDATE users SET admin=1')
  await call('recovery/request', send)
  const reset = { ...send, proof: fresh, code: inbox.shift() }
  for (let i = 0; i < 5; i++)
    await call('recovery/reset', { ...reset, code: reset.code === '000000' ? '111111' : '000000' }, 400)
  await call('recovery/reset', reset, 400)
  db.exec('UPDATE email_codes SET tries=0, expires=1')
  await call('recovery/reset', reset, 400)
  await call('recovery/request', send)
  reset.code = inbox.shift()
  db.exec("UPDATE user_email SET email='new@example.test'")
  await call('recovery/reset', reset, 400)
  db.prepare('UPDATE user_email SET email=?').run(email)
  await call('recovery/reset', reset)
  assert(db.prepare('SELECT verified FROM user_email').get().verified > 0)
  db.close()
})

test('Resend delivers both link and reset codes without a Cloudflare sending binding', async (t) => {
  const { env, call } = fixture()
  delete env.EMAIL
  env.RESEND_API_KEY = 'local-test-token'
  const mail = []
  t.mock.method(globalThis, 'fetch', async (url, request) => {
    mail.push(JSON.parse(request.body))
    return Response.json({ id: 'receipt-' + mail.length })
  })
  await call('auth/signup', { name, proof })
  await call('recovery/request', { email, proof, purpose: 'link' })
  assert.equal(mail[0].from, 'MoonShelf <noreply@moonshelf.online>')
  assert.deepEqual(mail[0].to, [email])
  const code = mail[0].text.match(/\b\d{6}\b/)[0]
  assert(mail[0].html.includes(code))
  await call('recovery/link', { email, code })
  await call('recovery/request', { name, email, purpose: 'reset' })
  assert.equal(mail.length, 2)
  assert.match(mail[1].subject, /ตั้งรหัสผ่านใหม่/)
})
