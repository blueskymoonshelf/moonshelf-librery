import { supportAddress, hex } from './shared.js'

const senders = {
  support: ['MoonShelf Support', supportAddress],
  otp: ['MoonShelf', 'noreply@moonshelf.online'],
  notification: ['MoonShelf', 'notification@moonshelf.online'],
}
export const mailProvider = (env) => env.RESEND_API_KEY?.trim() ? 'Resend' : 'Cloudflare'

function failure(code) {
  return Object.assign(new Error('Email delivery not confirmed'), { code })
}

export async function sendMail(env, kind, message, requestId) {
  const [name, email] = senders[kind]
  if (mailProvider(env) === 'Cloudflare') {
    if (!env.EMAIL || kind === 'notification') throw failure('E_NOT_CONFIGURED')
    return env.EMAIL.send({
      ...message,
      from: { name, email: kind === 'otp' ? 'noreply@mail.moonshelf.online' : email },
    })
  }
  const payload = JSON.stringify({
    from: name + ' <' + email + '>',
    to: [message.to],
    subject: message.subject,
    text: message.text,
    html: message.html,
    reply_to: supportAddress,
  })
  // Keep retries of the same message idempotent while allowing edits to failed drafts.
  const fingerprint = kind === 'otp' ? requestId :
    hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(requestId + ':' + payload)))
  // Never try a second provider after a timeout. Resend may already have accepted the request.
  // Workers supports manual redirects. Reject 3xx below without forwarding the API key.
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    redirect: 'manual',
    signal: AbortSignal.timeout(12000),
    headers: {
      Authorization: 'Bearer ' + env.RESEND_API_KEY.trim(),
      'Content-Type': 'application/json',
      'User-Agent': 'MoonShelf/1.0',
      'Idempotency-Key': 'moonshelf/' + kind + '/' + fingerprint,
    },
    body: payload,
  })
  if (!response.ok) {
    const codes = {401:'E_RESEND_AUTH',403:'E_RESEND_DOMAIN',422:'E_RESEND_INVALID',429:'E_RESEND_LIMIT'}
    throw failure(codes[response.status] || 'E_RESEND_REQUEST')
  }
  const data = await response.json()
  if (typeof data?.id !== 'string' || !data.id) throw failure('E_RESEND_REQUEST')
  return { messageId: data.id }
}
