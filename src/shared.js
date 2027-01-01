export const genres = [
  'แอ็กชัน',
  'แฟนตาซี',
  'โรแมนซ์',
  'ผจญภัย',
  'คอมเมดี้',
  'ชีวิตประจำวัน',
  'ดราม่า',
  'ลึกลับ',
  'สยองขวัญ',
  'ไซไฟ',
  'กีฬา',
  'ประวัติศาสตร์',
  'วาย',
  'ยูริ',
  'อื่น ๆ',
]
export const maxPages = 200
export const maxImage = 8 * 1024 * 1024
export const hex = (bytes) =>
  Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('')
export async function stretch(secret, salt, iterations) {
  const encode = (s) => new TextEncoder().encode(s)
  const key = await crypto.subtle.importKey('raw', encode(secret), 'PBKDF2', false, ['deriveBits'])
  return hex(
    await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: encode(salt), iterations, hash: 'SHA-256' },
      key,
      256,
    ),
  )
}
export const credential = (name, password) =>
  stretch(password, 'MoonShelf:v1:' + name.trim().toLowerCase(), 600000)

export const supportAddress = 'moon.support@moonshelf.online'
