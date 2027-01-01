import React, { useState, useEffect, useRef } from 'react'
import {
  ArrowsClockwise,
  Users,
  BookOpenText,
  Eye,
  ChartLineUp,
  Trophy,
  CaretDown,
  Info,
} from '@phosphor-icons/react'
import { api, media } from './client'
import './analytics.css'

const periods = { 1: 'วันนี้', 7: '7 วัน', 30: '30 วัน' }
const number = (n) => n.toLocaleString('th-TH')
const short = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })
const time = (stamp) =>
  new Date(stamp).toLocaleTimeString('th-TH', {
    timeZone: 'Asia/Bangkok',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
const date = (stamp, month = 'short') =>
  new Date(stamp).toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month })
const pad = (n) => String(n).padStart(2, '0')
function Today({ data }) {
  return (
    <div className="audienceNumbers">
      {[
        [Users, 'ผู้เข้าเว็บ', data.visitors, 'คน'],
        [BookOpenText, 'ผู้อ่าน', data.readers, 'คน'],
        [Eye, 'เปิดตอน', data.opens, 'ครั้ง'],
      ].map(([Icon, label, value, unit]) => (
        <div key={label}>
          <span>
            <Icon weight="duotone" />
            {label}
          </span>
          <strong>{number(value)}</strong> <small>{unit}</small>
        </div>
      ))}
    </div>
  )
}

const lines = [
  ['visitors', 'ผู้เข้าเว็บ', '#0675d6'],
  ['readers', 'ผู้อ่าน', '#df2444'],
]
function Trend({ data }) {
  const { days, points, today, stamp } = data
  const hourly = days === 1
  const first = points.findIndex(Boolean)
  const last = points.findLastIndex(Boolean)
  const [focus, select] = useState(null)
  if (first === -1) return <p>กำลังรอข้อมูล</p>
  const index = focus == null ? last : Math.max(first, Math.min(last, focus))
  const point = points[index]
  const max = Math.max(...points.map((p) => p?.visitors || 0))
  const ceiling = Math.max(1, max / 4)
  const magnitude = 10 ** Math.floor(Math.log10(ceiling))
  const step = [1, 2, 2.5, 5, 10].map((n) => Math.ceil(n * magnitude)).find((n) => n >= ceiling)
  const x = (i) => (i / (points.length - 1)) * 100
  const y = (n) => 100 - (n / (step * 4)) * 100
  const ticks = hourly ? [0, 6, 12, 18, 23] : days === 7 ? [0, 1, 2, 3, 4, 5, 6] : [0, 7, 14, 21, 29]
  const label = (i) => (hourly ? pad(i) + ' น.' : date((today.day - days + 1 + i) * 86400000, 'numeric'))
  const fullLabel = (i) =>
    hourly
      ? 'ถึง ' + (i === last ? time(stamp) : pad(i) + ':59') + ' น.'
      : date((today.day - days + 1 + i) * 86400000)
  function inspect(e) {
    const rect = e.currentTarget.getBoundingClientRect()
    const i = Math.round(((e.clientX - rect.left) / rect.width) * (points.length - 1))
    select(Math.min(last, Math.max(first, i)))
  }
  return (
    <section className="analyticPanel">
      <h3>
        <ChartLineUp weight="duotone" />
        {hourly ? 'ยอดสะสมรายชั่วโมง' : 'ผู้เข้าชมรายวัน'}
      </h3>
      <div className="chartKey">
        {lines.map(([k, title, color]) => (
          <span key={k}>
            <i style={{ background: color }} />
            {title} <b>{number(point[k])}</b>
          </span>
        ))}
        <strong>{fullLabel(index)}</strong>
      </div>
      <div
        className="audiencePlot"
        role="slider"
        tabIndex={0}
        aria-label={hourly ? 'เลือกเวลาของวันนี้' : 'เลือกวันที่'}
        aria-valuemin={first}
        aria-valuemax={last}
        aria-valuenow={index}
        aria-valuetext={
          fullLabel(index) +
          ' ผู้เข้าเว็บ ' +
          number(point.visitors) +
          ' คน ผู้อ่าน ' +
          number(point.readers) +
          ' คน'
        }
        onPointerDown={inspect}
        onPointerMove={(e) => {
          if (e.pointerType === 'mouse' || e.buttons) inspect(e)
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse') select(null)
        }}
        onKeyDown={(e) => {
          const i = {
            Home: first,
            End: last,
            ArrowRight: index + 1,
            ArrowUp: index + 1,
            ArrowLeft: index - 1,
            ArrowDown: index - 1,
          }[e.key]
          if (i !== undefined) {
            e.preventDefault()
            select(Math.min(last, Math.max(first, i)))
          }
        }}
      >
        {[0, 1, 2, 3, 4].map((n) => (
          <div className="audienceGrid" key={n} style={{ top: y(n * step) + '%' }}>
            <span>{short.format(n * step)}</span>
          </div>
        ))}
        {ticks.map((i) => (
          <span key={i} className="audienceTick" style={{ left: x(i) + '%' }}>
            {label(i)}
          </span>
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="audienceSky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1ba9ff" stopOpacity=".19" />
              <stop offset="100%" stopColor="#1ba9ff" stopOpacity=".02" />
            </linearGradient>
          </defs>
          {lines.map(([k, , color]) => {
            const path = points.flatMap((p, i) => (p ? [[x(i), y(p[k])].join(',')] : [])).join(' ')
            return (
              <g key={k}>
                {k === 'visitors' && (
                  <polygon
                    fill="url(#audienceSky)"
                    points={x(first) + ',100 ' + path + ' ' + x(last) + ',100'}
                  />
                )}
                <polyline
                  points={path}
                  stroke={color}
                  strokeWidth="2.6"
                  fill="none"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                  strokeLinecap="round"
                />
              </g>
            )
          })}
        </svg>
        <i className="guide" style={{ left: x(index) + '%' }} />
        {lines.map(([k, , color]) => (
          <i
            key={k}
            className={'graphDot ' + k}
            style={{ left: x(index) + '%', top: y(point[k]) + '%', backgroundColor: color }}
          />
        ))}
        {!max && <small className="plotEmpty">ยังไม่มีผู้เข้าชมในช่วงนี้</small>}
      </div>
      <small className="chartHint">
        {first === last
          ? hourly
            ? 'กราฟจะต่อเส้นเมื่อมีข้อมูลชั่วโมงถัดไป'
            : 'กราฟจะต่อเส้นเมื่อมีข้อมูลวันถัดไป'
          : 'แตะหรือเลื่อนบนกราฟเพื่อดูยอด' + (hourly ? 'แต่ละชั่วโมง' : 'แต่ละวัน')}
      </small>
    </section>
  )
}

function Ranking({ ranking }) {
  const [more, expand] = useState(false)
  return (
    <section className="analyticPanel rankPanel">
      <h3>
        <Trophy weight="duotone" />
        เรื่องที่เปิดอ่านมากที่สุด
      </h3>
      {ranking.length ? (
        <>
          <ol>
            {ranking.slice(0, more ? 10 : 5).map((item, i) => (
              <li key={item.id}>
                <span>{pad(i + 1)}</span>
                <img alt="" src={media(item.cover)} loading="lazy" />
                <div>
                  <div className="readTitle">
                    <b title={item.title}>{item.title}</b>
                    <span>{number(item.opens)} ครั้ง</span>
                  </div>
                  <div className="barTrack">
                    <div style={{ width: (100 * item.opens) / ranking[0].opens + '%' }} />
                  </div>
                </div>
              </li>
            ))}
          </ol>
          {ranking.length > 5 && (
            <button className="plain" aria-expanded={more} onClick={() => expand(!more)}>
              {more ? 'แสดงน้อยลง' : 'ดูทั้ง ' + ranking.length + ' อันดับ'}
              <CaretDown />
            </button>
          )}
        </>
      ) : (
        <div className="emptyRank">
          <BookOpenText weight="duotone" />
          <b>ยังไม่มียอดเปิดอ่าน</b>
          <small>อันดับจะปรากฏเมื่อมีคนเปิดตอนในช่วงที่เลือก</small>
        </div>
      )}
    </section>
  )
}

export default function Analytics() {
  const [days, change] = useState(1)
  const [data, set] = useState(null)
  const [error, fail] = useState('')
  const [busy, loading] = useState(true)
  const refresh = useRef(null)
  useEffect(() => {
    let active = true,
      pending = false
    const load = async () => {
      if (pending || document.hidden) return
      pending = true
      loading(true)
      try {
        const response = await api('admin/analytics?days=' + days)
        if (active) {
          set(response)
          fail('')
        }
      } catch (e) {
        if (active) {
          fail(e.message)
          set(null)
        }
      } finally {
        pending = false
        if (active) loading(false)
      }
    }
    refresh.current = load
    load()
    const id = setInterval(load, 60000)
    document.addEventListener('visibilitychange', load)
    return () => {
      active = false
      clearInterval(id)
      document.removeEventListener('visibilitychange', load)
    }
  }, [days])
  return (
    <section className="insights" aria-label="สถิติผู้เข้าชม">
      <div className="insightsTop">
        <h2>ภาพรวมวันนี้ {data && <small>{date(data.stamp)}</small>}</h2>
        <div>
          {data && <small>อัปเดต {time(data.stamp)} น.</small>}
          <button
            className="icon"
            aria-label="อัปเดตสถิติ"
            disabled={busy}
            onClick={() => refresh.current()}
          >
            <ArrowsClockwise className={busy ? 'spin' : ''} />
          </button>
        </div>
      </div>
      {error && (
        <p role="alert">
          {error} <button onClick={() => refresh.current()}>ลองอีกครั้ง</button>
        </p>
      )}
      {data ? (
        <>
          <Today data={data.today} />
          <div className="rangeBar">
            <strong>ช่วงเวลาของกราฟ</strong>
            <div role="group" aria-label="ช่วงเวลาของกราฟ">
              {Object.entries(periods).map(([n, text]) => (
                <button key={n} aria-pressed={days === +n} onClick={() => change(+n)}>
                  {text}
                </button>
              ))}
            </div>
          </div>
          {data.days === days ? (
            <div className="chartPanels" key={days + '-' + data.today.day}>
              <Trend data={data} />
              <Ranking ranking={data.ranking} />
            </div>
          ) : (
            <div role="status" className="loadingGraph">
              กำลังโหลดกราฟ…
            </div>
          )}
          <div className="insightsNote">
            <Info weight="duotone" />
            <small>
              นับผู้เข้าเว็บและผู้อ่านครั้งเดียวต่อเบราว์เซอร์ต่อวัน เปิดตอนซ้ำนับเพิ่มทุกครั้ง
              <br />
              เริ่มเก็บข้อมูล {date(data.startedAt)} {time(data.startedAt)} น. ตามเวลาไทย · อัปเดตทุกนาที
            </small>
          </div>
        </>
      ) : (
        busy && <p role="status">กำลังโหลดสถิติ…</p>
      )}
    </section>
  )
}
