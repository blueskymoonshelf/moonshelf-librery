import React, { useState, useEffect } from 'react'
import {
  Plus,
  Trash,
  PencilSimple,
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  BookOpenText,
  Books,
  Users,
  Eye,
  CrownSimple,
  MagnifyingGlass,
  Files,
  ChatCircleText,
  ChartBar,
  EnvelopeSimple,
  Flag,
} from '@phosphor-icons/react'
import { unzipSync } from 'fflate'
import Analytics from './Analytics'
import Mailbox from './Mailbox'
import { api, date, media, link, go } from './client'
import { genres, maxImage, maxPages } from './shared'

const tabs = ['มังงะ', 'สมาชิก', 'ความคิดเห็น', 'รายงานปัญหา']
const blank = { title: '', summary: '', author: '', genres: [], published: false, complete: false }
const stamp = (t) => new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 16)
async function prepare(file) {
  const img = await createImageBitmap(file).catch(() => null)
  if (!img) throw Error('อ่านภาพไม่ได้ ' + file.name)
  const canvas = document.createElement('canvas')
  const scale = Math.min(1, 1800 / img.width, 8000 / img.height)
  canvas.width = Math.max(1, Math.round(img.width * scale))
  canvas.height = Math.max(1, Math.round(img.height * scale))
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
  img.close()
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.9))
  if (!blob || blob.size > maxImage) throw Error('แปลงไฟล์ไม่ได้หรือเกิน 8 MB ' + file.name)
  return { blob, width: canvas.width, height: canvas.height }
}
async function extract(files) {
  let size = 0
  const pages = []
  for (const f of files) {
    if (/\.zip$/i.test(f.name)) {
      if (f.size > 150e6) throw Error('ZIP ใหญ่เกิน 150 MB')
      const entries = unzipSync(new Uint8Array(await f.arrayBuffer()), {
        filter: (e) => {
          if (!/\.(jpe?g|png|webp)$/i.test(e.name) || e.name.includes('__MACOSX')) return false
          size += e.originalSize
          if (size > 250e6 || e.originalSize > 25e6) throw Error('ภาพใน ZIP มีขนาดใหญ่เกินไป')
          return true
        },
      })
      for (const [name, bytes] of Object.entries(entries)) pages.push(new File([bytes], name))
    } else if (/\.(jpe?g|png|webp)$/i.test(f.name)) pages.push(f)
  }
  if (!pages.length || pages.length > maxPages) throw Error('รองรับ 1–200 ภาพต่อครั้ง')
  return pages.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))
}
function Preview({ file, src, alt }) {
  const [url, pick] = useState(null)
  useEffect(() => {
    if (!file) {
      pick(null)
      return
    }
    const path = URL.createObjectURL(file)
    pick(path)
    return () => URL.revokeObjectURL(path)
  }, [file])
  return url || src ? <img alt={alt} src={url || src} /> : null
}
function BookForm({ book, submit, close }) {
  const [d, change] = useState(book ? { ...book, genres: book.genres.split(',') } : blank)
  const [cover, set] = useState(null),
    [banner, setBanner] = useState(null)
  return (
    <form
      className="editor"
      onSubmit={(e) => {
        e.preventDefault()
        submit(async () => {
          if (!d.genres.length) throw Error('เลือกอย่างน้อยหนึ่งหมวดหมู่')
          const id = cover
            ? (await api('admin/upload?kind=cover', (await prepare(cover)).blob)).id
            : d.cover
          const wide = banner
            ? (await api('admin/upload?kind=cover', (await prepare(banner)).blob)).id
            : d.banner
          return api('admin/book', { ...d, cover: id, banner: wide })
        })
      }}
    >
      <h2>{book ? 'แก้ไขมังงะ' : 'เพิ่มมังงะ'}</h2>
      <label>
        ชื่อเรื่อง
        <input
          required
          value={d.title}
          maxLength="150"
          onChange={(e) => change({ ...d, title: e.target.value })}
        />
      </label>
      <label>
        ผู้เขียน
        <input
          value={d.author}
          maxLength="100"
          onChange={(e) => change({ ...d, author: e.target.value })}
        />
      </label>
      <label>
        เรื่องย่อ
        <textarea
          value={d.summary}
          maxLength="3000"
          onChange={(e) => change({ ...d, summary: e.target.value })}
        />
      </label>
      <label>
        รูปปก (JPEG, PNG หรือ WebP)
        <Preview file={cover} src={book && media(book.cover)} alt="ตัวอย่างปก" />
        <input
          type="file"
          required={!book}
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => set(e.target.files[0])}
        />
      </label>
      <label>
        แบนเนอร์หน้าแรก · แนะนำภาพแนวนอน 3:1
        <Preview file={banner} src={d.banner && media(d.banner)} alt="ตัวอย่างแบนเนอร์" />
        <input
          key={d.banner || 'new'}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => setBanner(e.target.files[0])}
        />
      </label>
      {d.banner && (
        <button
          type="button"
          className="plain"
          onClick={() => {
            change({ ...d, banner: null })
            setBanner(null)
          }}
        >
          นำแบนเนอร์ออก
        </button>
      )}
      <label className="row">
        <input
          type="checkbox"
          checked={!!d.featured}
          onChange={() => change({ ...d, featured: !d.featured })}
        />
        ปักเป็นเรื่องเด่นบนหน้าแรก
      </label>
      <b>หมวดหมู่</b>
      <div className="chips">
        {genres.map((g) => (
          <button
            type="button"
            key={g}
            className={d.genres.includes(g) ? 'active' : ''}
            onClick={() =>
              change({
                ...d,
                genres: d.genres.includes(g) ? d.genres.filter((v) => v !== g) : [...d.genres, g],
              })
            }
          >
            {g}
          </button>
        ))}
      </div>
      <label className="row">
        <input
          type="checkbox"
          checked={!!d.complete}
          onChange={() => change({ ...d, complete: !d.complete })}
        />
        เรื่องจบแล้ว
      </label>
      <label className="row">
        <input
          type="checkbox"
          checked={!!d.published}
          onChange={() => change({ ...d, published: !d.published })}
        />
        เผยแพร่เมื่อมีตอนพร้อมอ่าน
      </label>
      <div className="row">
        <button className="primary">บันทึกเรื่อง</button>
        <button type="button" onClick={close}>
          ยกเลิก
        </button>
      </div>
    </form>
  )
}
function ChapterForm({ chapter, book, number, close, submit, notify }) {
  const [files, set] = useState([]),
    [busy, wait] = useState(false),
    [progress, count] = useState('')
  async function select(e) {
    wait(true)
    try {
      set(await extract([...e.target.files]))
    } catch (e) {
      notify(e.message)
      set([])
    } finally {
      wait(false)
    }
  }
  function move(i, delta) {
    const a = [...files]
    a.splice(i + delta, 0, ...a.splice(i, 1))
    set(a)
  }
  function save(e) {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target))
    submit(async () => {
      if (!files.length && !chapter) throw Error('เลือกภาพอย่างน้อยหนึ่งหน้า')
      const pages = []
      try {
        for (const file of files) {
          count('อัปโหลดหน้า ' + (pages.length + 1) + ' / ' + files.length)
          const { blob, width, height } = await prepare(file)
          pages.push((await api('admin/upload?kind=page&width=' + width + '&height=' + height, blob)).id)
        }
        return await api('admin/chapter', {
          id: chapter?.id,
          book: book.id,
          number: +f.number,
          title: f.title,
          released: new Date(f.released).getTime(),
          pages: pages.length ? pages : undefined,
        })
      } finally {
        count('')
      }
    })
  }
  return (
    <form className="editor" onSubmit={save}>
      <h2>
        {chapter ? 'แก้ไขตอน' : 'เพิ่มตอน'} · {book.title}
      </h2>
      <label>
        เลขตอน
        <input
          name="number"
          type="number"
          min="0"
          step="any"
          defaultValue={chapter?.number ?? number}
          required
        />
      </label>
      <label>
        ชื่อตอน
        <input name="title" defaultValue={chapter?.title} maxLength="160" />
      </label>
      <label>
        เวลาเผยแพร่ตามเวลาเครื่อง
        <input
          type="datetime-local"
          name="released"
          required
          defaultValue={stamp(chapter?.released || Date.now())}
        />
      </label>
      <label>
        รูปภาพหลายหน้า หรือ ZIP สูงสุด 200 หน้า{chapter ? ' (เว้นว่างเพื่อใช้ภาพเดิม)' : ''}
        <input type="file" multiple accept=".jpg,.jpeg,.png,.webp,.zip" onChange={select} />
      </label>
      <small>เรียงตามเลขในชื่อไฟล์ และแปลงเป็น WebP ก่อนอัปโหลด</small>
      <div className="filelist">
        {files.map((f, i) => (
          <div className="line" key={i}>
            <span>
              {i + 1}. {f.name}
            </span>
            <button
              type="button"
              className="icon"
              aria-label="เลื่อนขึ้น"
              disabled={!i}
              onClick={() => move(i, -1)}
            >
              <ArrowUp />
            </button>
            <button
              type="button"
              className="icon"
              aria-label="เลื่อนลง"
              disabled={i === files.length - 1}
              onClick={() => move(i, 1)}
            >
              <ArrowDown />
            </button>
            <button
              type="button"
              className="icon"
              aria-label="นำออก"
              onClick={() => set(files.filter((_, j) => i !== j))}
            >
              <Trash />
            </button>
          </div>
        ))}
      </div>
      <div className="row">
        <button disabled={busy} className="primary">
          {progress || 'บันทึกตอน'}
        </button>
        <button type="button" onClick={close}>
          ยกเลิก
        </button>
      </div>
    </form>
  )
}
export default function Admin({ refresh, notify, statistics, mailbox }) {
  const standalone = statistics || mailbox
  const [q, search] = useState('')
  const [data, set] = useState(),
    [tab, pick] = useState(0),
    [mode, edit] = useState(''),
    [id, select] = useState(''),
    [chapter, choose] = useState(null),
    [saving, wait] = useState(false),
    [error, fail] = useState('')
  async function load() {
    set(await api('admin/dashboard'))
  }
  useEffect(() => {
    if (!standalone) load().catch((e) => fail(e.message))
  }, [standalone])
  useEffect(() => {
    search('')
    window.scrollTo(0, 0)
  }, [tab, id, mode, statistics, mailbox])
  if (!data && !standalone) return <main className="wrap empty">{error || 'กำลังโหลด…'}</main>
  const book = data?.books.find((b) => b.id === id),
    chapters = data?.chapters.filter((c) => c.book === id)
  const close = () => {
    edit('')
    choose(null)
  }
  async function submit(fn) {
    wait(true)
    try {
      const result = await fn()
      if (mode === 'book') select(result.id)
      close()
      await Promise.all([load(), refresh()])
      notify(result.count !== undefined ? 'ลบไฟล์ที่ไม่ได้ใช้แล้ว ' + result.count + ' รายการ' : 'บันทึกแล้ว')
    } catch (e) {
      notify(e.message)
    } finally {
      wait(false)
    }
  }
  function remove(kind, key) {
    if (confirm('ลบรายการนี้และข้อมูลที่เกี่ยวข้องออกจากเว็บ?'))
      submit(() => api((kind === 'comments' ? '' : 'admin/') + kind + '/' + key, undefined, 'DELETE'))
  }
  return (
    <main className="wrap admin">
      <div className="eyebrow">
        <CrownSimple weight="duotone" /> MoonShelf Studio
      </div>
      <h1>จัดการเว็บไซต์</h1>
      {!standalone && (
        <div className="stats">
          {[
            [Books, 'มังงะ', data.books.length],
            [Files, 'ตอน', data.chapters.length],
            [Users, 'สมาชิก', data.userCount],
            [Eye, 'ยอดเปิดตอนสะสม', data.chapters.reduce((n, ch) => n + ch.views, 0)],
          ].map(([Icon, label, value]) => (
            <div key={label}>
              <Icon weight="duotone" />
              <small>{label}</small>
              <strong>{value.toLocaleString('th-TH')}</strong>
            </div>
          ))}
        </div>
      )}
      <fieldset disabled={saving}>
        <div className="chips">
          <button
            className={statistics ? 'active' : ''}
            aria-pressed={statistics}
            onClick={() => go('admin', 'stats')}
          >
            <ChartBar weight="duotone" />
            สถิติ
          </button>
          <button
            className={mailbox ? 'active' : ''}
            aria-pressed={mailbox}
            onClick={() => go('admin', 'mail')}
          >
            <EnvelopeSimple weight="duotone" />
            กล่องจดหมาย
          </button>
          {tabs.map((t, i) => (
            <button
              key={t}
              aria-pressed={!standalone && tab === i}
              className={!standalone && tab === i ? 'active' : ''}
              onClick={() => {
                if (standalone) go('admin')
                pick(i)
                select('')
                close()
              }}
            >
              {React.createElement([BookOpenText, Users, ChatCircleText, Flag][i])}
              {t}
            </button>
          ))}
        </div>
        {mailbox ? (
          <Mailbox notify={notify} />
        ) : statistics ? (
          <Analytics />
        ) : (
          <>
            {!mode && (
              <div className="search">
                <MagnifyingGlass />
                <input
                  type="search"
                  aria-label="ค้นหาในหลังบ้าน"
                  placeholder={book ? 'ค้นหาตอน' : 'ค้นหา' + tabs[tab]}
                  value={q}
                  onChange={(e) => search(e.target.value)}
                />
              </div>
            )}
            {tab === 0 && (
              <>
                {mode === 'book' ? (
                  <BookForm {...{ book, submit, close }} />
                ) : mode === 'chapter' ? (
                  <ChapterForm
                    {...{ book, submit, close, chapter, notify }}
                    number={Math.floor(chapters.at(-1)?.number || 0) + 1}
                  />
                ) : book ? (
                  <>
                    <div className="sectionHeading">
                      <button className="plain" onClick={() => select('')}>
                        <ArrowLeft />
                        รายการมังงะ
                      </button>
                      <button onClick={() => edit('book')}>
                        <PencilSimple />
                        แก้ไขเรื่อง
                      </button>
                    </div>
                    <h2>{book.title}</h2>
                    <p>
                      {book.published
                        ? 'เปิดเผยแพร่ · เรื่องนี้จะแสดงเมื่อมีตอนที่ถึงเวลาเผยแพร่'
                        : 'ฉบับร่าง · แก้ไขเรื่องเพื่อเปิดเผยแพร่'}
                    </p>
                    <button className="primary" onClick={() => edit('chapter')}>
                      <Plus />
                      เพิ่มตอน
                    </button>
                    {chapters
                      .filter((ch) =>
                        (ch.number + ' ' + ch.title).toLowerCase().includes(q.trim().toLowerCase()),
                      )
                      .map((ch) => (
                        <div className="line" key={ch.id}>
                          <span>
                            ตอนที่ {ch.number} {ch.title} · {ch.count} หน้า ·{' '}
                            {ch.released > Date.now() ? 'ตั้งเวลา ' : ''}
                            {new Date(ch.released).toLocaleString('th-TH')}
                          </span>
                          <button
                            aria-label="แก้ไขตอน"
                            className="icon"
                            onClick={() => {
                              choose(ch)
                              edit('chapter')
                            }}
                          >
                            <PencilSimple />
                          </button>
                          <button
                            aria-label="ลบตอน"
                            className="icon"
                            onClick={() => remove('chapters', ch.id)}
                          >
                            <Trash />
                          </button>
                        </div>
                      ))}
                  </>
                ) : (
                  <>
                    <div className="sectionHeading">
                      <h2>รายการมังงะ</h2>
                      <button className="primary" onClick={() => edit('book')}>
                        <Plus />
                        เพิ่มมังงะ
                      </button>
                    </div>
                    {!data.books.length && (
                      <div className="empty">
                        <Books />
                        <h3>เริ่มต้นคลังของคุณ</h3>
                        <p>เพิ่มมังงะ แล้วอัปโหลดตอนแรกเพื่อเปิดให้อ่าน</p>
                      </div>
                    )}
                    {data.books
                      .filter((b) =>
                        [b.author, b.title, b.genres]
                          .join(' ')
                          .toLowerCase()
                          .includes(q.trim().toLowerCase()),
                      )
                      .map((b) => (
                        <div className="line" key={b.id}>
                          <img src={media(b.cover)} width="48" alt="" />
                          <button className="plain" onClick={() => select(b.id)}>
                            {!!b.featured && <CrownSimple weight="duotone" />}
                            {b.title} · {!b.published ? 'ฉบับร่าง' : b.total + ' ตอนพร้อมอ่าน'}
                          </button>
                          <button onClick={() => select(b.id)}>จัดการ</button>
                          <button
                            className="icon"
                            aria-label="ลบเรื่อง"
                            onClick={() => remove('books', b.id)}
                          >
                            <Trash />
                          </button>
                        </div>
                      ))}
                    <button
                      className="plain"
                      onClick={() => {
                        if (confirm('ลบไฟล์กำพร้าที่มีอายุเกิน 24 ชั่วโมงออกจาก R2 สูงสุด 500 รายการ?'))
                          submit(() => api('admin/cleanup', {}))
                      }}
                    >
                      <Trash />
                      ล้างไฟล์ที่ไม่ได้ใช้
                    </button>
                  </>
                )}
              </>
            )}
            {tab === 1 &&
              data.users
                .filter((u) => u.name.includes(q.toLowerCase().trim()))
                .map((u) => (
                  <div className="line" key={u.id}>
                    <b>{u.name}</b>
                    <small>{date(u.joined)}</small>
                    {u.admin ? (
                      'ผู้ดูแล'
                    ) : (
                      <button
                        onClick={() =>
                          submit(() => api('admin/users/' + u.id, { blocked: !u.blocked }, 'PUT'))
                        }
                      >
                        {u.blocked ? 'ปลดระงับ' : 'ระงับบัญชี'}
                      </button>
                    )}
                  </div>
                ))}
            {tab > 1 &&
              (data[tab === 2 ? 'comments' : 'reports'].length ? (
                data[tab === 2 ? 'comments' : 'reports']
                  .filter((item) =>
                    (item.name + ' ' + item.body).toLowerCase().includes(q.toLowerCase().trim()),
                  )
                  .map((item) => (
                    <div key={item.id} className="line">
                      <div>
                        <b>{item.name}</b> · {data.books.find((b) => b.id === item.book)?.title}
                        <p>{item.body}</p>
                      </div>
                      <button onClick={() => remove(tab === 2 ? 'comments' : 'reports', item.id)}>
                        {tab === 2 ? 'ลบ' : 'ปิดรายงาน'}
                      </button>
                    </div>
                  ))
              ) : (
                <p>ยังไม่มีรายการ</p>
              ))}
          </>
        )}
      </fieldset>
    </main>
  )
}
