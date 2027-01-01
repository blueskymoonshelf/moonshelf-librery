// Only needed when the domain and the MoonShelf app are in separate accounts.
// No public HTTP endpoint. Keep the destination fixed and refuse redirects.
export default {
  async email(message, env) {
    if (message.to?.toLowerCase() !== 'moon.support@moonshelf.online')
      return message.setReject('Unknown mailbox')
    if (message.rawSize > 8 * 1024 * 1024) return message.setReject('Message exceeds 8 MiB')
    if (!/^[0-9a-f]{64}$/.test(env.MAIL_RELAY_SECRET)) throw Error('Missing relay secret')
    const response = await fetch('https://moonshelf.shiaeitsuka.workers.dev/api/mail/incoming', {
      method: 'POST',
      redirect: 'manual',
      headers: { 'Content-Type': 'message/rfc822', Authorization: 'Bearer ' + env.MAIL_RELAY_SECRET },
      body: message.raw,
    })
    if (response.status !== 204) throw Error('Mailbox did not acknowledge delivery')
  },
}
