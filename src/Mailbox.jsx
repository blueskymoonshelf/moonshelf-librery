import React, { useEffect, useState, useRef } from 'react'
import {
  Tray,
  PaperPlaneTilt,
  Star,
  PencilSimple,
  Archive,
  Trash,
  EnvelopeSimple,
  EnvelopeOpen,
  ArrowBendUpLeft,
  ArrowLeft,
  ArrowsClockwise,
  CaretLeft,
  CaretRight,
  MagnifyingGlass,
  ChatCircleText,
  Paperclip,
  FloppyDisk,
  ArrowCounterClockwise,
  X,
  Clock,
} from '@phosphor-icons/react'
import { api } from './client'
import { supportAddress } from './shared'
import './mail.css'

const folders = [
  ['inbox', 'กล่องเข้า', Tray],
  ['sent', 'ส่งแล้ว', PaperPlaneTilt],
  ['drafts', 'ฉบับร่าง', PencilSimple],
  ['starred', 'ติดดาว', Star],
  ['archive', 'เก็บถาวร', Archive],
  ['trash', 'ถังขยะ', Trash],
]
const statuses = { draft: 'ฉบับร่าง', failed: 'ส่งไม่สำเร็จ', sending: 'รอยืนยันการส่ง', sent: 'ส่งแล้ว' }
const stamp = (time, full = false) =>
  new Date(time).toLocaleString(
    'th-TH',
    full
      ? { dateStyle: 'medium', timeStyle: 'short' }
      : new Date(time).toDateString() === new Date().toDateString()
        ? { hour: '2-digit', minute: '2-digit' }
        : { day: 'numeric', month: 'short' },
  )

function Tool({ icon: Icon, label, onClick, active = false }) {
  return (
    <button
      type="button"
      className={'ms-tool' + (active ? ' is-star' : '')}
      title={label}
      aria-label={label}
      onClick={onClick}
    >
      <Icon weight={active ? 'fill' : 'regular'} />
    </button>
  )
}

function Editor({ initial, onClose, onDone, dirty }) {
  const [draft, set] = useState(initial)
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const site = draft.channel === 'site'
  const bind = (k) => ({
    value: draft[k],
    onChange: (e) => {
      dirty.current = true
      set({ ...draft, [k]: e.target.value })
    },
  })
  useEffect(() => {
    const before = (e) => {
      if (dirty.current) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', before)
    return () => window.removeEventListener('beforeunload', before)
  }, [dirty])
  async function submit(e) {
    e.preventDefault()
    if (busy) return
    const save = e.nativeEvent.submitter?.value === 'save'
    wait(true)
    fail('')
    try {
      await api('admin/mail/send', { ...draft, draft: save })
      dirty.current = false
      onDone(save, site)
    } catch (err) {
      fail(err.message)
    } finally {
      wait(false)
    }
  }
  return (
    <form className="ms-editor" onSubmit={submit}>
      <div className="ms-bar">
        <h3>{site ? 'ตอบกลับในเว็บไซต์' : draft.replyTo ? 'ตอบอีเมล' : 'เขียนอีเมล'}</h3>
        <button
          type="button"
          className="ms-tool"
          aria-label="ปิดหน้าต่างเขียน"
          disabled={busy}
          onClick={onClose}
        >
          <X />
        </button>
      </div>
      <small>{site ? 'ส่งคำตอบเข้ากล่องข้อความของสมาชิกเท่านั้น' : 'จาก ' + supportAddress}</small>
      <label>
        {site ? 'ถึงสมาชิก' : 'ถึง'}
        <input
          type={site ? 'text' : 'email'}
          required
          maxLength={254}
          readOnly={!!draft.replyTo}
          placeholder="name@example.com"
          {...bind('to')}
        />
      </label>
      <label>
        หัวข้อ
        <input required maxLength={180} {...bind('subject')} />
      </label>
      <label>
        ข้อความ
        <textarea rows={8} required maxLength={10000} placeholder="เขียนข้อความที่นี่…" {...bind('body')} />
      </label>
      {!site && (
        <small>หากผู้ให้บริการไม่ยืนยันการรับอีเมล ระบบจะเก็บข้อความไว้ในฉบับร่าง</small>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="ms-buttons">
        <button disabled={busy} className="primary" value="send">
          <PaperPlaneTilt />
          {site ? 'ส่งคำตอบ' : 'ส่งอีเมล'}
        </button>
        <button disabled={busy} value="save">
          <FloppyDisk />
          บันทึกร่าง
        </button>
      </div>
    </form>
  )
}

export default function Mailbox({ notify }) {
  const [folder, choose] = useState('inbox')
  const [query, search] = useState('')
  const [page, paginate] = useState(0)
  const [list, update] = useState()
  const [version, change] = useState(0)
  const [selected, select] = useState()
  const [draft, edit] = useState()
  const [error, fail] = useState('')
  const dirty = useRef(false),
    request = useRef(0),
    pane = useRef()
  const refresh = () => change((n) => n + 1)
  const active = !!(selected || draft)
  useEffect(() => {
    let alive = true
    const load = () =>
      api('admin/mail?' + new URLSearchParams({ folder, page, q: query.trim() }))
        .then((data) => {
          if (!alive) return
          if (!data.messages.length && page > 0) {
            paginate((n) => Math.max(0, n - 1))
            return
          }
          update(data)
          fail('')
        })
        .catch((e) => {
          if (alive) fail(e.message)
        })
    const timer = setTimeout(load, query ? 250 : 0)
    const poll = setInterval(() => {
      if (!document.hidden) load()
    }, 60000)
    return () => {
      alive = false
      clearTimeout(timer)
      clearInterval(poll)
    }
  }, [folder, page, query, version])
  useEffect(() => {
    if (active && matchMedia('(max-width: 760px)').matches)
      pane.current?.scrollIntoView({ block: 'start' })
  }, [selected?.id, draft?.id])
  function leave() {
    if (dirty.current && !confirm('ปิดโดยไม่บันทึกข้อความที่เพิ่งแก้ไข?')) return false
    request.current++
    dirty.current = false
    edit(null)
    select(null)
    return true
  }
  function switchTo(key) {
    if (!leave()) return
    choose(key)
    search('')
    paginate(0)
    update()
    refresh()
  }
  function compose(m, previous = false) {
    if (!leave()) return
    edit({
      id: previous ? m.id.slice(4) : crypto.randomUUID(),
      channel: m?.channel || 'email',
      to: m?.peer || '',
      subject: previous
        ? m.subject
        : m
          ? (/^re:/i.test(m.subject) ? m.subject : 'Re: ' + m.subject).slice(0, 180)
          : '',
      body: previous ? m.body : '',
      replyTo: previous ? m.reply_to : m?.id,
    })
  }
  async function flag(m, key, close = false) {
    const value = !m[key]
    try {
      await api('admin/mail/' + m.id + '/flag', { flag: key, value })
      if (close) {
        select((current) => (current?.id === m.id ? null : current))
      } else select((current) => (current?.id === m.id ? { ...current, [key]: Number(value) } : current))
      refresh()
    } catch (e) {
      notify(e.message)
    }
  }
  async function read(id) {
    if (!leave()) return
    const n = request.current
    try {
      const m = await api('admin/mail/' + id)
      if (n !== request.current) return
      select(m)
      if (!m.seen) await flag(m, 'seen')
    } catch (e) {
      notify(e.message)
    }
  }
  const m = selected
  return (
    <section className="ms-mail" aria-label="กล่องจดหมาย">
      <div className="ms-bar ms-top">
        <div>
          <h2>กล่องจดหมาย</h2>
          <span>{supportAddress}</span>
        </div>
        <button className="primary" onClick={() => compose()}>
          <PencilSimple weight="bold" />
          เขียนอีเมล
        </button>
      </div>
      {list && (
        <p className="ms-note">
          <PaperPlaneTilt />
          {list.provider === 'Resend'
            ? 'ส่งผ่าน Resend · รับผ่าน Cloudflare'
            : 'ยังไม่ได้ตั้งคีย์ Resend · Cloudflare ส่งได้เฉพาะผู้รับที่ยืนยันแล้ว'}
        </p>
      )}
      {list && !list.incoming && (
        <p className="ms-note">
          <Clock />
          รับข้อความในเว็บได้แล้ว · ยังไม่ยืนยันการรับอีเมลจากภายนอก
        </p>
      )}
      <div className="ms-folders" role="group" aria-label="โฟลเดอร์">
        {folders.map(([key, title, Icon]) => (
          <button key={key} aria-pressed={key === folder} onClick={() => switchTo(key)}>
            <Icon weight={key === folder ? 'duotone' : 'regular'} />
            {title}
            {key === 'inbox' && !!list?.unread && <strong>{list.unread}</strong>}
          </button>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      <div className={'ms-split' + (active ? ' opened' : '')}>
        <div className="ms-index">
          <div className="ms-bar ms-filter">
            <label className="ms-find">
              <MagnifyingGlass />
              <input
                aria-label="ค้นหาจดหมาย"
                type="search"
                placeholder="ค้นหาในโฟลเดอร์นี้"
                value={query}
                maxLength={100}
                onChange={(e) => {
                  search(e.target.value)
                  paginate(0)
                }}
              />
            </label>
            <Tool icon={ArrowsClockwise} label="รีเฟรชกล่องจดหมาย" onClick={refresh} />
          </div>
          <div className="ms-list">
            {!list && !error && <p role="status">กำลังโหลด…</p>}
            {list?.messages.length === 0 && (
              <div className="ms-zero">
                <Tray weight="duotone" />
                <b>{query ? 'ไม่พบข้อความ' : 'ไม่มีข้อความในโฟลเดอร์นี้'}</b>
              </div>
            )}
            {list?.messages.map((row) => (
              <button
                className={'ms-item' + (!row.seen ? ' new' : '')}
                key={row.id}
                aria-current={row.id === m?.id}
                onClick={() => read(row.id)}
              >
                <div className="ms-bar">
                  <span>
                    {row.channel === 'site' ? <ChatCircleText /> : <EnvelopeSimple />}
                    {row.status !== 'received' ? 'ถึง ' : ''}
                    {row.peer}
                  </span>
                  <time>{stamp(row.created)}</time>
                </div>
                <b>
                  {!!row.starred && <Star className="is-star" weight="fill" />}
                  {!!row.attachments && <Paperclip />}
                  {row.subject}
                </b>
                <span>
                  {statuses[row.status] && statuses[row.status] + ' · '}
                  {row.preview}
                </span>
              </button>
            ))}
          </div>
          {(page > 0 || list?.more) && (
            <div className="ms-bar ms-pager">
              <button aria-label="หน้าก่อน" disabled={!page} onClick={() => paginate(page - 1)}>
                <CaretLeft />
              </button>
              หน้า {page + 1}
              <button aria-label="หน้าถัดไป" disabled={!list?.more} onClick={() => paginate(page + 1)}>
                <CaretRight />
              </button>
            </div>
          )}
        </div>
        <div className="ms-pane" ref={pane}>
          {draft ? (
            <Editor
              initial={draft}
              key={draft.id}
              dirty={dirty}
              onClose={leave}
              onDone={(save, site) => {
                switchTo(save ? 'drafts' : 'sent')
                notify(save ? 'บันทึกร่างแล้ว' : site ? 'ส่งคำตอบให้สมาชิกแล้ว' : 'ผู้ให้บริการรับอีเมลเข้าคิวแล้ว')
              }}
            />
          ) : m ? (
            <article>
              <div className="ms-bar ms-tools">
                <Tool icon={ArrowLeft} label="กลับไปที่รายการ" onClick={leave} />
                <div>
                  <Tool
                    icon={Star}
                    active={!!m.starred}
                    label={m.starred ? 'เลิกติดดาว' : 'ติดดาวข้อความ'}
                    onClick={() => flag(m, 'starred')}
                  />
                  {m.status === 'received' && (
                    <Tool
                      icon={m.seen ? EnvelopeSimple : EnvelopeOpen}
                      label={m.seen ? 'ทำเครื่องหมายว่ายังไม่ได้อ่าน' : 'ทำเครื่องหมายว่าอ่านแล้ว'}
                      onClick={() => flag(m, 'seen', !!m.seen)}
                    />
                  )}
                  {!m.trashed && ['received', 'sent'].includes(m.status) && (
                    <Tool
                      icon={m.archived ? ArrowCounterClockwise : Archive}
                      label={m.archived ? 'นำออกจากที่เก็บ' : 'เก็บข้อความถาวร'}
                      onClick={() => flag(m, 'archived', true)}
                    />
                  )}
                  <Tool
                    icon={m.trashed ? ArrowCounterClockwise : Trash}
                    label={m.trashed ? 'กู้คืน' : 'ย้ายไปถังขยะ'}
                    onClick={() => flag(m, 'trashed', true)}
                  />
                </div>
              </div>
              <div className="ms-letter">
                <small>
                  {m.channel === 'site' ? 'ข้อความในเว็บ' : 'อีเมล'} · {statuses[m.status] || 'ได้รับแล้ว'} ·{' '}
                  {stamp(m.created, true)}
                </small>
                <h3>{m.subject}</h3>
                <p className="ms-peer">
                  {m.status === 'received' ? 'จาก ' : 'ถึง '}
                  <b>{m.peer}</b>
                </p>
                <p className="ms-body">{m.body}</p>
                {!!m.attachments && (
                  <a className="ms-file" href={'/api/admin/mail/' + m.id + '/source'} download>
                    <Paperclip />
                    ดาวน์โหลดต้นฉบับ .eml ({m.attachments} ไฟล์แนบ)
                  </a>
                )}
                {!m.trashed && m.status === 'received' && (
                  <button onClick={() => compose(m)}>
                    <ArrowBendUpLeft />
                    ตอบกลับ
                  </button>
                )}
                {!m.trashed && ['failed', 'draft'].includes(m.status) && (
                  <button onClick={() => compose(m, true)}>
                    <PencilSimple />
                    แก้ไขฉบับร่าง
                  </button>
                )}
              </div>
            </article>
          ) : (
            <div className="ms-zero">
              <EnvelopeOpen weight="duotone" />
              <b>เลือกข้อความเพื่ออ่าน</b>
              <span>อีเมลและข้อความจากสมาชิกจะแสดงที่นี่</span>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
