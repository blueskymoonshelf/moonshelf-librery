import React, { useState, useEffect, useRef } from 'react'
import {
  CaretLeft,
  CaretRight,
  ArrowLeft,
  SlidersHorizontal,
  CornersOut,
  CornersIn,
  X,
  Sun,
  Moon,
} from '@phosphor-icons/react'
import { api, local, save, media, link, go, audienceId } from './client'

export default function Reader({ b, chapter, info, initial, record, notify }) {
  const [pages, setPages] = useState([]),
    [page, setPage] = useState(initial),
    [error, fail] = useState('')
  const [settings, configure] = useState(() =>
    local('reader', { mode: 'scroll', width: 820, light: 100, reverse: false }),
  )
  const [full, fullScreen] = useState(false)
  const touch = useRef(null)
  useEffect(() => {
    const sync = () => fullScreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])
  const [hidden, hide] = useState(false),
    [open, show] = useState(false)
  const { mode, width, light, reverse } = settings
  const scroll = mode === 'scroll',
    steps = mode === 'double' ? 2 : 1
  const idx = info.chapters.findIndex((ch) => ch.id === chapter)
  const refs = useRef([]),
    restored = useRef(false),
    dimensions = useRef({})
  const start = Math.min(
    Math.max(0, Number.isInteger(initial) ? initial : 0),
    Math.max(pages.length - 1, 0),
  )
  const set = (patch) => {
    const next = { ...settings, ...patch }
    configure(next)
    save('reader', next)
  }
  useEffect(() => {
    let live = true
    api('read/' + chapter)
      .then((data) => {
        if (!live) return
        if (data.book !== b.id || idx < 0) return fail('ไม่พบตอนนี้')
        dimensions.current = data.dimensions || {}
        setPages(data.pages)
        api('view/' + chapter, { visitor: audienceId() }).catch(() => {})
      })
      .catch((e) => fail(e.message))
    return () => {
      live = false
    }
  }, [chapter])
  useEffect(() => {
    if (!pages.length) return
    const target = restored.current ? page : start
    restored.current = true
    setPage(target)
    if (!scroll) {
      window.scrollTo(0, 0)
      return
    }
    const jump = () => refs.current[target]?.scrollIntoView({ block: 'start' })
    jump()
    let raf
    const onScroll = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const line = window.innerHeight * 0.4
        let n = refs.current.findIndex((el) => el?.getBoundingClientRect().bottom > line)
        if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 3)
          n = pages.length - 1
        if (n >= 0) setPage(n)
      })
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(raf)
    }
  }, [pages, mode, width])
  useEffect(() => {
    if (!pages.length || !pages[page]) return
    const timer = setTimeout(() => record(chapter, page), 180)
    return () => clearTimeout(timer)
  }, [page, pages])
  function jump(n) {
    if (n < 0 && page > 0) n = 0
    if (n < 0 || n >= pages.length) {
      const other = info.chapters[idx + (n < 0 ? -1 : 1)]
      if (other) go('read', b.id, other.id, n < 0 ? other.count - 1 : 0)
      else notify(n < 0 ? 'ตอนแรกของเรื่อง' : 'อ่านถึงตอนล่าสุดแล้ว')
      return
    }
    if (scroll) refs.current[n]?.scrollIntoView()
    else {
      setPage(n)
      window.scrollTo(0, 0)
    }
  }
  useEffect(() => {
    function handle(e) {
      if (['INPUT', 'SELECT'].includes(e.target.tagName)) return
      if (e.key === 'Escape') {
        show(false)
        hide(false)
      }
      if (['ArrowLeft', 'ArrowRight'].includes(e.key))
        jump(page + steps * ((e.key === 'ArrowRight') !== (!scroll && reverse) ? 1 : -1))
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  })
  return (
    <main className={'reader ' + (hidden ? 'hidden' : '')}>
      <div className="readerTop row">
        <a href={link('book', b.id)} className="icon" aria-label="กลับ">
          <ArrowLeft />
        </a>
        <b>{b.title}</b>
        <select
          aria-label="เลือกตอน"
          value={chapter}
          onChange={(e) => go('read', b.id, e.target.value, 0)}
        >
          {info.chapters.map((ch) => (
            <option value={ch.id} key={ch.id}>
              ตอนที่ {ch.number} {ch.title}
            </option>
          ))}
        </select>
        {document.fullscreenEnabled && (
          <button
            className="icon"
            aria-label={full ? 'ออกจากเต็มจอ' : 'เต็มจอ'}
            onClick={async () => {
              try {
                if (full) await document.exitFullscreen()
                else await document.documentElement.requestFullscreen()
              } catch {
                notify('อุปกรณ์นี้ไม่รองรับโหมดเต็มจอ')
              }
            }}
          >
            {full ? <CornersIn /> : <CornersOut />}
          </button>
        )}
        <button className="icon" aria-label="ตั้งค่าการอ่าน" onClick={() => show(!open)}>
          <SlidersHorizontal weight="duotone" />
        </button>
      </div>
      {open && (
        <div className="settings">
          <div className="row spread">
            <h2>ตั้งค่าการอ่าน</h2>
            <button aria-label="ปิดการตั้งค่า" className="icon" onClick={() => show(false)}>
              <X />
            </button>
          </div>
          <label>
            รูปแบบการอ่าน
            <select value={mode} onChange={(e) => set({ mode: e.target.value })}>
              <option value="scroll">เลื่อนแนวตั้ง</option>
              <option value="single">ทีละหน้า</option>
              <option value="double">หน้าคู่</option>
            </select>
          </label>
          <label>
            ความกว้าง {width} px
            <input
              type="range"
              min="360"
              max="1560"
              value={width}
              onChange={(e) => set({ width: +e.target.value })}
            />
          </label>
          <label>
            ความสว่าง {light}%
            <input
              type="range"
              min="30"
              max="100"
              value={light}
              onChange={(e) => set({ light: +e.target.value })}
            />
          </label>
          {!scroll && (
            <label className="row">
              <input type="checkbox" checked={reverse} onChange={() => set({ reverse: !reverse })} />
              อ่านจากขวาไปซ้าย
            </label>
          )}
          <div className="row lightPresets">
            <button onClick={() => set({ light: 65 })}>
              <Moon weight="duotone" />
              กลางคืน
            </button>
            <button onClick={() => set({ light: 100 })}>
              <Sun weight="duotone" />
              ปกติ
            </button>
          </div>
          <small>แตะกลางภาพเพื่อซ่อนหรือแสดงเมนู</small>
          <button className="primary" onClick={() => show(false)}>
            เสร็จสิ้น
          </button>
        </div>
      )}
      {error ? (
        <div className="empty">
          {error}
          <a href={link('book', b.id)}>กลับไปหน้าเรื่อง</a>
        </div>
      ) : !pages.length ? (
        <div className="empty">กำลังโหลด…</div>
      ) : (
        <>
          <div
            className={'paper ' + mode}
            onTouchStart={(e) => {
              touch.current = e.touches.length === 1 ? e.touches[0] : null
            }}
            onTouchEnd={(e) => {
              if (scroll || open || !touch.current || window.visualViewport?.scale > 1) return
              const x = e.changedTouches[0].clientX - touch.current.clientX,
                y = e.changedTouches[0].clientY - touch.current.clientY
              if (Math.abs(x) > 60 && Math.abs(x) > 2 * Math.abs(y))
                jump(page + steps * (x < 0 !== reverse ? 1 : -1))
              touch.current = null
            }}
            style={{
              maxWidth: width,
              filter: 'brightness(' + light + '%)',
              flexDirection: reverse ? 'row-reverse' : 'row',
            }}
            onClick={(e) => {
              if (open) {
                show(false)
                return
              }
              const x = e.clientX / window.innerWidth
              if (!scroll && (x < 0.3 || x > 0.7)) jump(page + steps * (x > 0.7 !== reverse ? 1 : -1))
              else hide(!hidden)
            }}
          >
            {pages.map((id, i) =>
              scroll || (i >= page && i < page + steps) ? (
                <img
                  key={id}
                  ref={(el) => (refs.current[i] = el)}
                  src={media(id)}
                  style={
                    scroll && dimensions.current[id]
                      ? { aspectRatio: dimensions.current[id] }
                      : undefined
                  }
                  alt={'หน้า ' + (i + 1)}
                  loading={Math.abs(page - i) < 3 ? 'eager' : 'lazy'}
                  onError={() => notify('โหลดหน้าที่ ' + (i + 1) + ' ไม่สำเร็จ')}
                />
              ) : null,
            )}
          </div>
          <div className="end row">
            {idx > 0 && <a href={link('read', b.id, info.chapters[idx - 1].id, 0)}>ตอนก่อนหน้า</a>}
            <a
              className="primary"
              href={
                info.chapters[idx + 1]
                  ? link('read', b.id, info.chapters[idx + 1].id, 0)
                  : link('book', b.id)
              }
            >
              {info.chapters[idx + 1] ? 'ตอนถัดไป' : 'กลับไปหน้าเรื่อง'}
              <CaretRight />
            </a>
          </div>
          <div
            className="readerBottom row"
            style={{ flexDirection: reverse && !scroll ? 'row-reverse' : 'row' }}
          >
            <button className="icon" aria-label="หน้าก่อน" onClick={() => jump(page - steps)}>
              {reverse && !scroll ? <CaretRight /> : <CaretLeft />}
            </button>
            <input
              aria-label="เลือกหน้า"
              type="range"
              min="0"
              max={pages.length - 1}
              value={page}
              onChange={(e) => jump(+e.target.value)}
            />
            <span>
              {page + 1}
              {steps === 2 && page + 1 < pages.length ? '–' + (page + 2) : ''} / {pages.length}
            </span>
            <button className="icon" aria-label="หน้าถัดไป" onClick={() => jump(page + steps)}>
              {reverse && !scroll ? <CaretLeft /> : <CaretRight />}
            </button>
          </div>
        </>
      )}
    </main>
  )
}
