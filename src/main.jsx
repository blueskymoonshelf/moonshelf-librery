import React, { useState as state, useEffect as effect, useRef, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import {
  BookOpen,
  LibraryBig,
  Bookmark,
  BookmarkCheck,
  Search,
  History,
  Compass,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Home,
  Star,
  UserRound,
  Settings2,
  LogOut,
  Clock3,
  ArrowRight,
  Bell,
  Flame,
  Flag,
  Trash2,
  X,
  LoaderCircle,
  Send,
  BookMarked,
  RefreshCcw,
  LockKeyhole,
  LayoutGrid,
  ArrowDownUp,
  Eye,
} from 'lucide-react'
import { api, media, date, local, save, link, go } from './client'
import { genres, credential } from './shared'
import Night from './Night'
import '@fontsource-variable/noto-sans-thai/wght.css'
import '@fontsource/cormorant-garamond/latin-600.css'
import './style.css'

const Admin = lazy(() => import('./Admin'))
const Reader = lazy(() => import('./Reader'))
const links = [
  ['', 'หน้าแรก', Home],
  ['explore', 'สำรวจ', Compass],
  ['shelf', 'ชั้นหนังสือ', LibraryBig],
  ['history', 'ประวัติการอ่าน', History],
]
const Brand = () => (
  <a className="brand" href="#/">
    <img src="/mark.svg" alt="" />
    MoonShelf
  </a>
)
const Spin = () => (
  <div className="empty" role="status">
    <LoaderCircle className="spin" />
    กำลังโหลด…
  </div>
)
function Empty({ icon: Icon = BookOpen, title, children }) {
  return (
    <div className="empty">
      <div className="emptyIcon">
        <Icon size={35} />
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
      <img src="/mark.svg" width="44" alt="" />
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
      {!setup && (
        <button className="plain center" onClick={() => set(signup ? 'login' : 'signup')}>
          {signup ? 'มีบัญชีแล้ว เข้าสู่ระบบ' : 'ยังไม่มีบัญชี? สมัครสมาชิก'}
        </button>
      )}
    </Modal>
  )
}
function Header({ path, user, auth, logout, updates }) {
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
              <Icon />
              {label}
            </a>
          ))}
        </nav>
        <div className="tools">
          <a href="#/updates" aria-label="การแจ้งเตือน" className={'icon ' + (updates ? 'unread' : '')}>
            <Bell />
          </a>
          <span className="divider" />
          {!user ? (
            <button className="login" onClick={() => auth('login')}>
              <UserRound /> เข้าสู่ระบบ
            </button>
          ) : (
            <button className="login" onClick={() => open(!menu)}>
              <UserRound />
              <span>{user.name}</span>
              <ChevronDown />
            </button>
          )}
          {menu && (
            <>
              <div className="scrim" onClick={() => open(false)} />
              <div className="popover">
                {user.admin ? (
                  <a href="#/admin">
                    <Settings2 />
                    จัดการเว็บ
                  </a>
                ) : (
                  <button
                    onClick={() => {
                      open(false)
                      auth('setup')
                    }}
                  >
                    <LockKeyhole />
                    เปิดใช้สิทธิ์ผู้ดูแล
                  </button>
                )}
                <button onClick={logout}>
                  <LogOut />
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
function Card({ b, saved, toggle, progress }) {
  return (
    <article className="card">
      <a href={link('book', b.id)}>
        <div className="cover">
          <img src={media(b.cover)} alt="" loading="lazy" />
          {!!b.complete && <small>จบแล้ว</small>}
        </div>
        <h3>{b.title}</h3>
        <div className="muted row spread">
          <span>ตอนที่ {b.latest}</span>
          <small>{date(b.updated)}</small>
        </div>
      </a>
      <button
        className={'bookmark icon ' + (saved ? 'gold' : '')}
        aria-label={saved ? 'นำออกจากชั้น' : 'เก็บเข้าชั้น'}
        onClick={() => toggle(b.id)}
      >
        {saved ? <BookmarkCheck /> : <Bookmark />}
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
function Catalog({ page, books, shelf, history, toggle, user, auth }) {
  const home = !page,
    explore = page === 'explore'
  const [genre, pick] = state('ทั้งหมด'),
    [query, search] = state(''),
    [sort, order] = state('latest')
  const ref = useRef()
  const matching = books.filter(
    (b) =>
      (genre === 'ทั้งหมด' || b.genres.split(',').includes(genre)) &&
      [b.title, b.author, b.genres].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
  )
  const byId = (id) => books.find((b) => b.id === id)
  const visible =
    page === 'shelf'
      ? shelf.map(byId).filter(Boolean)
      : page === 'history'
        ? history.map((h) => byId(h.book)).filter(Boolean)
        : page === 'updates'
          ? matching.filter((b) => shelf.includes(b.id))
          : sort === 'popular'
            ? matching.sort((a, b) => b.views - a.views)
            : sort === 'done'
              ? matching.filter((b) => b.complete)
              : matching
  const title = {
    explore: 'สำรวจมังงะ',
    shelf: 'ชั้นหนังสือ',
    history: 'ประวัติการอ่าน',
    updates: 'อัปเดตจากชั้นหนังสือ',
  }[page]
  const emptyText = {
    shelf: ['ยังไม่มีเรื่องบนชั้น', 'กดที่คั่นหนังสือบนปกเพื่อเก็บเรื่องที่ชอบ'],
    history: ['ยังไม่มีประวัติการอ่าน', 'เมื่อเริ่มอ่าน เราจะจำหน้าล่าสุดไว้ให้คุณ'],
    updates: ['ยังไม่มีการแจ้งเตือน', 'เมื่อเรื่องที่เก็บไว้มีตอนใหม่ จะปรากฏที่นี่'],
  }[page]
  const searchBox = (
    <form
      role="search"
      className="search"
      onSubmit={(e) => {
        e.preventDefault()
        ref.current.scrollIntoView({ behavior: 'smooth' })
      }}
    >
      <Search />
      <input
        aria-label="ค้นหามังงะ"
        type="search"
        placeholder="ค้นหาชื่อมังงะ นักเขียน หรือหมวดหมู่"
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      <button className="primary">ค้นหา</button>
    </form>
  )
  return (
    <>
      {home && (
        <section className="hero">
          <Night />
          <div className="wrap intro">
            <div className="kicker">
              <i /> MOONSHELF <span>✦</span> NIGHT LIBRARY
            </div>
            <h1>
              อ่านมังงะ<span>ใต้แสงจันทร์</span>
            </h1>
            <p>พักจากวันที่วุ่นวาย แล้วเปิดหน้าถัดไปของเรื่องโปรด</p>
            {searchBox}
          </div>
        </section>
      )}
      <main className="wrap catalog" ref={ref}>
        {!home && (
          <div className="sectionHeading">
            <h1>{title}</h1>
            {page === 'history' && history.length > 0 && (
              <button className="plain" onClick={() => toggle(null)}>
                <Trash2 />
                ล้างประวัติ
              </button>
            )}
          </div>
        )}
        {explore && searchBox}
        {(home || explore) && (
          <>
            <div className="genreBar">
              <div className="chips">
                {['ทั้งหมด', ...genres].slice(0, home ? 8 : undefined).map((g, i) => (
                  <button key={g} className={genre === g ? 'active' : ''} onClick={() => pick(g)}>
                    {!i && <LayoutGrid />}
                    {g}
                  </button>
                ))}
              </div>
              {home && (
                <a className="more" href="#/explore">
                  ทุกหมวด
                  <ChevronRight />
                </a>
              )}
            </div>
            <div className="sectionHeading">
              <div className="tabs">
                {[
                  ['latest', 'อัปเดตล่าสุด', Clock3],
                  ['popular', 'ยอดนิยม', Flame],
                  ['done', 'จบแล้ว', BookMarked],
                ].map(([key, text, Icon]) => (
                  <button key={key} className={sort === key ? 'active' : ''} onClick={() => order(key)}>
                    <Icon />
                    {text}
                  </button>
                ))}
              </div>
              {home && !query && (
                <a className="more all" href="#/explore">
                  ดูทั้งหมด
                  <ArrowRight />
                </a>
              )}
            </div>
          </>
        )}
        {visible.length ? (
          <div className="grid">
            {visible.slice(0, home && !query ? 18 : undefined).map((b) => (
              <Card
                key={b.id}
                b={b}
                toggle={toggle}
                saved={shelf.includes(b.id)}
                progress={history.find((h) => h.book === b.id)}
              />
            ))}
          </div>
        ) : emptyText ? (
          <Empty
            icon={page === 'history' ? History : page === 'updates' ? Bell : LibraryBig}
            title={emptyText[0]}
          >
            <p>{emptyText[1]}</p>
            <a href="#/explore" className="more">
              สำรวจมังงะ
              <ArrowRight />
            </a>
          </Empty>
        ) : query || genre !== 'ทั้งหมด' || sort !== 'latest' ? (
          <Empty icon={Search} title="ไม่พบมังงะที่ตรงกัน">
            <button
              className="plain"
              onClick={() => {
                pick('ทั้งหมด')
                search('')
                order('latest')
              }}
            >
              ล้างตัวกรอง
            </button>
          </Empty>
        ) : (
          <Empty title="ยังไม่มีมังงะในคลัง">
            <p>เรื่องแรกจะปรากฏที่นี่เมื่อมีการเผยแพร่</p>
            {!!user?.admin && (
              <a className="more" href="#/admin">
                จัดการมังงะ
                <ArrowRight />
              </a>
            )}
          </Empty>
        )}
        {home && !query && visible.length > 18 && (
          <a className="more center" href="#/explore">
            ดูทั้งหมด
            <ArrowRight />
          </a>
        )}
        {!user && emptyText && (
          <button className="plain center" onClick={() => auth('login')}>
            เข้าสู่ระบบเพื่อซิงค์ข้อมูลข้ามอุปกรณ์
          </button>
        )}
      </main>
    </>
  )
}
function Details({ b, info, progress, user, toggle, saved, auth, reload, refresh, notify }) {
  const [reverse, flip] = state(false),
    [text, write] = state(''),
    [report, flag] = state(false)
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
        <ChevronLeft />
        สำรวจมังงะ
      </a>
      <section className="bookInfo">
        <img src={media(b.cover)} alt={b.title} />
        <div>
          <h1>{b.title}</h1>
          <p>
            {b.author || 'ไม่ระบุผู้เขียน'} · {b.complete ? 'จบแล้ว' : 'กำลังเผยแพร่'} · {b.total} ตอน
          </p>
          <div className="row">
            <Star className="gold" />
            {b.rating || 'ยังไม่มีคะแนน'} <Eye />
            {b.views.toLocaleString()} ครั้ง
          </div>
          <div className="chips">
            {b.genres.split(',').map((g) => (
              <span key={g}>{g}</span>
            ))}
          </div>
          <p className="summary">{b.summary}</p>
          <div className="row actions">
            <a
              className="primary"
              href={link('read', b.id, current?.id || info.chapters[0].id, current ? progress.page : 0)}
            >
              <BookOpen />
              {current ? 'อ่านต่อ ตอนที่ ' + current.number : 'เริ่มอ่าน'}
            </a>
            <button onClick={() => toggle(b.id)}>
              {saved ? <BookmarkCheck /> : <Bookmark />}
              {saved ? 'อยู่ในชั้นแล้ว' : 'เก็บเข้าชั้น'}
            </button>
          </div>
        </div>
      </section>
      <div className="sectionHeading">
        <h2>รายการตอน</h2>
        <button className="plain" onClick={() => flip(!reverse)}>
          <ArrowDownUp />
          {reverse ? 'ใหม่ไปเก่า' : 'เก่าไปใหม่'}
        </button>
      </div>
      {(reverse ? [...info.chapters].reverse() : info.chapters).map((ch) => (
        <a
          key={ch.id}
          href={link('read', b.id, ch.id, current === ch ? progress.page : 0)}
          className="line"
        >
          <span className={current === ch ? 'gold' : ''}>
            ตอนที่ {ch.number} {ch.title}
          </span>
          <small>
            {ch.count} หน้า · {date(ch.released)}
          </small>
          <ChevronRight />
        </a>
      ))}
      <div className="sectionHeading">
        <div className="row starscore">
          ให้คะแนน
          {[1, 2, 3, 4, 5].map((v) => (
            <button
              key={v}
              className="icon gold"
              aria-label={v + ' ดาว'}
              onClick={() => post('rate', { score: v })}
            >
              <Star fill={info.score >= v ? 'currentColor' : 'none'} />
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
          <Send />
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
              <Trash2 />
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
    [mode, auth] = state(''),
    [error, fail] = state(''),
    [info, detail] = state(null),
    [toast, message] = state('')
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
      auth('')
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
            <RefreshCcw />
            ลองอีกครั้ง
          </button>
          <a href="#/">กลับหน้าแรก</a>
        </Empty>
      )
    if (!books || profile.user === undefined) return <Spin />
    if (page === 'admin')
      return user?.admin ? (
        <Admin refresh={refresh} notify={notify} />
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
    return <Catalog key={page} {...{ page, books, shelf, history, toggle, user, auth }} />
  }
  return (
    <>
      {!reading && <Header path={page} {...{ auth, user, logout, updates }} />}
      <Suspense fallback={<Spin />}>{content()}</Suspense>
      {!reading && (
        <footer className="wrap row spread">
          <Brand />
          <a href="#/admin">ผู้ดูแลระบบ</a>
        </footer>
      )}
      {mode && (
        <Login
          key={mode}
          mode={mode}
          set={auth}
          done={async () => {
            auth('')
            await init()
            if (mode === 'setup') go('admin')
          }}
        />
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
