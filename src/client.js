export async function api(path, data, method) {
  const res = await fetch('/api/' + path, {
    method: method || (data === undefined ? 'GET' : 'POST'),
    headers: { 'X-Moon': '1', 'Content-Type': data instanceof Blob ? data.type : 'application/json' },
    body: data instanceof Blob ? data : JSON.stringify(data),
  })
  const body = await res.json().catch(() => ({ error: 'การเชื่อมต่อขัดข้อง' }))
  if (!res.ok || body.error) throw Error(body.error || 'ทำรายการไม่สำเร็จ')
  return body
}
export function local(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem('moon:' + key)) ?? fallback
  } catch {
    return fallback
  }
}
export function save(key, value) {
  try {
    localStorage.setItem('moon:' + key, JSON.stringify(value))
  } catch {}
}
export const media = (id) => '/media/' + id
export const date = (stamp) =>
  new Date(stamp).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' })
export const link = (...args) => '#/' + args.join('/')
export const go = (...args) => {
  location.hash = link(...args)
}
