import React, { useState, useEffect } from 'react'
import { EnvelopeSimple, ShieldCheck, Copy, CheckCircle, ArrowLeft } from '@phosphor-icons/react'
import { api } from './client'
import { credential } from './shared'
import './recovery.css'

export default function Recovery({ purpose, user, set, finish }) {
  const link = purpose === 'link'
  const owner = purpose === 'owner'
  const [name, rename] = useState(link ? user?.name || '' : '')
  const [email, address] = useState('')
  const [sent, sentTo] = useState(false)
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  const [copied, copying] = useState(false)
  const [until, deadline] = useState(0)
  const [tick, clock] = useState(Date.now())
  const [complete, success] = useState(false)
  const remaining = Math.max(0, Math.ceil((until - tick) / 1000))
  const confirm = sent || owner
  const validName = /^[a-zA-Z0-9_]{3,32}$/.test(name.trim())
  const query = validName
    ? "INSERT OR REPLACE INTO owner_recovery(name) SELECT name FROM users WHERE admin=1 AND blocked=0 AND name='" +
      name.trim().toLowerCase() +
      "' RETURNING code;"
    : ''
  useEffect(() => {
    if (!remaining) return
    const timer = setTimeout(() => clock(Date.now()), 1000)
    return () => clearTimeout(timer)
  }, [remaining, tick])
  async function request(password) {
    if (remaining || busy) return
    wait(true)
    fail('')
    try {
      await api('recovery/request', {
        name,
        email,
        purpose,
        proof: link ? await credential(name, password) : undefined,
      })
      sentTo(true)
      clock(Date.now())
      deadline(Date.now() + 60000)
    } catch (e) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  async function submit(e) {
    e.preventDefault()
    const values = Object.fromEntries(new FormData(e.currentTarget))
    if (!confirm) return request(values.current)
    if (!link && values.password !== values.repeat) return fail('รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน')
    if (busy) return
    fail('')
    wait(true)
    try {
      const code = values.code.trim()
      if (link) await api('recovery/link', { email, code })
      else
        await api('recovery/reset', {
          name,
          email,
          code,
          purpose,
          proof: await credential(name, values.password),
        })
      success(true)
      finish(link)
    } catch (e) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  const back = () => {
    sentTo(false)
    fail('')
    copying(false)
  }
  const switchTo = (mode) => {
    if (!busy) set(mode)
  }
  if (complete)
    return (
      <section className="recovery">
        <CheckCircle weight="duotone" className="recoverIcon" />
        <h2>{link ? 'ผูกอีเมลสำเร็จ' : 'ตั้งรหัสผ่านใหม่แล้ว'}</h2>
        <p role="status">
          {link ? 'ใช้ที่อยู่อีเมลนี้กู้คืนบัญชีได้เมื่อคุณลืมรหัสผ่าน' : 'ออกจากระบบทุกเครื่องแล้ว กรุณาเข้าสู่ระบบด้วยรหัสผ่านใหม่'}
        </p>
        <button className="primary" onClick={() => set(link ? '' : 'login')}>
          {link ? 'เสร็จสิ้น' : 'เข้าสู่ระบบ'}
        </button>
      </section>
    )
  return (
    <section className="recovery">
      {owner ? (
        <ShieldCheck weight="duotone" className="recoverIcon" />
      ) : (
        <EnvelopeSimple weight="duotone" className="recoverIcon" />
      )}
      <h2>
        {owner
          ? 'กู้บัญชีผู้ดูแล'
          : sent
            ? link
              ? 'ยืนยันอีเมล'
              : 'ตั้งรหัสผ่านใหม่'
            : link
              ? user?.emailVerified
                ? 'เปลี่ยนอีเมลกู้คืน'
                : 'ผูกอีเมลกู้คืน'
              : 'ลืมรหัสผ่าน'}
      </h2>
      <p>
        {owner ? (
          'สำหรับเจ้าของเว็บที่เข้าถึงฐานข้อมูล Cloudflare D1 ได้เท่านั้น'
        ) : sent ? (
          <>
            {link ? 'กรอกรหัสที่ส่งไปยัง' : 'หากข้อมูลตรงกับบัญชี ระบบจะส่งรหัสไปยัง'} <b>{email}</b> รหัสใช้ได้ 10 นาที
          </>
        ) : link ? (
          'ยืนยันด้วยรหัสผ่านปัจจุบัน แล้วกรอก OTP ที่ได้รับทางอีเมล'
        ) : (
          'กรอกชื่อผู้ใช้และอีเมลที่ผูกไว้เพื่อรับ OTP สำหรับตั้งรหัสผ่านใหม่'
        )}
      </p>
      <form onSubmit={submit} key={sent ? 'confirm' : 'request'}>
        {!link && !sent && (
          <label>
            ชื่อผู้ใช้
            <input
              required
              autoComplete="username"
              name="name"
              value={name}
              onChange={(e) => {
                rename(e.target.value)
                copying(false)
              }}
              pattern="[a-zA-Z0-9_]{3,32}"
              placeholder="ชื่อผู้ใช้ MoonShelf"
            />
          </label>
        )}
        {!confirm && (
          <>
            <label>
              อีเมล
              <input
                type="email"
                name="email"
                value={email}
                onChange={(e) => address(e.target.value.trim())}
                maxLength={254}
                autoComplete="email"
                required
                placeholder="name@example.com"
              />
            </label>
            {link && (
              <label>
                รหัสผ่านปัจจุบัน
                <input
                  type="password"
                  name="current"
                  required
                  autoComplete="current-password"
                  maxLength={128}
                />
              </label>
            )}
          </>
        )}
        {owner && (
          <details className="ownerHelp" open={validName}>
            <summary>วิธีสร้างรหัสกู้คืนใน Cloudflare</summary>
            <p>
              ไปที่ Cloudflare → D1 → moonshelf-db → Console ในบัญชีของเว็บ แล้วรันคำสั่งนี้ด้วยตัวเอง
              เก็บผลลัพธ์เป็นความลับ
            </p>
            {query ? (
              <>
                <code>{query}</code>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(query)
                      copying(true)
                    } catch {
                      fail('แตะค้างที่คำสั่งเพื่อคัดลอก')
                    }
                  }}
                >
                  <Copy />
                  {copied ? 'คัดลอกแล้ว' : 'คัดลอกคำสั่ง'}
                </button>
              </>
            ) : (
              <small>กรอกชื่อผู้ใช้ก่อนเพื่อแสดงคำสั่ง</small>
            )}
          </details>
        )}
        {confirm && (
          <>
            <label>
              {owner ? 'รหัสกู้คืนจาก D1 (ใช้ได้ 20 นาที)' : 'รหัส OTP 6 หลัก'}
              <input
                className={owner ? '' : 'pinInput'}
                name="code"
                type={owner ? 'password' : 'text'}
                required
                inputMode={owner ? 'text' : 'numeric'}
                autoComplete="one-time-code"
                pattern={owner ? '[a-f0-9]{48}' : '[0-9]{6}'}
                maxLength={owner ? 48 : 6}
                placeholder={owner ? 'วางรหัสกู้คืนที่นี่' : '000000'}
              />
            </label>
            {!link && (
              <>
                <label>
                  รหัสผ่านใหม่
                  <input
                    name="password"
                    placeholder="อย่างน้อย 10 ตัวอักษร"
                    type="password"
                    minLength={10}
                    maxLength={128}
                    required
                    autoComplete="new-password"
                  />
                </label>
                <label>
                  ยืนยันรหัสผ่านใหม่
                  <input
                    name="repeat"
                    type="password"
                    minLength={10}
                    maxLength={128}
                    required
                    autoComplete="new-password"
                  />
                </label>
              </>
            )}
          </>
        )}
        {error && <span role="alert">{error}</span>}
        <button className="primary" disabled={busy || (!confirm && remaining > 0)}>
          {busy
            ? 'กำลังดำเนินการ…'
            : confirm
              ? link
                ? 'ยืนยันอีเมล'
                : 'บันทึกรหัสผ่านใหม่'
              : remaining
                ? 'ขอรหัสใหม่ได้ใน ' + remaining + ' วินาที'
                : 'ส่ง OTP ทางอีเมล'}
        </button>
      </form>
      {sent && (
        <div className="retryRow">
          <button disabled={busy} className="plain" onClick={back}>
            <ArrowLeft />
            แก้ไขข้อมูล
          </button>
          <button
            disabled={busy || remaining > 0}
            className="plain"
            onClick={() => (link ? back() : request())}
          >
            {remaining ? 'ส่งใหม่ใน ' + remaining + ' วินาที' : link ? 'ยืนยันเพื่อส่งใหม่' : 'ส่งรหัสอีกครั้ง'}
          </button>
        </div>
      )}
      {!owner && !sent && (
        <small className="mailNotice">หากไม่ได้รับ OTP โปรดตรวจสอบอีเมลและโฟลเดอร์สแปม รหัสมีอายุ 10 นาที</small>
      )}
      {!link && !sent && (
        <button
          className="plain center"
          disabled={busy}
          onClick={() => switchTo(owner ? 'reset' : 'owner')}
        >
          {owner ? 'ใช้ OTP ทางอีเมล' : 'กู้บัญชีผู้ดูแลผ่าน Cloudflare'}
        </button>
      )}
      {!sent && (
        <button disabled={busy} className="plain center" onClick={() => switchTo(link ? '' : 'login')}>
          {link ? 'ไว้ภายหลัง' : 'กลับไปเข้าสู่ระบบ'}
        </button>
      )}
    </section>
  )
}
