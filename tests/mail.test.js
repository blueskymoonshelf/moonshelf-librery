import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { createHash, randomUUID, randomBytes, timingSafeEqual } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import app from '../src/worker.js'
import { supportAddress } from '../src/shared.js'

function fixture() {
  const db = new DatabaseSync(':memory:')
  for (const f of readdirSync('migrations').sort()) db.exec(readFileSync('migrations/' + f, 'utf8'))
  const tokens = {}
  for (const name of ['admin', 'reader', 'other']) {
    tokens[name] = randomUUID()
    db.prepare("INSERT INTO users(id,name,hash,salt,admin,joined) VALUES(?,?,'','',?,0)").run(
      name,
      name,
      Number(name === 'admin'),
    )
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(
      createHash('sha256').update(tokens[name]).digest('hex'),
      name,
      Date.now() + 60000,
    )
  }
  const originals = new Map()
  const outbox = []
  const env = {
    DB: {
      prepare(q) {
        const stmt = db.prepare(q)
        return {
          bind(...p) {
            return {
              all: () => ({ results: stmt.all(...p) }),
              first: () => stmt.get(...p),
              run: () => stmt.run(...p),
            }
          },
        }
      },
    },
    EMAIL: {
      send: async (msg) => {
        outbox.push(msg)
        return { messageId: 'test' }
      },
    },
    MEDIA: { put: (key, body) => originals.set(key, { body }), get: (key) => originals.get(key) },
  }
  async function call(user, path, body, status = 200) {
    const origin = 'https://example.test'
    const r = await app.fetch(
      new Request(origin + '/api/' + path, {
        method: body ? 'POST' : 'GET',
        headers: {
          Cookie: 'ms_session=' + (tokens[user] || ''),
          Origin: origin,
          'X-Moon': '1',
          'Content-Type': 'application/json',
        },
        body: body ? JSON.stringify(body) : undefined,
      }),
      env,
    )
    assert.equal(r.status, status, path + ' ' + r.status)
    assert.equal(r.headers.get('cache-control'), 'no-store')
    return r.headers.get('content-type').includes('json') ? r.json() : r.text()
  }
  return { env, db, outbox, call }
}

test('incoming MIME is private, deduplicated and displayed as text', async () => {
  const { call, env } = fixture()
  let rejected = 0
  const raw = [
    'From: Sender <contact@example.test>',
    'Subject: Help',
    'MIME-Version: 1.0',
    'Content-Type: multipart/mixed; boundary="parts"',
    '',
    '--parts',
    'Content-Type: text/html; charset=UTF-8',
    '',
    '<p>ทดสอบ</p><img src="https://example.test/img"><script>alert(1)</script>',
    '--parts',
    'Content-Type: text/plain',
    'Content-Disposition: attachment; filename="a.txt"',
    '',
    'demo',
    '--parts--',
    '',
  ].join('\r\n')
  const msg = { to: supportAddress, raw, setReject: () => rejected++ }
  await app.email({ ...msg, to: 'invalid@moonshelf.online' }, env)
  await app.email({ ...msg, rawSize: 9000000 }, env)
  assert.equal(rejected, 2)
  await app.email(msg, env)
  await app.email(msg, env)
  await call(null, 'admin/mail', null, 401)
  await call('reader', 'admin/mail', null, 403)
  const list = await call('admin', 'admin/mail?q=help')
  assert.equal(list.unread, 1)
  assert.equal(list.messages.length, 1)
  const m = list.messages[0]
  assert.equal(m.preview, 'ทดสอบ')
  assert.equal(m.attachments, 1)
  assert.equal((await call('reader', 'support')).messages.length, 0)
  const path = 'admin/mail/' + m.id
  await call('reader', path + '/source', null, 403)
  assert.equal(await call('admin', path + '/source'), raw)
  for (const [flag, folder] of [
    ['starred', 'starred'],
    ['archived', 'archive'],
    ['trashed', 'trash'],
  ]) {
    await call('admin', path + '/flag', { flag, value: true })
    assert.equal((await call('admin', 'admin/mail?folder=' + folder)).messages.length, 1)
  }
  await call('admin', path + '/flag', { flag: 'status', value: true }, 400)
  await call('admin', 'admin/mail?folder=constructor', null, 400)
  await call('admin', 'admin/mail?folder=inbox&page=-1', null, 400)
})

test('on-site replies stay bound to the sender and drafts are private', async () => {
  const { call, outbox } = fixture()
  const msg = { subject: 'ช่วยเหลือ', body: 'เปิดไม่ได้' }
  await call(null, 'support', msg, 401)
  await call('reader', 'support', msg)
  const replyTo = (await call('admin', 'admin/mail')).messages[0].id
  const reply = { replyTo, to: 'other', subject: 'ตอบ', body: 'เรียบร้อย', id: randomUUID() }
  await call('reader', 'admin/mail/send', reply, 403)
  await call('admin', 'admin/mail/send', { ...reply, draft: true })
  assert.equal((await call('reader', 'support')).messages.length, 1)
  await call('admin', 'admin/mail/send', reply)
  await call('admin', 'admin/mail/send', reply, 409)
  assert.equal((await call('reader', 'support')).messages.length, 2)
  assert.equal((await call('other', 'support')).messages.length, 0)
  assert.equal(outbox.length, 0)
})

test('external send only marks accepted messages sent, allows retry and suppresses duplicate delivery', async () => {
  const { call, env, outbox } = fixture()
  const path = 'admin/mail/send'
  const data = { to: 'reader@example.test', id: randomUUID(), subject: 'Question', body: 'Test only' }
  await call('admin', path, { ...data, to: 'a@example.test\nBcc: other@example.test' }, 400)
  await call('admin', path, { ...data, subject: 'Hi\r\nBcc: a@example.test' }, 400)
  const send = env.EMAIL.send
  env.EMAIL.send = async () => {
    throw Object.assign(Error(), { code: 'E_RECIPIENT_PLAN_RESTRICTED' })
  }
  await call('admin', path, data, 503)
  assert.equal((await call('admin', 'admin/mail?folder=sent')).messages.length, 0)
  assert.equal((await call('admin', 'admin/mail?folder=drafts')).messages[0].status, 'failed')
  env.EMAIL.send = send
  const result = await call('admin', path, data)
  assert.equal(result.status, 'sent')
  await call('admin', path, data, 409)
  assert.equal(outbox.length, 1)
  assert.equal(outbox[0].from.email, supportAddress)
  assert.equal((await call('admin', 'admin/mail?folder=drafts')).messages.length, 0)
})

test('optional relay is closed by default, authenticates independently and can only deposit received mail', async () => {
  if (!crypto.subtle.timingSafeEqual) crypto.subtle.timingSafeEqual = timingSafeEqual
  const { call, env, outbox } = fixture()
  const key = randomBytes(32).toString('hex')
  function relay(secret) {
    return app.fetch(
      new Request('https://example.test/api/mail/incoming', {
        method: 'POST',
        headers: { 'Content-Type': 'message/rfc822', Authorization: 'Bearer ' + secret },
        body: 'From: contact@example.test\r\nSubject: Private letter\r\n\r\nHello',
      }),
      env,
    )
  }
  assert.equal((await relay(key)).status, 404)
  env.MAIL_RELAY_SECRET = key
  assert.equal((await relay(randomBytes(32).toString('hex'))).status, 403)
  assert.equal((await relay(key)).status, 204)
  assert.equal((await relay(key)).status, 204)
  const r = await call('admin', 'admin/mail')
  assert.equal(r.messages.length, 1)
  assert.equal(r.messages[0].subject, 'Private letter')
  assert.equal(outbox.length, 0)
})

test('Resend handles support mail with safe retries and never falls back after an uncertain result', async (t) => {
  const { call, env, outbox } = fixture()
  env.RESEND_API_KEY = 'local-test-token'
  const attempts = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    attempts.push({ url, ...options })
    if (attempts.length === 1) throw Error('timeout')
    if (attempts.length === 2) return Response.json({ message: 'private details' }, { status: 403 })
    return Response.json({ id: 'resend-receipt' })
  })
  const data = { to: 'reader@example.test', id: randomUUID(), subject: 'Hello', body: 'Test' }
  const send = (status) => call('admin', 'admin/mail/send', data, status)
  await send(503)
  assert.doesNotMatch((await send(503)).error, /private details/)
  assert.equal((await send(200)).status, 'sent')
  assert.equal(outbox.length, 0)
  assert.equal(attempts.length, 3)
  assert.equal(new Set(attempts.map(x => x.headers['Idempotency-Key'])).size, 1)
  const first = attempts[0]
  assert.equal(first.url, 'https://api.resend.com/emails')
  assert.equal(first.redirect, 'manual')
  assert.equal(first.headers.Authorization, 'Bearer local-test-token')
  const msg = JSON.parse(first.body)
  assert.equal(msg.from, 'MoonShelf Support <moon.support@moonshelf.online>')
  assert.equal(msg.reply_to, supportAddress)
  assert.deepEqual(msg.to, [data.to])
  assert.equal((await call('admin','admin/mail')).provider, 'Resend')
})

test('Resend redirects are rejected without sending credentials to a new location', async (t) => {
  const { call, env, outbox } = fixture()
  env.RESEND_API_KEY = 'local-test'
  const send = t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (options.redirect !== 'manual') throw new Error('Unexpected redirect mode')
    return Response.redirect('https://example.test/other', 307)
  })
  const data = { to: 'reader@example.test', id: randomUUID(), subject: 'Test', body: 'Test' }
  await call('admin', 'admin/mail/send', data, 503)
  assert.equal(send.mock.callCount(), 1)
  assert.equal(outbox.length, 0)
  assert.equal((await call('admin', 'admin/mail?folder=drafts')).messages[0].status, 'failed')
})
