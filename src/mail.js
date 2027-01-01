import { sendMail, mailProvider } from './outbound.js'
import PostalMime from 'postal-mime'
import { compile } from 'html-to-text'
import { hex, supportAddress } from './shared.js'

const maxRaw = 8 * 1024 * 1024
const asText = compile({
  wordwrap: false,
  limits: { maxInputLength: 200000, maxDepth: 48, maxChildNodes: 5000, ellipsis: '…' },
  selectors: ['img', 'script', 'style', 'head', 'svg', 'iframe', 'object'].map((selector) => ({
    selector,
    format: 'skip',
  })),
})
const clean = (s) =>
  String(s || '')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, '')
    .trim()
const singleLine = (s, max) =>
  clean(s)
    .replace(/[\r\n\t]+/g, ' ')
    .slice(0, max)
const validAddress = (s) =>
  s.length <= 254 && /^[a-z0-9_+%-]+(?:[.][a-z0-9_+%-]+)*@[a-z0-9-]+(?:[.][a-z0-9-]+)+$/i.test(s)
const sourceKey = (id) => 'private-mail/' + id + '.eml'

export async function receiveMail(message, env) {
  if (message.to?.toLowerCase() !== supportAddress) return message.setReject('Unknown mailbox')
  if (message.rawSize > maxRaw) return message.setReject('Message exceeds 8 MiB')
  const raw = await new Response(message.raw).arrayBuffer()
  if (raw.byteLength > maxRaw) return message.setReject('Message exceeds 8 MiB')
  const id = 'in_' + hex(await crypto.subtle.digest('SHA-256', raw))
  if (await env.DB.prepare('SELECT id FROM mailbox WHERE id=?').bind(id).first()) return
  const mail = await PostalMime.parse(raw)
  const peer = singleLine(mail.from?.address || message.from, 254) || '(ไม่ระบุผู้ส่ง)'
  const subject = singleLine(mail.subject, 180) || '(ไม่มีหัวข้อ)'
  const contents = clean(mail.text) || (mail.html ? clean(asText(mail.html)) : '')
  const body =
    contents.length > 80000
      ? contents.slice(0, 80000) + '\n… [ตัดข้อความส่วนที่ยาวเกินกำหนด]'
      : contents || '(ไม่มีข้อความ)'
  const count = mail.attachments?.length || 0
  // The private MIME original is only available via the admin download endpoint.
  if (count)
    await env.MEDIA.put(sourceKey(id), raw, {
      httpMetadata: { contentType: 'application/octet-stream' },
    })
  await env.DB.prepare(
    `INSERT INTO mailbox(id,channel,peer,subject,body,status,created,attachments)
    VALUES(?,'email',?,?,?,'received',?,?) ON CONFLICT(id) DO NOTHING`,
  )
    .bind(id, peer, subject, body, Date.now(), count)
    .run()
}

// Disabled until the domain account and application account share a separate relay secret.
export async function acceptRelay(c) {
  c.header('Cache-Control', 'no-store')
  const key = c.env.MAIL_RELAY_SECRET
  if (!/^[0-9a-f]{64}$/.test(key)) return c.body(null, 404)
  const given = c.req.header('Authorization') || ''
  const encoder = new TextEncoder()
  if (
    !/^Bearer [0-9a-f]{64}$/.test(given) ||
    !crypto.subtle.timingSafeEqual(encoder.encode(given), encoder.encode('Bearer ' + key))
  )
    return c.body(null, 403)
  if (c.req.header('Content-Type') !== 'message/rfc822') return c.body(null, 415)
  const bytes = await c.req.arrayBuffer()
  if (!bytes.byteLength || bytes.byteLength > maxRaw) return c.body(null, 413)
  await receiveMail({ to: supportAddress, raw: bytes }, c.env)
  return c.body(null, 204)
}

const folders = {
  inbox: "status='received' AND archived=0 AND trashed=0",
  sent: "status='sent' AND archived=0 AND trashed=0",
  drafts: "status IN ('failed','draft','sending') AND trashed=0",
  starred: 'starred=1 AND trashed=0',
  archive: 'archived=1 AND trashed=0',
  trash: 'trashed=1',
}

export function installMailbox(
  app,
  { one, all, run, check, member, admin, limit, field, uid, now, ok },
) {
  function content(data) {
    const subject = field(data.subject, 180)
    check(!/[\x00-\x1f\x7f]/.test(subject), 'หัวข้อไม่ถูกต้อง')
    return [subject, field(data.body, 10000)]
  }
  // Site correspondence is scoped by the immutable member ID, never by the displayed name.
  app.get('/api/support', async (c) => {
    const u = member(c)
    const messages = await all(
      c,
      `SELECT id,subject,body,status,created FROM mailbox
      WHERE channel='site' AND member_id=? AND status IN ('sent','received')
      ORDER BY created DESC LIMIT 30`,
      u.id,
    )
    return c.json({ messages })
  })
  app.post('/api/support', async (c) => {
    const u = member(c)
    await limit(c, 'support:' + u.id, 5, 600000)
    const [subject, body] = content(await c.req.json())
    await run(
      c,
      `INSERT INTO mailbox(id,channel,member_id,peer,subject,body,status,created)
      VALUES(?,'site',?,?,?,?,'received',?)`,
      uid(),
      u.id,
      u.name,
      subject,
      body,
      now(),
    )
    return ok(c)
  })

  app.get('/api/admin/mail', async (c) => {
    admin(c)
    const folder = c.req.query('folder') || 'inbox'
    check(Object.hasOwn(folders, folder))
    const page = Number(c.req.query('page') || 0)
    check(Number.isSafeInteger(page) && page >= 0 && page <= 100000)
    const q = field(c.req.query('q') || '', 100, false)
    const list = await all(
      c,
      `SELECT id,channel,peer,subject,status,seen,starred,created,attachments,substr(body,1,100) AS preview
      FROM mailbox WHERE ${folders[folder]}
      ${q ? 'AND instr(lower(peer||char(10)||subject||char(10)||body),lower(?))>0' : ''}
      ORDER BY created DESC, id DESC LIMIT 21 OFFSET ?`,
      ...(q ? [q] : []),
      page * 20,
    )
    const { unread } = await one(
      c,
      `SELECT COUNT(*) AS unread FROM mailbox WHERE ${folders.inbox} AND seen=0`,
    )
    const incoming =
      c.env.MAIL_ROUTING_READY === '1' ||
      !!(await one(c, "SELECT 1 FROM mailbox WHERE channel='email' AND status='received' LIMIT 1"))
    return c.json({ messages: list.slice(0, 20), more: list.length > 20, unread, incoming, provider: mailProvider(c.env) })
  })
  app.get('/api/admin/mail/:id/source', async (c) => {
    admin(c)
    const m = await one(
      c,
      `SELECT id FROM mailbox WHERE id=? AND channel='email' AND attachments>0`,
      c.req.param('id'),
    )
    check(m, 'ไม่พบต้นฉบับ', 404)
    const source = await c.env.MEDIA.get(sourceKey(m.id))
    check(source, 'ไม่พบต้นฉบับ', 404)
    return c.body(source.body, 200, {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': 'attachment; filename="message.eml"',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    })
  })
  app.get('/api/admin/mail/:id', async (c) => {
    admin(c)
    const mail = await one(
      c,
      `SELECT id,channel,peer,subject,body,status,created,seen,starred,archived,trashed,attachments,reply_to FROM mailbox WHERE id=?`,
      c.req.param('id'),
    )
    check(mail, 'ไม่พบข้อความ', 404)
    return c.json(mail)
  })
  app.post('/api/admin/mail/:id/flag', async (c) => {
    admin(c)
    const { flag, value } = await c.req.json()
    check(['seen', 'archived', 'starred', 'trashed'].includes(flag) && typeof value === 'boolean')
    const m = await one(
      c,
      `UPDATE mailbox SET ${flag}=? WHERE id=? RETURNING id`,
      Number(value),
      c.req.param('id'),
    )
    check(m, 'ไม่พบข้อความ', 404)
    return ok(c)
  })

  app.post('/api/admin/mail/send', async (c) => {
    const user = admin(c)
    await limit(c, 'outbox:' + user.id, 20)
    const data = await c.req.json()
    const [subject, body] = content(data)
    check(typeof data.id === 'string' && /^[a-f0-9-]{36}$/.test(data.id))
    const id = 'out_' + data.id
    let reply = null
    if (data.replyTo) {
      reply = await one(
        c,
        "SELECT id,channel,peer,member_id FROM mailbox WHERE id=? AND status='received'",
        field(data.replyTo, 80),
      )
      check(reply, 'ไม่พบข้อความต้นทาง', 404)
    }
    const channel = reply?.channel || 'email'
    const peer = reply?.peer ?? field(data.to, 254)
    if (channel === 'email')
      check(validAddress(peer) && peer.toLowerCase() !== supportAddress, 'กรุณาตรวจสอบอีเมลผู้รับ')
    else check(reply.member_id, 'บัญชีผู้รับถูกลบแล้ว', 409)
    const status = data.draft === true ? 'draft' : channel === 'site' ? 'sent' : 'sending'
    // An atomic claim prevents repeat clicks or network retries from sending twice.
    const claim = await one(
      c,
      `INSERT INTO mailbox(id,channel,member_id,peer,subject,body,status,created,seen,reply_to)
      VALUES(?,?,?,?,?,?,?,?,1,?) ON CONFLICT(id) DO UPDATE SET
      peer=excluded.peer,subject=excluded.subject,body=excluded.body,status=excluded.status,created=excluded.created
      WHERE mailbox.status IN ('draft','failed') AND mailbox.trashed=0
      AND mailbox.reply_to IS excluded.reply_to RETURNING id`,
      id,
      channel,
      reply?.member_id ?? null,
      peer,
      subject,
      body,
      status,
      now(),
      reply?.id ?? null,
    )
    check(claim, 'ข้อความนี้ถูกส่งหรือกำลังดำเนินการอยู่ กรุณารีเฟรชกล่องจดหมาย', 409)
    if (status !== 'sending') return c.json({ id, status })
    let receipt
    try {
      receipt = await sendMail(c.env, 'support', { to: peer, subject, text: body }, id)
      if (!receipt?.messageId) throw Error('Missing receipt')
    } catch (e) {
      await run(c, "UPDATE mailbox SET status='failed' WHERE id=?", id)
      const reasons = {
        E_RESEND_AUTH: 'โปรดตรวจสอบคีย์ Resend ใน Worker',
        E_RESEND_DOMAIN: 'โปรดตรวจสอบสิทธิ์ส่งและการยืนยันโดเมนใน Resend',
        E_RESEND_LIMIT: 'ส่งเกินขีดจำกัดของ Resend โปรดลองใหม่ภายหลัง',
        E_RESEND_INVALID: 'โปรดตรวจสอบอีเมลผู้รับและข้อมูลผู้ส่ง',
        E_RECIPIENT_PLAN_RESTRICTED: 'Cloudflare ยังไม่อนุญาตให้ส่งถึงผู้รับรายนี้',
        E_RECIPIENT_NOT_ALLOWED: 'Cloudflare ยังไม่อนุญาตให้ส่งถึงผู้รับรายนี้',
        E_SENDER_DOMAIN_NOT_AVAILABLE: 'โดเมนผู้ส่งยังไม่พร้อมใช้งาน',
      }
      const reason = reasons[e?.code] || 'ยังยืนยันการส่งอีเมลไม่ได้'
      return c.json({ error: reason + ' เก็บข้อความไว้ในฉบับร่างแล้ว' }, 503)
    }
    await run(c, "UPDATE mailbox SET status='sent',provider_id=? WHERE id=?", receipt.messageId, id)
    return c.json({ id, status: 'sent' })
  })
}
