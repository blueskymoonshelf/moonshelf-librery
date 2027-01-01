import { sendMail } from './outbound.js'
import { hex, stretch } from './shared.js'

const minute = 60_000
const badCode = 'รหัสไม่ถูกต้องหรือหมดอายุ กรุณาตรวจสอบหรือขอรหัสใหม่'
const encoder = new TextEncoder()
const same = (a, b) => crypto.subtle.timingSafeEqual(encoder.encode(a), encoder.encode(b))
const isProof = (v) => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v)
const invalidMail = 'ยังส่งรหัสไม่ได้ กรุณารอสักครู่แล้วลองใหม่ หากยังไม่ได้รับให้ติดต่อทีมงาน'
function pin() {
  const n = new Uint32Array(1)
  do {
    crypto.getRandomValues(n)
  } while (n[0] >= 4_294_000_000)
  return String(n[0] % 1_000_000).padStart(6, '0')
}
async function tag(secret, nonce, value) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  return hex(await crypto.subtle.sign('HMAC', key, encoder.encode(nonce + ':' + value)))
}

async function deliver(env, email, code, purpose, nonce) {
  const action = purpose === 'link' ? 'ยืนยันอีเมล' : 'ตั้งรหัสผ่านใหม่'
  const title = 'MoonShelf • ' + action
  const note = 'รหัสนี้ใช้ได้ครั้งเดียวภายใน 10 นาที อย่าส่งต่อให้ผู้อื่น หากคุณไม่ได้ขอรหัสนี้ ให้ข้ามอีเมลฉบับนี้ได้เลย'
  const message = {
    to: email,
    subject: title,
    text: title + '\n\nรหัส OTP ของคุณคือ ' + code + '\n\n' + note,
    html: `<div lang="th" style="background:#f7faff;padding:28px;font-family:Arial,sans-serif;color:#112744"><div style="background:white;padding:24px;border-radius:18px;max-width:470px;margin:auto"><b style="font-size:22px">Moon<span style="color:#067ace">Shelf</span></b><h2>${action}</h2><p>กรอกรหัสนี้ในหน้า MoonShelf ที่คุณเปิดไว้</p><div style="font-size:30px;font-weight:700;letter-spacing:6px;color:#066bc7;padding:16px;text-align:center;background:#eef8ff;border-radius:12px">${code}</div><p>${note}</p></div></div>`,
  }
  const result = await sendMail(env, 'otp', message, nonce)
  if (!result?.messageId) throw Error('Email unavailable')
}

export function installRecovery(app, { sql, one, run, check, member, limit, digest, ok, uid, now }) {
  const throttle = async (c, kind, n) => {
    const ip = await digest(c.req.header('CF-Connecting-IP') || 'dev')
    await limit(c, 'recovery:' + kind + ':' + ip, n, 10 * minute)
  }
  function checkName(s) {
    check(typeof s === 'string' && /^[a-zA-Z0-9_]{3,32}$/.test(s.trim()), 'กรุณาตรวจสอบชื่อผู้ใช้')
    return s.trim().toLowerCase()
  }
  function checkEmail(s) {
    check(
      typeof s === 'string' &&
        s.trim().length <= 254 &&
        /^[a-z0-9_%+.-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(s.trim()),
      'กรุณาตรวจสอบอีเมล',
    )
    return s.trim().toLowerCase()
  }

  async function issue(c, purpose, user, email, session) {
    const code = pin(),
      nonce = uid(),
      stamp = now()
    const row = await one(
      c,
      `INSERT INTO email_codes(user,purpose,nonce,verifier,email,session,issued,expires)
      VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(user,purpose) DO UPDATE SET nonce=excluded.nonce,
      verifier=excluded.verifier,email=excluded.email,session=excluded.session,issued=excluded.issued,
      expires=excluded.expires,tries=0 WHERE email_codes.issued<=? RETURNING nonce`,
      user,
      purpose,
      nonce,
      await tag(c.env.OTP_SECRET, nonce, code),
      email,
      session,
      stamp,
      stamp + 10 * minute,
      stamp - minute,
    )
    if (!row) return false
    try {
      await deliver(c.env, email, code, purpose, nonce)
    } catch (e) {
      await run(c, 'DELETE FROM email_codes WHERE nonce=?', nonce)
      console.warn({
        event: 'otp_delivery_failed',
        category: /^E_[A-Z_]+$/.test(e?.code) ? e.code : 'provider',
      })
      return false
    }
    return true
  }

  app.post('/api/recovery/request', async (c) => {
    await throttle(c, 'send', 12)
    const data = await c.req.json()
    const purpose = data?.purpose
    check(purpose === 'reset' || purpose === 'link')
    const email = checkEmail(data.email)
    check(c.env.OTP_SECRET?.length >= 32 && (c.env.RESEND_API_KEY?.trim() || c.env.EMAIL), 'ระบบอีเมลยังไม่พร้อมใช้งาน', 503)
    await limit(c, 'mail:' + (await digest(email)), 6, 60 * minute)
    await run(c, 'DELETE FROM email_codes WHERE expires<=?', now())
    if (purpose === 'link') {
      const u = member(c)
      check(isProof(data.proof))
      const row = await one(c, 'SELECT salt,hash FROM users WHERE id=? AND blocked=0', u.id)
      check(row && same(await stretch(data.proof, row.salt, 12000), row.hash), 'รหัสผ่านปัจจุบันไม่ถูกต้อง', 403)
      check(await issue(c, purpose, u.id, email, c.get('session')), invalidMail, 503)
    } else {
      const name = checkName(data.name)
      // Return the same response for absent, unverified, blocked and valid users.
      // An initial admin address can only be provisioned by a D1 operator.
      c.executionCtx.waitUntil(
        (async () => {
          const target = await one(
            c,
            `SELECT u.id FROM users u JOIN user_email m ON m.user=u.id
          WHERE u.name=? AND m.email=? AND u.blocked=0 AND (m.verified>0 OR u.admin=1)`,
            name,
            email,
          )
          if (target) await issue(c, purpose, target.id, email, null)
        })().catch(() => console.warn({ event: 'reset_service_error' })),
      )
    }
    return ok(c)
  })

  async function verify(c, purpose, name, email, code, session) {
    check(typeof code === 'string' && /^\d{6}$/.test(code), badCode)
    const row = await one(
      c,
      `UPDATE email_codes SET tries=tries+1
        WHERE user=(SELECT id FROM users WHERE name=? AND blocked=0) AND purpose=? AND email=?
        AND session IS ? AND tries<5 AND expires>? RETURNING user,nonce,verifier`,
      name,
      purpose,
      email,
      session,
      now(),
    )
    check(
      row && c.env.OTP_SECRET && same(await tag(c.env.OTP_SECRET, row.nonce, code), row.verifier),
      badCode,
    )
    return row
  }

  app.post('/api/recovery/link', async (c) => {
    const u = member(c)
    await throttle(c, 'verify', 20)
    const data = await c.req.json(),
      email = checkEmail(data?.email)
    const session = c.get('session')
    const row = await verify(c, 'link', u.name, email, data.code, session)
    const result = await c.env.DB.batch([
      sql(
        c,
        `INSERT INTO user_email(user,email,verified)
        SELECT e.user,e.email,? FROM email_codes e JOIN sessions s ON s.user=e.user AND s.id=e.session
        JOIN users u ON u.id=e.user
        WHERE e.nonce=? AND e.session=? AND e.purpose='link' AND e.expires>? AND s.expires>? AND u.blocked=0
        ON CONFLICT(user) DO UPDATE SET email=excluded.email,verified=excluded.verified`,
        now(),
        row.nonce,
        session,
        now(),
        now(),
      ),
      sql(c, `DELETE FROM email_codes WHERE user=? AND purpose='reset' AND changes()>0`, u.id),
      sql(c, 'DELETE FROM email_codes WHERE nonce=?', row.nonce),
    ]).catch((e) => {
      if (String(e.message).includes('UNIQUE')) check(false, 'ไม่สามารถผูกอีเมลนี้ได้ กรุณาใช้อีเมลอื่น', 409)
      throw e
    })
    check(result[0].meta.changes === 1, badCode)
    return ok(c)
  })

  app.post('/api/recovery/reset', async (c) => {
    await throttle(c, 'verify', 20)
    const data = await c.req.json()
    const name = checkName(data?.name)
    check(isProof(data.proof))
    const owner = data.purpose === 'owner'
    check(owner || data.purpose === 'reset')
    const salt = uid(),
      hash = await stretch(data.proof, salt, 12000)
    let condition, token
    if (owner) {
      check(typeof data.code === 'string' && /^[a-f0-9]{48}$/.test(data.code), badCode)
      token = data.code
      condition = `admin=1 AND EXISTS (SELECT 1 FROM owner_recovery r WHERE r.name=users.name AND r.code=? AND r.expires>unixepoch())`
    } else {
      const row = await verify(c, 'reset', name, checkEmail(data.email), data.code, null)
      token = row.nonce
      condition = `EXISTS(SELECT 1 FROM email_codes e JOIN user_email m ON e.user=m.user AND m.email=e.email
       WHERE e.user=users.id AND e.purpose='reset' AND e.nonce=? AND e.expires>unixepoch()*1000 AND (m.verified>0 OR users.admin=1))`
    }
    // The fresh salt ties all cleanup to the single transaction which actually changed the password.
    const target = 'SELECT id FROM users WHERE name=? AND salt=?'
    const result = await c.env.DB.batch([
      sql(
        c,
        `UPDATE users SET salt=?,hash=? WHERE name=? AND blocked=0 AND ${condition}`,
        salt,
        hash,
        name,
        token,
      ),
      sql(c, `DELETE FROM sessions WHERE user=(${target})`, name, salt),
      sql(c, `DELETE FROM email_codes WHERE user=(${target})`, name, salt),
      sql(c, `DELETE FROM owner_recovery WHERE name=? AND EXISTS(${target})`, name, name, salt),
      ...(owner
        ? [sql(c, `DELETE FROM user_email WHERE verified=0 AND user=(${target})`, name, salt)]
        : [
            sql(
              c,
              `UPDATE user_email SET verified=? WHERE user=(${target}) AND verified=0`,
              now(),
              name,
              salt,
            ),
          ]),
    ])
    check(result[0].meta.changes === 1, badCode)
    return ok(c)
  })
}
