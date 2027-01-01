import React, { useState as state, useEffect as effect, useRef, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import {
  BookOpenText,
  Books,
  BookmarkSimple,
  MagnifyingGlass,
  ClockCounterClockwise,
  Compass,
  CaretDown,
  CaretLeft,
  CaretRight,
  House,
  Star,
  UserCircle,
  SlidersHorizontal,
  ChartBar,
  EnvelopeSimple,
  SignOut,
  Clock,
  ArrowRight,
  BellSimple,
  FireSimple,
  Flag,
  Trash,
  X,
  CircleNotch,
  PaperPlaneTilt,
  MoonStars,
  CrownSimple,
  ArrowsClockwise,
  LockKey,
  SquaresFour,
  ArrowsDownUp,
  Eye,
} from '@phosphor-icons/react'
import { api, media, date, local, save, link, go, audienceId } from './client'
import { genres, credential } from './shared'

import Recovery from './Recovery'
import './typography.css'
import './style.css'

const Support = lazy(() => import('./Support'))
const Admin = lazy(() => import('./Admin'))
const Reader = lazy(() => import('./Reader'))
const links = [
  ['', 'หน้าแรก', House],
  ['explore', 'สำรวจ', Compass],
  ['ranks', 'อันดับยอดนิยม', CrownSimple],
  ['shelf', 'ชั้นหนังสือ', Books],
  ['history', 'ประวัติการอ่าน', ClockCounterClockwise],
]
const Brand = () => (
  <a className="brand" href="#/">
    <img src="/mark.svg?v=2" alt="" />
    <span>
      Moon<span>Shelf</span>
    </span>
  </a>
)
const Spin = () => (
  <div className="empty" role="status">
    <CircleNotch className="spin" />
    กำลังโหลด…
  </div>
)
function Empty({ icon: Icon = BookOpenText, title, children }) {
  return (
    <div className="empty">
      <div className="emptyIcon">
        <Icon weight="duotone" />
      </div>
      <h3>{title}</h3>
      {children}
    </div>
  )
}
function Modal({ close, children }) {
  const ref = useRef(null)
  effect(() => {
    const el = ref.current
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="panel">
        <button type="button" className="close icon" aria-label="ปิด" onClick={close}>
          <X />
        </button>
        {children}
      </div>
    </dialog>
  )
}
function Login({ mode, set, done }) {
  const [error, err] = state(''),
    [busy, wait] = state(false)
  const setup = mode === 'setup',
    signup = mode === 'signup'
  async function submit(e) {
    e.preventDefault()
    const { name, password, code } = Object.fromEntries(new FormData(e.currentTarget))
    wait(true)
    err('')
    try {
      await api('auth/' + mode, setup ? { code } : { name, proof: await credential(name, password) })
      await done()
    } catch (e) {
      err(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <Modal close={() => set('')}>
      <img src="/mark.svg?v=2" width="44" alt="" />
      <h2>{setup ? 'เปิดใช้สิทธิ์ผู้ดูแล' : signup ? 'สมัครสมาชิก' : 'เข้าสู่ระบบ'}</h2>
      <p>{setup ? 'ใช้รหัสครั้งเดียวจากตาราง setup ใน Cloudflare D1' : 'เก็บชั้นหนังสือและจุดที่อ่านค้างไว้ข้ามอุปกรณ์'}</p>
      <form onSubmit={submit}>
        {setup ? (
          <label>
            รหัสผู้ดูแล
            <input required name="code" type="password" autoComplete="off" />
          </label>
        ) : (
          <>
            <label>
              ชื่อผู้ใช้
              <input
                required
                autoComplete="username"
                name="name"
                pattern="[a-zA-Z0-9_]{3,32}"
                placeholder="a–z, 0–9 หรือ _ จำนวน 3–32 ตัว"
              />
            </label>
            <label>
              รหัสผ่าน
              <input
                required
                name="password"
                type="password"
                minLength="10"
                maxLength="128"
                placeholder="อย่างน้อย 10 ตัวอักษร"
                autoComplete={signup ? 'new-password' : 'current-password'}
              />
            </label>
          </>
        )}
        {error && <span role="alert">{error}</span>}
        <button disabled={busy} className="primary">
          {busy ? 'กำลังดำเนินการ…' : setup ? 'ยืนยัน' : signup ? 'สร้างบัญชี' : 'เข้าสู่ระบบ'}
        </button>
      </form>
      {!setup &&
        (signup ? (
          <button className="plain center" onClick={() => set('login')}>
            มีบัญชีแล้ว เข้าสู่ระบบ
          </button>
        ) : (
          <div className="loginOptions">
            <button className="plain" onClick={() => set('reset')}>
              ลืมรหัสผ่าน?
            </button>
            <button className="plain" onClick={() => set('signup')}>
              ยังไม่มีบัญชี? สมัครสมาชิก
            </button>
          </div>
        ))}
    </Modal>
  )
}
function Header({ path, user, auth, logout, updates, books }) {
  const [menu, open] = state(false)
  effect(() => {
    open(false)
  }, [path, user?.id])
  effect(() => {
    function close(e) {
      if (e.key === 'Escape') open(false)
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [])
  return (
    <header>
      <div className="wrap bar">
        <Brand />
        <nav>
          {links.map(([p, label, Icon]) => (
            <a key={p} href={link(p)} aria-current={p === path ? 'page' : undefined}>
              <Icon weight={p === path ? 'fill' : 'regular'} />
              {label}
            </a>
          ))}
        </nav>
        <div className="tools">
          <QuickSearch books={books || []} />
          <a href="#/updates" aria-label="การแจ้งเตือน" className={'icon ' + (updates ? 'unread' : '')}>
            <BellSimple weight="duotone" />
          </a>
          <span className="divider" />
          {!user ? (
            <button className="login" onClick={() => auth('login')}>
              <UserCircle weight="duotone" /> เข้าสู่ระบบ
            </button>
          ) : (
            <button className="login" aria-expanded={menu} onClick={() => open(!menu)}>
              <UserCircle weight="duotone" />
              <span>{user.name}</span>
              <CaretDown />
            </button>
          )}
          {menu && (
            <>
              <div className="scrim" onClick={() => open(false)} />
              <div className="popover">
                <a href="#/support" onClick={() => open(false)}>
                  <PaperPlaneTilt weight="duotone" />
                  ติดต่อทีมงาน
                </a>
                {user.admin ? (
                  <>
                    <a href="#/admin" onClick={() => open(false)}>
                      <SlidersHorizontal weight="duotone" />
                      จัดการเว็บ
                    </a>
                    <a href="#/admin/mail" onClick={() => open(false)}>
                      <EnvelopeSimple weight="duotone" />
                      กล่องจดหมาย
                    </a>
                    <a href="#/admin/stats" onClick={() => open(false)}>
                      <ChartBar weight="duotone" />
                      สถิติผู้เข้าชม
                    </a>
                  </>
                ) : (
                  <button
                    onClick={() => {
                      open(false)
                      auth('setup')
                    }}
                  >
                    <LockKey />
                    เปิดใช้สิทธิ์ผู้ดูแล
                  </button>
                )}
                <button
                  onClick={() => {
                    open(false)
                    auth('link')
                  }}
                >
                  <EnvelopeSimple weight="duotone" />
                  อีเมลกู้คืน
                </button>
                <button onClick={logout}>
                  <SignOut />
                  ออกจากระบบ
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  )
}
function Card({ b, saved, toggle, progress, rank }) {
  return (
    <article className={rank ? 'card ranked' : 'card'}>
      <a href={link('book', b.id)}>
        <div className="cover">
          <img src={media(b.cover)} alt="" loading="lazy" />
          {!!b.complete && <small>จบแล้ว</small>}
        </div>
        {!!rank && <span className="rankNo">{rank}</span>}
        <h3>{b.title}</h3>
        <div className="muted row spread">
          <span>ตอนที่ {b.latest}</span>
          <small>{date(b.updated)}</small>
        </div>
      </a>
      <button
        className={'bookmark icon ' + (saved ? 'highlight' : '')}
        aria-label={saved ? 'นำออกจากชั้น' : 'เก็บเข้าชั้น'}
        onClick={() => toggle(b.id)}
      >
        {saved ? <BookmarkSimple weight="fill" /> : <BookmarkSimple />}
      </button>
      {progress && (
        <a className="continue" href={link('read', b.id, progress.chapter, progress.page)}>
          อ่านต่อ หน้า {progress.page + 1}
          <ArrowRight />
        </a>
      )}
    </article>
  )
}
function QuickSearch({ books }) {
  const [active, setActive] = state(false),
    [term, change] = state(''),
    [recent, setRecent] = state(() => local('searches', []))
  const input = useRef()
  effect(() => {
    function key(e) {
      if (
        e.key === '/' &&
        !e.metaKey &&
        !e.ctrlKey &&
        !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) &&
        !document.querySelector('dialog[open]')
      ) {
        e.preventDefault()
        setActive(true)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  effect(() => {
    if (active) input.current?.focus()
  }, [active])
  function close() {
    change('')
    setActive(false)
  }
  function submit(value) {
    const q = value.trim()
    if (q) {
      const entries = [q, ...recent.filter((x) => x !== q)].slice(0, 6)
      setRecent(entries)
      save('searches', entries)
    }
    close()
    go('explore', encodeURIComponent(q))
  }
  const found = books.filter((b) => matches(b, term)).slice(0, 5)
  return (
    <>
      <button className="findButton" aria-label="ค้นหามังงะ" onClick={() => setActive(true)}>
        <MagnifyingGlass />
        <span>ค้นหามังงะ...</span>
        <kbd>/</kbd>
      </button>
      {active && (
        <Modal close={close}>
          <h2>ค้นหามังงะ</h2>
          <form
            className="search"
            onSubmit={(e) => {
              e.preventDefault()
              submit(term)
            }}
          >
            <MagnifyingGlass />
            <input
              aria-label="ชื่อมังงะหรือผู้เขียน"
              ref={input}
              type="search"
              maxLength={100}
              value={term}
              placeholder="ชื่อมังงะ นักเขียน หรือหมวดหมู่"
              onChange={(e) => change(e.target.value)}
            />
            <button className="primary">ค้นหา</button>
          </form>
          {!term && !!recent.length && (
            <>
              <div className="sectionHeading">
                <b>ค้นหาล่าสุด</b>
                <button
                  className="plain"
                  onClick={() => {
                    setRecent([])
                    save('searches', [])
                  }}
                >
                  ล้าง
                </button>
              </div>
              <div className="chips">
                {recent.map((r) => (
                  <button key={r} onClick={() => submit(r)}>
                    {r}
                  </button>
                ))}
              </div>
            </>
          )}
          {term && found.length === 0 && <p>ไม่พบเรื่องที่ตรงกับคำค้น</p>}
          {found.map((b) => (
            <a href={link('book', b.id)} onClick={close} className="line" key={b.id}>
              <img src={media(b.cover)} width="40" alt="" />
              <span>{b.title}</span>
              <CaretRight />
            </a>
          ))}
          {!term && !books.length && (
            <a className="plain" href="#/explore" onClick={close}>
              เรียกดูทุกหมวดหมู่
              <ArrowRight />
            </a>
          )}
        </Modal>
      )}
    </>
  )
}
function matches(b, q) {
  return [b.title, b.author, b.genres].join(' ').toLowerCase().includes(q.trim().toLowerCase())
}
function Spotlight({ books, shelf, toggle, history }) {
  const featured = books.filter((b) => b.featured)
  const slides = (featured.length ? featured : books).slice(0, 5)
  const [index, choose] = state(0),
    swipe = useRef()
  const active = index < slides.length ? index : 0,
    b = slides[active]
  const progress = b && history.find((h) => h.book === b.id)
  const change = (step) => choose((active + step + slides.length) % slides.length)
  const saved = b && shelf.includes(b.id)
  const picture = b ? media(b.banner || b.cover) : '/art/night.webp'
  return (
    <section
      className={'spot ' + (b ? 'featured ' : 'welcome ') + (b && !b.banner ? 'use-cover' : '')}
      aria-label="แนะนำคืนนี้"
      onTouchStart={(e) => {
        swipe.current = e.touches[0].clientX
      }}
      onTouchEnd={(e) => {
        const d = e.changedTouches[0].clientX - swipe.current
        if (Math.abs(d) > 65 && slides.length > 1) change(d < 0 ? 1 : -1)
      }}
    >
      <img className="artwork" src={picture} key={picture} alt="" fetchPriority="high" />
      <div className="storyText" aria-live="polite">
        <div className="eyebrow">
          {b ? <CrownSimple weight="duotone" /> : <MoonStars weight="duotone" />}
          {b ? (featured.length ? 'เรื่องเด่นคืนนี้' : 'มาใหม่บนชั้น') : 'ยินดีต้อนรับสู่ MoonShelf'}
        </div>
        <h1>
          {b ? (
            <a href={link('book', b.id)}>{b.title}</a>
          ) : (
            <>
              อ่านมังงะ<span>ใต้แสงจันทร์</span>
            </>
          )}
        </h1>
        {b && (
          <div className="meta row">
            {!!b.rating && (
              <span>
                <Star weight="fill" />
                {b.rating}
              </span>
            )}
            {b.genres.split(',').slice(0, 3).join('  ·  ')} <small>{b.total} ตอน</small>
          </div>
        )}
        {(!b || b.summary) && <p>{b ? b.summary : 'พักจากวันที่วุ่นวาย แล้วเปิดหน้าถัดไปของเรื่องโปรด'}</p>}
        <div className="row">
          {b ? (
            <>
              <a
                className="primary"
                href={
                  progress
                    ? link('read', b.id, progress.chapter, progress.page)
                    : link('read', b.id, b.firstChapter, 0)
                }
              >
                <BookOpenText weight="duotone" />
                {progress ? 'อ่านต่อ' : 'เริ่มอ่าน'}
              </a>
              <button
                aria-label={saved ? 'นำออกจากชั้น' : 'เก็บเข้าชั้น'}
                aria-pressed={saved}
                className="glass"
                onClick={() => toggle(b.id)}
              >
                {saved ? <BookmarkSimple weight="fill" /> : <BookmarkSimple />}
                <span>{saved ? 'เก็บแล้ว' : 'เก็บเข้าชั้น'}</span>
              </button>
            </>
          ) : (
            <>
              <a className="primary" href={link('explore')}>
                <Compass weight="duotone" />
                สำรวจมังงะ
              </a>
              <a className="glass" href={link('shelf')}>
                <BookmarkSimple />
                ชั้นหนังสือ
              </a>
            </>
          )}
        </div>
      </div>
      {slides.length > 1 && (
        <>
          <div className="dots">
            {slides.map((item, i) => (
              <button
                key={item.id}
                aria-label={'เลือก ' + item.title}
                aria-current={i === active}
                onClick={() => choose(i)}
              />
            ))}
          </div>
          <div className="switch row">
            <button aria-label="เรื่องก่อนหน้า" onClick={() => change(-1)}>
              <CaretLeft />
            </button>
            <button aria-label="เรื่องถัดไป" onClick={() => change(1)}>
              <CaretRight />
            </button>
          </div>
        </>
      )}
    </section>
  )
}
const genreTiles = [
  ['แอ็กชัน', 0],
  ['โรแมนซ์', 1],
  ['แฟนตาซี', 3],
  ['ผจญภัย', 2],
  ['ชีวิตประจำวัน', 4],
  ['ลึกลับ', 5],
]
function Heading({ icon: Icon, title, href, text = 'ดูทั้งหมด' }) {
  return (
    <div className="sectionHeading">
      <h2>
        <Icon weight="duotone" />
        {title}
      </h2>
      {href && (
        <a href={href} className="more">
          {text}
          <CaretRight />
        </a>
      )}
    </div>
  )
}
function GenreTiles() {
  return (
    <section className="genres">
      <Heading icon={SquaresFour} title="เลือกตามหมวดหมู่" href="#/explore" text="ทุกหมวดหมู่" />
      <div className="tileGrid">
        {genreTiles.map(([g, i]) => (
          <a key={g} href={link('explore', '', genres.indexOf(g))} className="genreTile">
            <div
              aria-hidden="true"
              style={{ backgroundPosition: (i % 3) * 50 + '% ' + (i >= 3 ? 100 : 0) + '%' }}
            />
            <strong>
              {g}
              <CaretRight />
            </strong>
          </a>
        ))}
      </div>
    </section>
  )
}
const titles = {
  explore: 'สำรวจมังงะ',
  ranks: 'อันดับยอดนิยม',
  shelf: 'ชั้นหนังสือ',
  history: 'ประวัติการอ่าน',
  updates: 'การแจ้งเตือน',
}
function Catalog({ page, books, shelf, history, toggle, user, auth, initial, filter }) {
  const home = !titles[page],
    explore = page === 'explore',
    ranks = page === 'ranks'
  const [genre, pick] = state(genres[filter] || 'ทั้งหมด'),
    [query, search] = state(initial),
    [sort, order] = state(ranks ? 'popular' : 'latest')
  const [limit, more] = state(24),
    [status, select] = state('all')
  const byId = new Map(books.map((b) => [b.id, b])),
    progress = new Map(history.map((h) => [h.book, h]))
  const recent = history.map((h) => byId.get(h.book)).filter(Boolean)
  const collection = shelf.map((id) => byId.get(id)).filter(Boolean)
  const sorted = books.slice().sort((a, b) => b.views - a.views || b.updated - a.updated)
  const pool =
    page === 'shelf'
      ? collection
      : page === 'history'
        ? recent
        : page === 'updates'
          ? collection.sort((a, b) => b.updated - a.updated)
          : sort === 'popular'
            ? sorted
            : books
  const visible = pool.filter(
    (b) =>
      matches(b, query) &&
      (genre === 'ทั้งหมด' || b.genres.split(',').includes(genre)) &&
      (status === 'all' || !!b.complete === (status === 'done')),
  )
  const filtered = !!query || genre !== 'ทั้งหมด' || status !== 'all'
  const clear = () => {
    pick('ทั้งหมด')
    search('')
    select('all')
    more(24)
  }
  const reset = () => {
    clear()
    if (explore) go('explore')
  }
  const grid = (arr, ranked = false, rail = false) => (
    <div className={'grid' + (rail ? ' rail' : '')}>
      {arr.map((b, i) => (
        <Card
          key={b.id}
          b={b}
          toggle={toggle}
          saved={shelf.includes(b.id)}
          progress={progress.get(b.id)}
          rank={ranked ? i + 1 : 0}
        />
      ))}
    </div>
  )
  const empty = {
    shelf: ['ยังไม่มีเรื่องบนชั้น', 'แตะที่คั่นหนังสือบนปกเพื่อเก็บเรื่องที่ชอบ', BookmarkSimple],
    history: ['ยังไม่มีประวัติการอ่าน', 'เมื่อเริ่มอ่าน เราจะจำหน้าล่าสุดไว้ให้คุณ', ClockCounterClockwise],
    updates: ['ยังไม่มีการแจ้งเตือน', 'ตอนใหม่ของเรื่องบนชั้นหนังสือจะปรากฏที่นี่', BellSimple],
    ranks: ['ยังไม่มีอันดับ', 'อันดับจะเรียงตามยอดเปิดอ่านของแต่ละเรื่อง', CrownSimple],
  }[page]
  const noBooks = (
    <Empty title="ยังไม่มีมังงะในคลัง">
      <p>เรื่องแรกจะปรากฏที่นี่เมื่อมีการเผยแพร่</p>
      {!!user?.admin && (
        <a href="#/admin" className="more">
          จัดการมังงะ
          <ArrowRight />
        </a>
      )}
    </Empty>
  )
  if (home)
    return (
      <main className="wrap front">
        <Spotlight {...{ books, shelf, toggle, history }} />
        {!!recent.length && (
          <section>
            <Heading title="อ่านต่อ" icon={ClockCounterClockwise} href="#/history" />
            {grid(recent.slice(0, 6), false, true)}
          </section>
        )}
        {!!books.length && (
          <section>
            <Heading title="กำลังมาแรง" icon={FireSimple} href="#/ranks" />
            {grid(sorted.slice(0, 6), true, true)}
          </section>
        )}
        <GenreTiles />
        <section>
          <Heading title="อัปเดตล่าสุด" icon={Clock} href="#/explore" />
          {books.length ? grid(books.slice(0, 12)) : noBooks}
        </section>
      </main>
    )
  return (
    <main className="wrap catalog library">
      <div className="sectionHeading">
        <h1>{titles[page]}</h1>
        {page === 'history' && history.length > 0 ? (
          <button className="plain" onClick={() => toggle(null)}>
            <Trash />
            ล้างประวัติ
          </button>
        ) : (
          <small>{visible.length} เรื่อง</small>
        )}
      </div>
      {(explore || ranks || pool.length > 0) && (
        <div className="filters">
          <div className="filterRow">
            <div className="search">
              <MagnifyingGlass />
              <input
                type="search"
                aria-label="ค้นหาในรายการ"
                placeholder="ชื่อมังงะ นักเขียน หรือหมวดหมู่"
                value={query}
                onChange={(e) => {
                  search(e.target.value)
                  more(24)
                }}
              />
            </div>
            <select value={status} onChange={(e) => select(e.target.value)} aria-label="สถานะ">
              <option value="all">ทุกสถานะ</option>
              <option value="ongoing">ยังไม่จบ</option>
              <option value="done">จบแล้ว</option>
            </select>
            {explore && (
              <select aria-label="เรียงตาม" value={sort} onChange={(e) => order(e.target.value)}>
                <option value="latest">อัปเดตล่าสุด</option>
                <option value="popular">ยอดนิยม</option>
              </select>
            )}
            {filtered && (
              <button className="plain" onClick={reset}>
                <X />
                ล้างตัวกรอง
              </button>
            )}
          </div>
          {(explore || ranks) && (
            <div className="chips">
              {['ทั้งหมด', ...genres].map((g) => (
                <button
                  key={g}
                  aria-pressed={genre === g}
                  className={genre === g ? 'active' : ''}
                  onClick={() => {
                    pick(g)
                    more(24)
                  }}
                >
                  {g}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {visible.length ? (
        <>
          {grid(visible.slice(0, limit), ranks)}
          {visible.length > limit && (
            <button className="center plain" onClick={() => more(limit + 24)}>
              โหลดเพิ่ม <CaretDown />
            </button>
          )}
        </>
      ) : filtered ? (
        <Empty icon={MagnifyingGlass} title="ไม่พบมังงะที่ตรงกัน">
          <button className="plain" onClick={reset}>
            ล้างตัวกรอง
          </button>
        </Empty>
      ) : empty ? (
        <Empty icon={empty[2]} title={empty[0]}>
          <p>{empty[1]}</p>
          <a href="#/explore" className="more">
            สำรวจมังงะ
            <ArrowRight />
          </a>
        </Empty>
      ) : (
        noBooks
      )}
      {!user && ['history', 'shelf', 'updates'].includes(page) && (
        <button className="plain center" onClick={() => auth('login')}>
          เข้าสู่ระบบเพื่อซิงค์ข้ามอุปกรณ์
        </button>
      )}
    </main>
  )
}
function Details({ b, info, progress, user, toggle, saved, auth, reload, refresh, notify }) {
  const [reverse, flip] = state(false),
    [text, write] = state(''),
    [report, flag] = state(false)
  const [findChapter, filterChapter] = state('')
  const matching = info.chapters.filter((ch) =>
    (ch.number + ' ' + ch.title).toLowerCase().includes(findChapter.trim().toLowerCase()),
  )
  const current = info.chapters.find((ch) => ch.id === progress?.chapter)
  async function post(action, data) {
    if (!user) return auth('login')
    try {
      await api('library/' + action, { book: b.id, ...data })
      if (action === 'report') {
        flag(false)
        notify('ส่งรายงานแล้ว')
      }
      if (action === 'comment') write('')
      await reload()
      if (action === 'rate') await refresh()
    } catch (e) {
      notify(e.message)
    }
  }
  return (
    <main className="wrap details">
      <a href="#/explore" className="more">
        <CaretLeft />
        สำรวจมังงะ
      </a>
      <section className="bookInfo" style={{ '--art': 'url(' + media(b.banner || b.cover) + ')' }}>
        <img src={media(b.cover)} alt={b.title} />
        <div>
          <h1>{b.title}</h1>
          <p>
            {b.author || 'ไม่ระบุผู้เขียน'} · {b.complete ? 'จบแล้ว' : 'กำลังเผยแพร่'} · {b.total} ตอน
          </p>
          <div className="row">
            <Star className="highlight" weight="fill" />
            {b.rating || 'ยังไม่มีคะแนน'} <Eye />
            {b.views.toLocaleString()} ครั้ง
          </div>
          <div className="chips">
            {b.genres.split(',').map((g) => (
              <a key={g} href={link('explore', '', genres.indexOf(g))}>
                {g}
              </a>
            ))}
          </div>
          <p className="summary">{b.summary}</p>
          <div className="row actions">
            <a
              className="primary"
              href={link('read', b.id, current?.id || info.chapters[0].id, current ? progress.page : 0)}
            >
              <BookOpenText weight="duotone" />
              {current ? 'อ่านต่อ ตอนที่ ' + current.number : 'เริ่มอ่าน'}
            </a>
            <button onClick={() => toggle(b.id)}>
              {saved ? <BookmarkSimple weight="fill" /> : <BookmarkSimple />}
              {saved ? 'อยู่ในชั้นแล้ว' : 'เก็บเข้าชั้น'}
            </button>
          </div>
        </div>
      </section>
      <div className="sectionHeading">
        <h2>รายการตอน · {info.chapters.length}</h2>
        <button className="plain" onClick={() => flip(!reverse)}>
          <ArrowsDownUp />
          {reverse ? 'ใหม่ไปเก่า' : 'เก่าไปใหม่'}
        </button>
      </div>
      {info.chapters.length > 6 && (
        <input
          className="findChapter"
          aria-label="ค้นหาตอน"
          placeholder="ค้นหาเลขตอนหรือชื่อตอน"
          type="search"
          value={findChapter}
          onChange={(e) => filterChapter(e.target.value)}
        />
      )}
      {!matching.length && <p>ไม่พบตอนที่ค้นหา</p>}
      {(reverse ? [...matching].reverse() : matching).map((ch) => (
        <a
          key={ch.id}
          href={link('read', b.id, ch.id, current === ch ? progress.page : 0)}
          className="line"
        >
          <span className={current === ch ? 'highlight' : ''}>
            ตอนที่ {ch.number} {ch.title}
          </span>
          <small>
            {ch.count} หน้า · {date(ch.released)}
          </small>
          <CaretRight />
        </a>
      ))}
      <div className="sectionHeading">
        <div className="row starscore">
          ให้คะแนน
          {[1, 2, 3, 4, 5].map((v) => (
            <button
              key={v}
              className="icon highlight"
              aria-label={v + ' ดาว'}
              onClick={() => post('rate', { score: v })}
            >
              <Star weight={info.score >= v ? 'fill' : 'regular'} />
            </button>
          ))}
        </div>
        <button className="plain" onClick={() => (user ? flag(true) : auth('login'))}>
          <Flag />
          แจ้งปัญหา
        </button>
      </div>
      {report && (
        <Modal close={() => flag(false)}>
          <h2>แจ้งปัญหา</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              post('report', { body: e.target.body.value })
            }}
          >
            <textarea name="body" required maxLength="1000" placeholder="รายละเอียดปัญหา" />
            <button className="primary">ส่งรายงาน</button>
          </form>
        </Modal>
      )}
      <h2>ความคิดเห็น</h2>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault()
          post('comment', { body: text })
        }}
      >
        <input
          value={text}
          onChange={(e) => write(e.target.value)}
          required
          maxLength="1000"
          placeholder="แสดงความคิดเห็น…"
        />
        <button className="primary" aria-label="ส่ง">
          <PaperPlaneTilt weight="duotone" />
        </button>
      </form>
      {info.comments.map((c) => (
        <div className="line" key={c.id}>
          <div>
            <b>{c.name}</b> <small>{date(c.stamp)}</small>
            <p>{c.body}</p>
          </div>
          {(user?.name === c.name || !!user?.admin) && (
            <button
              className="icon"
              aria-label="ลบความคิดเห็น"
              onClick={async () => {
                if (confirm('ลบความคิดเห็นนี้?'))
                  try {
                    await api('comments/' + c.id, undefined, 'DELETE')
                    await reload()
                  } catch (e) {
                    notify(e.message)
                  }
              }}
            >
              <Trash />
            </button>
          )}
        </div>
      ))}
    </main>
  )
}
function App() {
  const [hash, route] = state(location.hash),
    [page = '', id, chapter, offset] = hash.replace(/^#\/?/, '').split('/')
  const [books, list] = state(null),
    [profile, identify] = state({}),
    [guest, guestSet] = state(() => local('guest', { shelf: [], history: [] })),
    [mode, auth] = state(() => (page === 'recover' ? (id === 'owner' ? 'owner' : 'reset') : '')),
    [error, fail] = state(''),
    [info, detail] = state(null),
    [toast, message] = state('')
  const loggedVisit = useRef()
  effect(() => {
    if (page === 'admin' || page === 'recover') return
    const visit = () => {
      if (document.visibilityState !== 'visible') return
      const visitor = audienceId()
      if (loggedVisit.current === visitor) return
      loggedVisit.current = visitor
      api('visit', { visitor }).catch(() => {
        if (loggedVisit.current === visitor) loggedVisit.current = null
      })
    }
    visit()
    document.addEventListener('visibilitychange', visit)
    return () => document.removeEventListener('visibilitychange', visit)
  }, [hash])
  const timer = useRef(),
    user = profile.user
  const { shelf, history } = user ? profile : guest
  const b = books?.find((b) => b.id === id),
    progress = history.find((h) => h.book === id)
  const [seen, mark] = state(() => local('seen', 0))
  const updates = books?.some((b) => shelf.includes(b.id) && b.updated > seen)
  function notify(msg) {
    clearTimeout(timer.current)
    message(msg)
    timer.current = setTimeout(() => message(''), 3500)
  }
  async function refresh() {
    list(await api('books'))
  }
  async function init() {
    fail('')
    try {
      await Promise.all([refresh(), api('me').then(identify)])
    } catch (e) {
      fail(e.message)
    }
  }
  async function reload() {
    detail({ ...(await api('books/' + id)), id })
  }
  effect(() => {
    init()
    const change = () => {
      route(location.hash)
      window.scrollTo(0, 0)
      auth(location.hash === '#/recover/owner' ? 'owner' : location.hash === '#/recover' ? 'reset' : '')
      fail('')
    }
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  effect(() => {
    if (page === 'updates') {
      save('seen', Date.now())
      mark(Date.now())
    }
    if (['book', 'read'].includes(page) && id) {
      let live = true
      detail(null)
      api('books/' + id)
        .then((v) => {
          if (live) detail({ ...v, id })
        })
        .catch((e) => {
          if (live) fail(e.message)
        })
      return () => {
        live = false
      }
    }
    if (books) refresh().catch((e) => notify(e.message))
  }, [page, id])
  effect(() => {
    document.title = (b ? b.title + ' • ' : '') + 'MoonShelf • อ่านมังงะใต้แสงจันทร์'
  }, [b?.title])
  function update(patch) {
    if (user) identify((prev) => ({ ...prev, ...patch }))
    else
      guestSet((prev) => {
        const next = { ...prev, ...patch }
        save('guest', next)
        return next
      })
  }
  async function toggle(book) {
    try {
      if (!book) {
        if (!confirm('ล้างประวัติการอ่านทั้งหมด?')) return
        if (user) await api('library/clear', {})
        update({ history: [] })
        return
      }
      const add = !shelf.includes(book)
      if (user) await api('library/shelf', { book, add })
      update({ shelf: add ? [book, ...shelf] : shelf.filter((v) => v !== book) })
      notify((add ? 'เก็บเข้าชั้นแล้ว' : 'นำออกจากชั้นแล้ว') + (user ? '' : ' · บันทึกในเครื่อง'))
    } catch (e) {
      notify(e.message)
    }
  }
  function record(chapter, page) {
    const entry = { book: id, chapter, page, stamp: Date.now() }
    update({ history: [entry, ...history.filter((h) => h.book !== id)].slice(0, 500) })
    if (user) api('library/history', entry).catch((e) => notify(e.message))
  }
  async function logout() {
    try {
      await api('auth/logout', {})
      identify({ user: null })
      go('')
    } catch (e) {
      notify(e.message)
    }
  }
  const reading = page === 'read'
  function content() {
    if (error)
      return (
        <Empty title={error}>
          <button onClick={() => location.reload()}>
            <ArrowsClockwise />
            ลองอีกครั้ง
          </button>
          <a href="#/">กลับหน้าแรก</a>
        </Empty>
      )
    if (!books || profile.user === undefined) return <Spin />
    if (page === 'support')
      return user ? (
        <Support key={user.name} notify={notify} />
      ) : (
        <Empty title="เข้าสู่ระบบเพื่อติดต่อทีมงาน">
          <button onClick={() => auth('login')}>เข้าสู่ระบบ</button>
        </Empty>
      )
    if (page === 'admin')
      return user?.admin ? (
        <Admin refresh={refresh} notify={notify} statistics={id === 'stats'} mailbox={id === 'mail'} />
      ) : (
        <Empty title="สำหรับผู้ดูแลระบบ">
          <button onClick={() => auth(user ? 'setup' : 'login')}>
            {user ? 'เปิดใช้สิทธิ์ผู้ดูแล' : 'เข้าสู่ระบบ'}
          </button>
        </Empty>
      )
    if (page === 'book' || reading) {
      if (!b)
        return (
          <Empty title="ไม่พบเรื่องนี้">
            <a href="#/">กลับหน้าแรก</a>
          </Empty>
        )
      if (info?.id !== id) return <Spin />
      return reading ? (
        <Reader key={hash} {...{ b, chapter, info, record, notify }} initial={Number(offset) || 0} />
      ) : (
        <Details
          {...{ b, info, progress, user, toggle, auth, reload, refresh, notify }}
          saved={shelf.includes(id)}
        />
      )
    }
    let initial = ''
    if (page === 'explore' && id) {
      try {
        initial = decodeURIComponent(id)
      } catch {
        initial = ''
      }
    }
    return (
      <Catalog
        key={hash}
        initial={initial}
        filter={page === 'explore' ? chapter : undefined}
        {...{ page, books, shelf, history, toggle, user, auth }}
      />
    )
  }
  return (
    <>
      {!reading && <Header path={page} books={books} {...{ auth, user, logout, updates }} />}
      <Suspense fallback={<Spin />}>{content()}</Suspense>
      {!reading && (
        <footer className="wrap row spread">
          <Brand />
          <div className="row">
            <a href="#/history">ประวัติการอ่าน</a>
            <a href="#/support">ติดต่อทีมงาน</a>
            <a href="#/admin">ผู้ดูแลระบบ</a>
          </div>
        </footer>
      )}
      {['reset', 'owner', 'link'].includes(mode) ? (
        <Modal close={() => auth('')}>
          <Recovery
            key={mode}
            purpose={mode}
            user={user}
            set={auth}
            finish={(linked) => {
              if (linked) identify((p) => ({ ...p, user: { ...p.user, emailVerified: true } }))
              else init()
            }}
          />
        </Modal>
      ) : (
        mode && (
          <Login
            key={mode}
            mode={mode}
            set={auth}
            done={async () => {
              await init()
              auth('')
              if (mode === 'setup') go('admin')
              if (mode === 'signup') notify('ผูกอีเมลกู้คืนได้ที่เมนูบัญชี')
            }}
          />
        )
      )}
      {toast && (
        <div role="status" className="toast">
          {toast}
        </div>
      )}
    </>
  )
}
createRoot(document.getElementById('root')).render(<App />)
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {})
