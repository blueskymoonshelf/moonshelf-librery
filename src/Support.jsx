import React, { useEffect, useState } from 'react'
import { ChatCircleText, PaperPlaneTilt, ArrowsClockwise } from '@phosphor-icons/react'
import { api } from './client'
import './mail.css'

export default function Support({ notify }) {
  const [messages, setMessages] = useState()
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  const [version, reload] = useState(0)
  useEffect(() => {
    let active = true
    fail('')
    api('support')
      .then((r) => {
        if (active) setMessages(r.messages)
      })
      .catch((e) => {
        if (active) fail(e.message)
      })
    return () => {
      active = false
    }
  }, [version])
  async function send(e) {
    e.preventDefault()
    if (busy) return
    const form = e.currentTarget
    wait(true)
    try {
      await api('support', Object.fromEntries(new FormData(form)))
      form.reset()
      notify('ส่งข้อความถึงทีมงานแล้ว')
      reload((n) => n + 1)
    } catch (e) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <main className="wrap ms-support">
      <div className="eyebrow">
        <ChatCircleText weight="duotone" /> MoonShelf Support
      </div>
      <h1>ติดต่อทีมงาน</h1>
      <p>ส่งข้อความถึงผู้ดูแลและกลับมาอ่านคำตอบได้ที่หน้านี้ กรุณาอย่าส่งรหัสผ่านหรือรหัส OTP</p>
      <form onSubmit={send}>
        <label>
          หัวข้อ
          <input name="subject" required maxLength={180} placeholder="เรื่องที่ต้องการให้ช่วย" />
        </label>
        <label>
          ข้อความ
          <textarea
            name="body"
            required
            maxLength={10000}
            rows={5}
            placeholder="ระบุรายละเอียด เช่น ชื่อเรื่องและตอนที่พบปัญหา"
          />
        </label>
        <button className="primary" disabled={busy}>
          <PaperPlaneTilt />
          {busy ? 'กำลังส่ง…' : 'ส่งข้อความ'}
        </button>
      </form>
      <div className="ms-bar">
        <h2>ข้อความของฉัน</h2>
        <button aria-label="รีเฟรชข้อความ" onClick={() => reload((n) => n + 1)}>
          <ArrowsClockwise />
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {messages?.length === 0 && <p>ยังไม่มีข้อความ</p>}
      {messages?.map((m) => (
        <article key={m.id} className={m.status === 'sent' ? 'team' : ''}>
          <div className="ms-bar">
            <b>{m.status === 'sent' ? 'ทีมงาน MoonShelf' : 'คุณ'}</b>
            <small>{new Date(m.created).toLocaleString('th-TH')}</small>
          </div>
          <h3>{m.subject}</h3>
          <p className="ms-body">{m.body}</p>
        </article>
      ))}
    </main>
  )
}
