import React, { useEffect, useState, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  CalendarDays,
  Users,
  CloudCheck,
  ChevronDown,
  MapPin,
  ChevronRight,
  ChevronLeft,
  Footprints,
  Clock3,
  Sparkles,
  ArrowLeftRight,
  ArrowRightLeft,
  ArrowRight,
  BookOpen,
  Layers3,
  Check,
  Wallet,
  Bus,
  Undo2,
  Compass,
  Navigation,
  Plus,
  Minus,
  LockKeyhole,
  LockKeyholeOpen,
  ArrowUp,
  ArrowDown,
  Trash2,
  CheckCircle2,
  Save,
  Archive,
  RotateCcw,
  RefreshCw,
  Timer,
  Route,
  LoaderCircle,
  CircleAlert,
  Utensils,
  Map as MapIcon,
} from 'lucide-react'
import {
  clock,
  parseTime,
  duration,
  dateFor,
  routeFor,
  legId,
  schedule,
  blockage,
  stops,
  initialTripIndex,
} from './model'
import type { Trip, User, Visit, Plan, Schedule } from './model'
import Atlas, { nav } from './Map'
import { PlaceInfo, Rating } from './PlaceInfo'
import { hoursWarning } from './poi'
import { demand } from './traffic'
import { useDisplay, useRequests } from './useTraffic'
import type { Session } from './useTraffic'
import './style.css'
import { modes, navigationMode, optionPlan } from './connections'
import type { Overrides } from './connections'
import OptionTravel, { transportIcons, TravelOverview } from './OptionTravel'
type Item = { trip: Trip; user: User; rev: number }
type Boot = { trips: Item[]; js: string; ai: boolean }
type View =
  | 'day'
  | 'trips'
  | 'options'
  | 'routes'
  | 'detail'
  | 'near'
  | 'plans'
  | 'notes'
  | 'overview'
  | 'edit'
  | 'smart'
  | 'preview'
  | 'leg'
type Change = { plan: Plan; title: string; reason: string; progress?: Visit[]; from?: View }
const get = async (url: string, data?: unknown, method = 'POST') => {
  const r = await fetch(
    '/api/' + url,
    data ? { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) } : {},
  )
  const out = await r.json()
  if (!r.ok) throw Error(out.error || '服务暂不可用')
  return out
}
const km = (m: number) => (m < 1000 ? m + ' m' : (m / 1000).toFixed(1) + ' km')
const date = (t: Trip, i: number, long = false) => {
  const d = new Date(dateFor(t, i))
  return long ? d.getMonth() + 1 + '月' + d.getDate() + '日' : d.getMonth() + 1 + '.' + d.getDate()
}
const toggle = (arr: string[] = [], k: string) => (arr.includes(k) ? arr.filter((v) => v !== k) : [...arr, k])
const range = (t: Trip) =>
  t.date.replaceAll('-', '.') + (t.days.length > 1 ? ' – ' + date(t, t.days.length - 1) : '')
const toggleClass = (a: boolean) => (a ? 'active' : '')
function ArchivedHome({
  items,
  onOpen,
  onRestore,
}: {
  items: Item[]
  onOpen: (i: number) => void
  onRestore: (i: number) => Promise<void>
}) {
  const [revealed, reveal] = useState(false)
  const [restoring, setRestoring] = useState<number | null>(null)
  const [error, setError] = useState('')
  async function restore(i: number) {
    if (restoring !== null) return
    setRestoring(i)
    setError('')
    try {
      await onRestore(i)
    } catch (e: any) {
      setError(e.message || '恢复失败，请稍后重试')
    } finally {
      setRestoring(null)
    }
  }
  return (
    <div className="archiveHome">
      <header>
        <span className="brand">
          <img src="/logo.svg" alt="" />
          行屿
        </span>
      </header>
      <div className="archiveEmpty">
        <div className="archiveCard">
          <div className="archiveIcon">
            <Archive />
          </div>
          <h1>所有旅行都已归档</h1>
          <p>当前没有进行中的旅行。</p>
          {revealed ? (
            <>
              <div className="archiveList">
                {items.map(({ trip }, i) => (
                  <div className="archiveRow" key={trip.id}>
                    <button className="archiveOpen" onClick={() => onOpen(i)}>
                      <span>{trip.title}</span>
                      <small>{range(trip)} · 已归档</small>
                    </button>
                    <button
                      className="soft archiveRestore"
                      disabled={restoring !== null}
                      onClick={() => void restore(i)}
                    >
                      <RotateCcw />
                      {restoring === i ? '恢复中…' : '恢复'}
                    </button>
                  </div>
                ))}
              </div>
              {error && (
                <p className="archiveError" role="alert">
                  {error}
                </p>
              )}
              <button
                className="archiveHide"
                onClick={() => {
                  reveal(false)
                  setError('')
                }}
              >
                收起已归档旅行
              </button>
            </>
          ) : (
            <button className="soft archiveReveal" onClick={() => reveal(true)}>
              <Archive />
              查看已归档旅行
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
function App({ initial }: { initial: Boot }) {
  const [items, set] = useState(initial.trips),
    [index, choose] = useState(() => initialTripIndex(initial.trips, localStorage.getItem('active')))
  useEffect(() => {
    const current = items[index]
    if (current && !current.user.archived && localStorage.getItem('active') !== current.trip.id)
      localStorage.setItem('active', current.trip.id)
  }, [index, items])
  const session = useRef<Session>(new Map()).current
  async function restore(i: number) {
    const old = items[i]
    if (!old) return
    const user = { ...old.user, archived: false }
    const result = await get('state', { id: old.trip.id, user, rev: old.rev }, 'PUT')
    set(items.map((item, j) => (j === i ? { ...item, user, rev: result.rev } : item)))
    localStorage.setItem('active', old.trip.id)
    choose(i)
  }
  const item = items[index]
  if (!item) return <ArchivedHome items={items} onRestore={restore} onOpen={(i) => choose(i)} />
  return (
    <Travel
      key={item.trip.id}
      {...{ initial, item, items, session }}
      select={(i) => {
        localStorage.setItem('active', items[i].trip.id)
        choose(i)
      }}
      update={(v) => {
        const next = items.map((old, i) => (index === i ? v : old))
        set(next)
        if (!items[index].user.archived && v.user.archived) {
          const nextIndex = next.findIndex((x, i) => i !== index && !x.user.archived)
          if (nextIndex >= 0) {
            localStorage.setItem('active', next[nextIndex].trip.id)
            choose(nextIndex)
          } else choose(-1)
        }
      }}
    />
  )
}
function Travel({
  session,
  initial,
  item,
  items,
  select,
  update,
}: {
  session: Session
  initial: Boot
  item: Item
  items: Item[]
  select: (i: number) => void
  update: (v: Item) => void
}) {
  const { trip: t, user: u, rev } = item
  const [i, setDay] = useState(
    Math.max(
      0,
      t.days.findIndex((_, j) => new Date(dateFor(t, j)).toDateString() === new Date().toDateString()),
    ),
  )
  const [view, go] = useState<View>('day'),
    [sel, setSel] = useState(0),
    [focus, setFocus] = useState(''),
    [fitId, fit] = useState(0),
    [full, expand] = useState(false)
  const display = useDisplay(t, session)
  const {
    geo,
    data: { legs },
  } = display
  const [drafts, setDrafts] = useState<Record<string, Overrides>>({})
  const [compareAll, compare] = useState(false),
    [intent, ask] = useState(''),
    [limit, showMore] = useState(10)
  const [preview, setPreview] = useState<Change>(),
    [text, input] = useState(''),
    [search, filter] = useState(''),
    [shown, setShown] = useState(false)
  const [saveName, name] = useState(''),
    [busy, wait] = useState(false),
    [thinking, think] = useState(false),
    [toast, say] = useState('')
  const [history, remember] = useState<User[]>([]),
    [mins, setMins] = useState(60),
    [time, setTime] = useState(''),
    [insert, setInsert] = useState(-1)
  const scroller = useRef<HTMLDivElement>(null),
    timer = useRef<number>(0),
    request = useRef(0)
  const notice = (s: string) => {
    say(s)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => say(''), 3800)
  }
  const day = t.days[i],
    p = u.plans[i] || {},
    done = u.progress[i] || [],
    places = t.places
  const current = schedule(t, i, p, done, legs),
    visits = current.visits,
    v = visits[sel] || visits[0]
  const pre = view === 'preview' ? preview : undefined
  const calculate = (plan: Plan, progress = done) => schedule(t, i, plan, progress, legs)
  const route = routeFor(day, p),
    actual = pre ? calculate(pre.plan, pre.progress) : current
  const flip = (id: string) => ({ ...p, route: id, order: undefined })
  const choose = (key: string) => optionPlan(p, v.id, key, drafts[key])
  function editModes(key: string, changes: Overrides) {
    setDrafts((old) => ({ ...old, [key]: changes }))
  }
  const all = t.days.map((_, j) => schedule(t, j, u.plans[j] || {}, u.progress[j] || [], legs))
  function open(to: View, key = '', j?: number) {
    request.current++
    think(false)
    ask('')
    compare(false)
    if (to === 'options' && view !== 'preview') setDrafts({})
    showMore(10)
    expand(false)
    go(to)
    setFocus(key)
    fit((n) => n + 1)
    if (j != null) {
      setSel(j)
      setMins(visits[j]?.duration || 60)
    }

    if (to === 'edit') setTime(clock(p.start ?? day.start))
    if (to === 'detail') {
      const now = new Date()
      setTime(clock(now.getHours() * 60 + now.getMinutes()))
    }
    if (to === 'near') {
      filter('')
      setInsert(
        Math.max(
          done.length,
          visits.findIndex((s) => !s.done && s.at !== undefined) >= 0
            ? visits.findIndex((s) => !s.done && s.at !== undefined)
            : visits.length,
        ),
      )
    }
    if (to === 'trips') {
      filter('')
      setShown(false)
    }
    scroller.current?.scrollTo({ top: 0 })
  }
  function changeDay(j: number) {
    setDay(j)
    setSel(0)
    open('day')
  }
  function propose(plan: Plan, title: string, reason: string, progress?: Visit[]) {
    setPreview({ plan, title, reason, progress, from: view })
    open('preview')
  }
  async function save(user: User, msg = '已更新行程', back: View = 'day', undo = false) {
    if (busy) return
    wait(true)
    try {
      const result = await get('state', { id: t.id, user, rev }, 'PUT')
      remember((h) => (undo ? h.slice(0, -1) : [...h.slice(-14), u]))
      update({ trip: t, user, rev: result.rev })
      open(back)
      notice(msg)
    } catch (e: any) {
      notice(e.message)
    } finally {
      wait(false)
    }
  }
  const savePlan = (plan: Plan, msg?: string, progress = done) =>
    save({ ...u, plans: { ...u.plans, [i]: plan }, progress: { ...u.progress, [i]: progress } }, msg)
  const near = view === 'near',
    available = near
      ? Object.keys(places).filter(
          (k) => !visits.some((s) => s.key === k) && (places[k].name + places[k].type).includes(search),
        )
      : view === 'options'
        ? v?.options || []
        : [],
    extra = near ? available.slice(0, limit) : available
  const candidates = view === 'smart' && intent ? suggestions() : []
  const options = view === 'options' ? extra.map((k) => calculate(choose(k))) : []
  const comparisons =
    compareAll && view === 'routes'
      ? day.routes
          .filter((r) => r.id !== route.id && !blockage(t, i, p, flip(r.id), done))
          .map((r) => calculate(flip(r.id)))
      : view === 'options'
        ? options
        : compareAll && view === 'overview'
          ? all
          : candidates.map((c) => c.sch)
  const needs = demand(t, current, pre ? actual : undefined, comparisons, extra)
  const { pending, hasIssue, weather, retry } = useRequests(
    t,
    i,
    display,
    needs,
    actual,
    near || view === 'options' || !!pre,
  )
  const legFailed = (id: string) => {
    const pair = needs.routes.get(id)
    return (
      legs[id] === null ||
      (!!pair && [pair.a, pair.b].some((stop) => display.data.points[places[stop.key].poi] === null))
    )
  }
  useEffect(() => {
    if (view !== 'smart' || !intent || pending || thinking) return
    ask('')
    void suggest(intent)
  }, [view, intent, pending, thinking])
  function pick(k: string) {
    if ((near || view === 'options') && extra.includes(k)) {
      setFocus(k)
      expand(false)
      document.getElementById('opt-' + k)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
      return
    }
    if (pre) {
      setFocus(k)
      document.getElementById('row-' + k)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
      return
    }
    if (view === 'overview') {
      const j = all.findIndex((d) => d.visits.some((a) => a.key === k))
      if (j >= 0) setDay(j)
    }
    expand(false)
    open('day', k)
    requestAnimationFrame(() =>
      document.getElementById('row-' + k)?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
    )
  }
  const back = () => {
    if (full) {
      expand(false)
      return
    }
    if (view === 'preview' && preview?.from && preview.from !== 'edit')
      open(preview.from, preview.from === 'detail' ? v.key : '')
    else open('day')
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') back()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  function img(k: string, score = false) {
    const ph = geo[k]?.photos?.[places[k].photo || 0]
    return (
      <div className="pic">
        {ph ? (
          <img
            src={ph}
            alt={places[k].name}
            referrerPolicy="no-referrer"
            onError={(e) => (e.currentTarget.style.display = 'none')}
          />
        ) : null}
        {score && <Rating geo={geo[k]} />}
      </div>
    )
  }
  const status = (s: Schedule) =>
    s.unknown
      ? '交通待确认'
      : s.conflicts.length
        ? '目标迟到 ' + s.conflicts[0].late + ' 分钟'
        : '预计 ' + clock(s.end) + ' 结束'
  const summary = (s: Schedule) => (
    <div className="metrics">
      <span>
        <MapPin />
        {s.visits.length} 站
      </span>
      <span>
        <Footprints />
        {s.unknown ? '步行待确认' : km(s.walking)}
      </span>
      <span>
        <Clock3 />
        {s.unknown ? '交通待确认' : '交通 ' + s.travel + ' 分'}
      </span>
      <span>
        <Wallet />
        预算 ¥{s.cost}/人
      </span>
    </div>
  )
  function hoursIssues(s: Schedule) {
    return s.visits.flatMap((a) => {
      if (a.done || a.uncertain) return []
      const warning = hoursWarning(geo[a.key]?.hours || '', new Date(dateFor(t, i)), a.begin, a.end)
      return warning ? [{ a, warning }] : []
    })
  }
  const warn = (s: Schedule) => (
    <>
      {s.conflicts.map((a) => (
        <div key={a.id} className="warn">
          <CircleAlert />
          {places[a.key].name} 比 {clock(a.at!)} 目标晚 {a.late} 分钟
        </div>
      ))}
      {hoursIssues(s).map(({ a, warning }) => (
        <div className="warn" key={'hours-' + a.id}>
          <CircleAlert />
          {places[a.key].name} · {clock(a.begin)} 抵达，{warning}，请核实
        </div>
      ))}
    </>
  )
  function margin(s: Schedule, compare = false) {
    const slot = s.visits
      .filter((v) => !v.done && v.slack != null && !v.late)
      .sort((a, b) => Number(!!b.uncertain) - Number(!!a.uncertain) || a.slack! - b.slack!)[0]
    if (!slot) return null
    if (slot.uncertain)
      return (
        <div className="buffer tight">
          <Clock3 />
          {clock(slot.at!)} 前到{places[slot.key].name}，交通待核实
        </div>
      )
    const old = current.visits.find((v) => v.id === slot.id)
    const delta = (slot.slack ?? 0) - (old?.slack ?? 0)
    return (
      <div className={'buffer ' + (slot.slack! < 15 ? 'urgent' : slot.slack! <= 30 ? 'tight' : '')}>
        <Clock3 />
        {clock(slot.at!)} 前到{places[slot.key].name}，余 {slot.slack} 分钟
        {slot.slack! < 15 ? ' · 时间紧张' : slot.slack! <= 30 ? ' · 注意时间' : ''}
        {compare && delta !== 0 && old && !old.uncertain
          ? '（' + (delta > 0 ? '多' : '少') + Math.abs(delta) + ' 分钟）'
          : ''}
      </div>
    )
  }
  const row = (s: Visit, j: number, read = false) => {
    const pl = places[s.key],
      l = s.leg,
      selected = focus === s.key,
      alt = s.options.length > 1 && !s.done && !s.lock
    const ModeIcon = transportIcons[s.mode || 'walking']
    const detail = () => open('detail', s.key, j)
    return (
      <div
        key={s.id}
        id={'row-' + s.key}
        className={'step ' + (s.done ? 'done' : '')}
        style={{ '--i': Math.min(j, 5) } as React.CSSProperties}
      >
        {j > 0 && (
          <button className="trans" disabled={read || s.done} onClick={() => open('leg', '', j)}>
            <ModeIcon />
            {s.done
              ? '已到达'
              : !l
                ? pending
                  ? '计算交通中…'
                  : '交通待确认'
                : modes[s.mode || 'walking'] + ' ' + km(l.meters) + ' · ' + l.minutes + ' 分钟'}
            {!read && !s.done && <ChevronRight />}
          </button>
        )}
        <div className="entry">
          <button className="time" onClick={() => setFocus(s.key)}>
            {s.uncertain && !s.done ? '--:--' : clock(s.begin)}
          </button>
          <button className="node" onClick={() => setFocus(s.key)}>
            {s.done ? <Check /> : j + 1}
          </button>
          <article
            className={'stop ' + (selected ? 'selected' : '')}
            onClick={read ? () => setFocus(s.key) : detail}
          >
            {img(s.key, true)}
            <div className="stoptext">
              <button className="title">
                {pl.name}
                {s.lock && <LockKeyhole />}
              </button>
              <div className="facts">
                {s.label === '午餐' || s.label === '晚餐' ? <Utensils /> : <Clock3 />}
                {duration(s.duration)}
                <i />
                {geo[s.key]?.average != null ? '人均 ¥' + geo[s.key].average : '预算 ¥' + pl.price}
              </div>
              <div className="tags">
                {s.done ? (
                  <em>已完成</em>
                ) : (
                  <>
                    {alt && !read && (
                      <button
                        className="alts"
                        onClick={(e) => {
                          e.stopPropagation()
                          open('options', '', j)
                        }}
                      >
                        <ArrowRightLeft />
                        {s.options.length - 1} 个备选
                      </button>
                    )}
                    {s.at != null ? <em className="gold">{clock(s.at)} 目标</em> : <em>{pl.type}</em>}
                    {p.pending?.includes(s.id) && <em>待定</em>}
                  </>
                )}
              </div>
            </div>
            {!read && <ChevronRight className="more" />}
          </article>
        </div>
      </div>
    )
  }
  const titles: Record<View, string> = {
    day: '',
    overview: '旅行总览',
    routes: '比较路线',
    near: '附近备选',
    trips: '我的旅行',
    notes: '出行须知',
    plans: '我的方案',
    detail: '地点详情',
    options: '选择' + (v?.label || '备选地点'),
    edit: '调整顺序与出发时间',
    preview: '调整预览',
    smart: '帮我调整',
    leg: '交通详情',
  }
  const header = (
    <header>
      <button className="brand" onClick={() => open('day')}>
        <img src="/logo.svg" />
        行屿
      </button>
      <b className="divider" />
      <button className="trips" onClick={() => open('trips')}>
        我的旅行
        <ChevronDown />
      </button>
      <div className="spacer" />
      <small className="saved">
        {busy ? <LoaderCircle /> : <CloudCheck />}
        {busy ? '保存中' : '已保存'}
      </small>
      {!!history.length && (
        <button
          title="撤销上次修改"
          disabled={busy}
          onClick={() => save(history.at(-1)!, '已撤销', 'day', true)}
        >
          <Undo2 />
        </button>
      )}
      <b className="divider wide" />
      <button title="出行须知" onClick={() => open('notes')}>
        <BookOpen />
        <span>出行须知</span>
      </button>
      <button title="我的方案" onClick={() => open('plans')}>
        <Layers3 />
        <span>我的方案</span>
      </button>
      <button className="primary" onClick={() => open('smart')}>
        <Sparkles />
        帮我调整
      </button>
    </header>
  )
  const hero = (
    <>
      <section className="banner">
        <h1>{t.title}</h1>
        <div>
          <CalendarDays />
          {range(t)}
          <i />
          <Users />
          {t.people} 人
        </div>
      </section>
      <nav>
        <button className={toggleClass(view === 'overview')} onClick={() => open('overview')}>
          总览
        </button>
        {t.days.map((_, j) => (
          <button key={j} className={toggleClass(i === j && view === 'day')} onClick={() => changeDay(j)}>
            Day {j + 1}
            <small>{date(t, j)}</small>
          </button>
        ))}
      </nav>
    </>
  )
  const main = (
    <>
      <div className="dayhead">
        <div className="line">
          <h2>{day.title}</h2>
          <button title="比较路线" className="soft" onClick={() => open('routes')}>
            <ArrowLeftRight />
            {route.name}
            <ChevronDown />
          </button>
        </div>
        {summary(current)}
        {margin(current)}
        {warn(current)}
        {done.length > 0 && (
          <div className="buffer">
            <CheckCircle2 />
            已完成 {done.length} 站 · 上次离开 {clock(done.at(-1)!.end)}，步行和交通仅计剩余路段
          </div>
        )}
        {route.slots.some((s) => p.picks?.[s.id] && !s.options.includes(p.picks[s.id])) && (
          <div className="warn">原选择在这条路线下不可用，暂用推荐项，请重新选择。</div>
        )}
      </div>
      <div className="timeline">{visits.map((s, j) => row(s, j))}</div>
      <div className="actions end">
        <button onClick={() => open('near')}>
          <Plus />
          添加备选地点
        </button>
        <button onClick={() => open('edit')}>
          <Timer />
          调整行程
        </button>
      </div>
      <p className="caption">时间和费用为计划估算，步行仅计站间路段。</p>
    </>
  )

  function move(j: number, n: number) {
    const order = visits.map((s) => s.id)
    ;[order[j], order[n]] = [order[n], order[j]]
    propose({ ...p, order }, '调整游览顺序', '已完成的地点保持不变，以下按新顺序计算。')
  }
  function add(k: string) {
    const old = route.slots.find((s) => p.skip?.includes(s.id) && s.options.includes(k))
    const s = old || { id: 'new_' + Date.now(), options: [k] }
    const order = visits.map((v) => v.id)
    order.splice(insert, 0, s.id)
    propose(
      {
        ...p,
        order,
        picks: { ...p.picks, [s.id]: k },
        skip: p.skip?.filter((id) => s.id !== id),
        extras: old ? p.extras : [...(p.extras || []), s],
      },
      '加入' + places[k].name,
      '将重新计算相邻交通和后续抵达时间。',
    )
  }
  function previewPanel(ch: Change) {
    const diff = actual.cost - current.cost,
      w = actual.walking - current.walking,
      m = actual.end - current.end
    const removed = visits
      .filter((s) => !actual.visits.some((a) => a.key === s.key))
      .map((s) => places[s.key].name)
    const invalid = blockage(t, i, p, ch.plan, done)
    return (
      <>
        <div className="pad">
          <h2>{ch.title}</h2>
          {ch.from === 'options' && (
            <OptionTravel trip={t} base={visits} visits={actual.visits} index={sel} failed={legFailed} />
          )}
          <p>{ch.reason}</p>
          <div className="compare">
            <span>
              {ch.from === 'options' ? (
                <>
                  停留时间<b>{duration(actual.visits[sel].duration)}</b>
                  {actual.visits[sel].duration === v.duration
                    ? '不变'
                    : (actual.visits[sel].duration > v.duration ? '多 ' : '少 ') +
                      Math.abs(actual.visits[sel].duration - v.duration) +
                      ' 分钟'}
                </>
              ) : (
                <>
                  结束时间<b>{actual.unknown ? '待确认' : clock(actual.end)}</b>
                  {actual.unknown || current.unknown
                    ? ''
                    : !m
                      ? '不变'
                      : (m < 0 ? '提前' : '推迟') + Math.abs(m) + ' 分钟'}
                </>
              )}
            </span>
            <span>
              站间步行<b>{actual.unknown ? '待确认' : km(actual.walking)}</b>
              {actual.unknown || current.unknown
                ? ''
                : w
                  ? (w < 0 ? '少走 ' : '多走 ') + km(Math.abs(w))
                  : '不变'}
            </span>
            <span>
              人均预算<b>¥{actual.cost}</b>
              {diff ? (diff > 0 ? '+' : '−') + '¥' + Math.abs(diff) : '不变'}
            </span>
          </div>
          {margin(actual, true)}
          {removed.length > 0 && <p>本次移除 · {removed.join('、')}</p>}
          {invalid && <div className="warn">{invalid}</div>}
          {actual.unknown > 0 && <div className="warn">交通尚未确认，无法判断能否按时抵达。</div>}
          {warn(actual)}
        </div>
        <div className="timeline">{actual.visits.map((s, j) => row(s, j, true))}</div>
        <div className="bar">
          <button onClick={back}>取消预览</button>
          <button
            className="primary"
            disabled={
              busy ||
              !!invalid ||
              actual.conflicts.some((a) => a.required) ||
              actual.visits.some((s) => s.required && s.at != null && s.uncertain) ||
              pending
            }
            onClick={() => savePlan(ch.plan, '已采用调整，可随时撤销', ch.progress)}
          >
            <Check />
            {actual.conflicts.length || actual.unknown || hoursIssues(actual).length
              ? '确认风险并采用'
              : '采用这个安排'}
          </button>
        </div>
      </>
    )
  }
  function suggestions() {
    const list = day.routes.map((r) => ({
      id: r.id,
      title: r.name,
      plan: r.id === route.id ? p : flip(r.id),
      reason: r.desc,
    }))
    const meal = visits.find((s) => !s.done && !s.lock && s.options.length > 1 && s.label?.includes('餐'))
    if (meal) {
      for (const key of meal.options.filter((k) => k !== meal.key).slice(0, 2)) {
        list.push({
          id: key,
          title: '换到' + places[key].name,
          plan: {
            ...p,
            picks: { ...p.picks, [meal.id]: key },
            pending: p.pending?.filter((k) => k !== meal.id),
          },
          reason: places[key].tip,
        })
      }
    }
    const idx = visits.findIndex(
      (s, j) => j > 0 && !s.done && !s.lock && !s.label && s.at == null && s.duration > 30,
    )
    if (idx >= 0 && visits.length > 1) {
      const a = visits[idx]
      list.push({
        id: 'short',
        title: '留出更多空闲',
        plan: { ...p, skip: [...(p.skip || []), a.id] },
        reason: '跳过' + places[a.key].name + '，其余地点保持不变。',
      })
    }
    return list
      .map((c) => ({ ...c, sch: calculate(c.plan) }))
      .filter((c) => !blockage(t, i, p, c.plan, done) && !c.sch.conflicts.length)
  }
  async function suggest(msg: string) {
    const candidates = suggestions().filter(
      (c) => !c.sch.unknown && !hoursIssues(c.sch).length && c.sch.visits.every((v) => v.done || geo[v.key]),
    )
    if (!candidates.length) return notice('暂时没有交通已确认且不冲突的路线，可手动调整')
    const score = (s: Schedule) =>
      msg.includes('预算')
        ? s.cost
        : msg.includes('时间')
          ? s.visits.filter((v) => !v.done).reduce((n, v) => n + v.duration, s.travel)
          : s.walking
    let best = candidates.slice().sort((a, b) => score(a.sch) - score(b.sch))[0],
      why =
        '按' +
        (msg.includes('预算') ? '活动预算' : msg.includes('时间') ? '活动与交通总时长' : '站间步行距离') +
        '排序。' +
        best.reason
    if (initial.ai) {
      const r = ++request.current
      think(true)
      try {
        const choices = candidates.slice(0, 6).map((c, id) => ({
          id,
          summary: [
            c.title,
            c.reason,
            ...c.sch.visits
              .filter((s) => !s.done)
              .map((a) => places[a.key].name + ' ' + a.duration + '分钟 ' + places[a.key].tip),
            c.sch.cost + '元',
            c.sch.walking + '米步行',
            c.sch.travel + '分钟交通',
          ]
            .join('；')
            .slice(0, 2400),
        }))
        const result = await get('recommend', { message: msg, choices })
        if (r !== request.current) return
        best = candidates[result.id]
        why = result.reason
      } catch {
        if (r !== request.current) return
        why = '模型暂不可用，已按本地规则推荐。' + why
      }
      think(false)
    }
    propose(best.plan, best.title, why)
  }
  function compareButton(label: string, missing: boolean) {
    if (!missing) return null
    if (compareAll) return <p role="status">{pending ? '正在核对交通，请稍候…' : '部分交通待确认'}</p>
    return (
      <button className="soft" onClick={() => compare(true)}>
        <ArrowLeftRight />
        {label}
      </button>
    )
  }
  function panels() {
    if (pre) return previewPanel(pre)
    if (view === 'day') return main
    if (view === 'overview')
      return (
        <div className="pad">
          <h2>{t.days.length} 天行程总览</h2>
          <p>
            {range(t)} · 约 ¥{all.reduce((n, s) => n + s.cost, 0)}/人，不含交通住宿
          </p>
          {compareButton(
            '查看全程地图与路线',
            all.some((s) => !!s.unknown),
          )}
          {all.map((s, j) => (
            <button key={j} className="tile" onClick={() => changeDay(j)}>
              {img(s.visits[0]?.key)}
              <div>
                <h3>
                  Day {j + 1} · {t.days[j].title}
                </h3>
                <p>{s.visits.map((a) => places[a.key].name).join(' → ')}</p>
              </div>
              <ChevronRight />
            </button>
          ))}
          <button className="soft" onClick={() => open('notes')}>
            <BookOpen />
            出行须知
          </button>
        </div>
      )
    if (view === 'routes')
      return (
        <div className="pad">
          <p>
            Day {i + 1} · {day.title}　已完成的地点保持不变
          </p>
          {compareButton(
            '比较全部路线的交通',
            day.routes.some(
              (r) =>
                r.id !== route.id && !blockage(t, i, p, flip(r.id), done) && calculate(flip(r.id)).unknown,
            ),
          )}
          {day.routes.map((r) => {
            const on = r.id === route.id,
              q = on ? p : flip(r.id),
              s = calculate(q),
              invalid = blockage(t, i, p, q, done)
            const lost = r.slots
              .filter((a) => p.picks?.[a.id] && !a.options.includes(p.picks[a.id]))
              .map((a) => a.label || a.id)
            return (
              <section key={r.id} className={'card ' + toggleClass(on)}>
                <div className="line">
                  <h3>{r.name}</h3>
                  {on && <em>当前路线</em>}
                </div>
                <p>{r.desc}</p>
                <strong>{s.visits.map((a) => places[a.key].name).join(' → ')}</strong>
                {summary(s)}
                <p>{status(s)}</p>
                {margin(s, true)}
                {!!lost.length && <small>需要重新选择 · {lost.join('、')}</small>}
                {invalid ? (
                  <div className="warn">{invalid}</div>
                ) : (
                  !on && (
                    <button
                      className="soft"
                      onClick={() =>
                        propose(
                          q,
                          r.name,
                          r.desc +
                            (lost.length ? ' ' + lost.join('、') + '原选择不适用，将暂用推荐项。' : ''),
                        )
                      }
                    >
                      预览路线
                      <ArrowRight />
                    </button>
                  )
                )}
              </section>
            )
          })}
        </div>
      )
    if (view === 'options' || near)
      return (
        <div className="pad">
          {near ? (
            <>
              <input
                type="search"
                placeholder="搜索本次旅行的地点、类型"
                value={search}
                onChange={(e) => {
                  filter(e.target.value)
                  showMore(10)
                }}
              />
              <label>
                插入位置
                <select value={insert} onChange={(e) => setInsert(+e.target.value)}>
                  {visits.map(
                    (s, j) =>
                      !s.done && (
                        <option key={s.id} value={j}>
                          {places[s.key].name} 之前
                        </option>
                      ),
                  )}
                  <option value={visits.length}>当天最后</option>
                </select>
              </label>
              <p>来自本次旅行的备选库 · 点地图标记定位</p>
            </>
          ) : (
            <TravelOverview
              trip={t}
              base={visits}
              options={options}
              index={sel}
              failed={legFailed}
              select={pick}
            />
          )}
          {extra.map((k, j) => {
            const pl = places[k],
              s = near ? null : options[j],
              edited = s?.visits.some((stop, n) => stop.mode !== visits[n]?.mode),
              on = !near && v.key === k
            return (
              <section id={'opt-' + k} key={k} className={'card ' + toggleClass(on || focus === k)}>
                <button className="tile bare" onClick={() => setFocus(k)}>
                  {img(k)}
                  <div>
                    <h3>
                      {near ? '' : String.fromCharCode(65 + j) + ' · '}
                      {pl.name}
                    </h3>
                    <p>
                      {pl.type} · {duration(s?.visits[sel]?.duration ?? pl.minutes)}{' '}
                      <span className="budgetLabel">预算 ¥{pl.price}/人</span>
                    </p>
                  </div>
                  <MapPin />
                </button>
                {s && (
                  <OptionTravel
                    trip={t}
                    base={visits}
                    visits={s.visits}
                    index={sel}
                    failed={legFailed}
                    change={(slot, mode) => editModes(k, { ...drafts[k], [slot]: mode })}
                    reset={() => editModes(k, {})}
                  />
                )}
                <PlaceInfo
                  geo={geo[k]}
                  place={pl}
                  visit={s?.visits[sel]}
                  date={new Date(dateFor(t, i))}
                  compact
                />
                {s && pl.tip.length > 60 ? (
                  <details className="optionNotes">
                    <summary>查看行程建议</summary>
                    <p>{pl.tip}</p>
                  </details>
                ) : (
                  <p>{pl.tip}</p>
                )}
                {s && margin(s, true)}
                {s?.conflicts.map((target) => (
                  <div className="warn" key={target.id}>
                    {places[target.key].name} 预计晚到 {target.late} 分钟
                  </div>
                ))}
                <div className="line">
                  <a target="_blank" rel="noreferrer" href={nav(geo[k], pl.name)}>
                    高德地图 ↗
                  </a>
                  {on && !edited && !p.pending?.includes(v.id) ? (
                    <em>当前选择</em>
                  ) : (
                    <button
                      className="soft"
                      onClick={() =>
                        near ? add(k) : propose(choose(k), on ? '调整交通方式' : '选择' + pl.name, pl.tip)
                      }
                    >
                      预览{near ? '加入' : on ? '交通调整' : '替换'}
                      <ArrowRight />
                    </button>
                  )}
                </div>
              </section>
            )
          })}
          {near && available.length > limit && (
            <button className="soft" onClick={() => showMore((n) => n + 10)}>
              查看更多地点（还剩 {available.length - limit} 个）
            </button>
          )}
          {!extra.length && <p>没有其他匹配的备选地点。</p>}
          {!near && (
            <button
              onClick={() =>
                savePlan(
                  { ...p, pending: [...new Set([...(p.pending || []), v.id])] },
                  '已标为待定，暂按当前地点估算',
                )
              }
            >
              稍后再定 · 暂按当前地点估算
            </button>
          )}
        </div>
      )
    if (view === 'leg') {
      const from = visits[sel - 1]
      return (
        <div className="pad">
          <h2>
            {places[from.key].name} → {places[v.key].name}
          </h2>
          <p>
            {modes[v.mode || 'walking']} ·{' '}
            {v.leg ? km(v.leg.meters) + ' · 约 ' + v.leg.minutes + ' 分钟' : '交通暂未确认'}
          </p>
          {v.leg?.queriedAt && (
            <p>
              查询于{' '}
              {new Date(v.leg.queriedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
            </p>
          )}
          {v.leg?.lines?.map((l, j) => (
            <p key={j}>
              <Bus /> {l}
            </p>
          ))}
          <p>高德路径规划估计，实际出发时请再核对路况与班次。可在地图查看本段路线。</p>
          <div className="actions">
            <button disabled={pending} onClick={() => retry(legId(from, v))}>
              <RefreshCw />
              刷新路线
            </button>
            {(Object.keys(modes) as (keyof typeof modes)[])
              .filter((m) => m !== v.mode)
              .map((mode) => (
                <button
                  key={mode}
                  onClick={() =>
                    propose(
                      { ...p, modes: { ...p.modes, [v.id]: mode } },
                      '改为' + modes[mode],
                      '重新估算这一段交通。',
                    )
                  }
                >
                  换成{modes[mode]}
                </button>
              ))}
            {geo[from.key] && geo[v.key] && (
              <a
                className="primary"
                target="_blank"
                rel="noreferrer"
                href={
                  'https://uri.amap.com/navigation?from=' +
                  geo[from.key].location +
                  '&to=' +
                  geo[v.key].location +
                  '&mode=' +
                  navigationMode[v.mode || 'walking'] +
                  '&coordinate=gaode&callnative=1'
                }
              >
                <Navigation />
                {v.mode === 'bicycling' ? '手机高德骑行' : '高德路线'}
              </a>
            )}
          </div>
        </div>
      )
    }
    if (view === 'detail') {
      const pl = places[v.key],
        g = geo[v.key]
      return (
        <div className="pad detail">
          {img(v.key)}
          <div className="line">
            <h2>{pl.name}</h2>
            <a className="soft" href={nav(g, pl.name)} target="_blank" rel="noreferrer">
              <Navigation />
              导航
            </a>
          </div>
          <p>
            {g?.address || t.city + ' · 地址待核实'} · {pl.type} · 计划预算 ¥{pl.price}/人
          </p>
          <PlaceInfo geo={g} place={pl} visit={v} date={new Date(dateFor(t, i))} />
          <strong>{pl.tip}</strong>
          {pl.reminder && <div className="warn">{pl.reminder}</div>}
          {!v.done && (
            <>
              <div className="actions">
                {v.options.length > 1 && (
                  <button disabled={v.lock} onClick={() => open('options', '', sel)}>
                    <ArrowRightLeft />
                    更换地点
                  </button>
                )}
                {!v.required && (
                  <button
                    onClick={() =>
                      savePlan({ ...p, locked: toggle(p.locked, v.id) }, v.lock ? '已取消锁定' : '已锁定地点')
                    }
                  >
                    {v.lock ? <LockKeyholeOpen /> : <LockKeyhole />}
                    {v.lock ? '解锁' : '锁定'}
                  </button>
                )}
                <button
                  disabled={v.lock || visits.length === 1}
                  onClick={() =>
                    propose({ ...p, skip: [...(p.skip || []), v.id] }, '跳过' + pl.name, '将直接衔接下一站。')
                  }
                >
                  跳过
                </button>
              </div>
              <div className="card">
                <h3>停留时间</h3>
                <div className="line">
                  <button onClick={() => setMins(Math.max(5, mins - 15))}>
                    <Minus />
                  </button>
                  <b>{duration(mins)}</b>
                  <button onClick={() => setMins(Math.min(720, mins + 15))}>
                    <Plus />
                  </button>
                </div>
                {mins !== v.duration && (
                  <button
                    className="soft"
                    onClick={() =>
                      propose(
                        { ...p, lengths: { ...p.lengths, [v.id + ':' + v.key]: mins } },
                        '停留 ' + duration(mins),
                        '原计划停留 ' + duration(v.duration),
                      )
                    }
                  >
                    查看变化
                    <ArrowRight />
                  </button>
                )}
              </div>
              {sel === done.length && (
                <div className="card">
                  <h3>实际旅行进度</h3>
                  <label>
                    离开时间
                    <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
                  </label>
                  <button
                    className="primary"
                    disabled={!time || parseTime(time) < (done.at(-1)?.end || 0)}
                    onClick={() => {
                      const end = parseTime(time)
                      propose(p, '完成' + pl.name, '从 ' + time + ' 开始计算后续安排。', [
                        ...done,
                        { ...v, leg: undefined, begin: Math.min(v.begin, end), end, done: true },
                      ])
                    }}
                  >
                    <CheckCircle2 />
                    已游玩结束，调整后续
                  </button>
                </div>
              )}
            </>
          )}
          <p className="caption">
            {g ? '地点和照片 · 高德地图 ' + g.name : '地点暂未核实'}
            <br />
            预算、时长与游览建议来自旅行计划，仅作估算。
          </p>
          {pl.source && (
            <a href={pl.source} target="_blank" rel="noreferrer">
              查看调研来源 ↗
            </a>
          )}
        </div>
      )
    }

    if (view === 'edit')
      return (
        <div className="pad">
          {!done.length && (
            <div className="card">
              <label>
                出发时间
                <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
              </label>
              <button
                className="soft"
                disabled={!time}
                onClick={() =>
                  propose({ ...p, start: parseTime(time) }, time + ' 出发', '重新计算当天各站时间。')
                }
              >
                调整出发时间
              </button>
            </div>
          )}
          <p>调整未完成的地点顺序，已锁定的站点不能移动。</p>
          {visits.map((s, j) => (
            <div key={s.id} className="line card">
              <h3>
                {j + 1}. {places[s.key].name}
              </h3>
              <div className="actions">
                <button
                  title="上移"
                  disabled={j <= done.length || s.lock || visits[j - 1]?.lock}
                  onClick={() => move(j, j - 1)}
                >
                  <ArrowUp />
                </button>
                <button
                  title="下移"
                  disabled={s.done || s.lock || j === visits.length - 1 || visits[j + 1]?.lock}
                  onClick={() => move(j, j + 1)}
                >
                  <ArrowDown />
                </button>
              </div>
            </div>
          ))}
          <button onClick={() => open('near')}>
            <Plus />
            加入地点
          </button>
        </div>
      )
    if (view === 'smart')
      return (
        <div className="pad">
          <div className="smart">
            <Sparkles />
            <h2>接下来，想怎么走？</h2>
            <p>
              {initial.ai
                ? '云端建议 · 将发送需求和候选摘要，采用前可预览'
                : '本地建议 · 根据已有路线、停留时间和高德交通估算推荐'}
            </p>
          </div>
          {['少走一点路', '节省时间', '降低预算'].map((msg, j) => (
            <button key={msg} className="tile" disabled={thinking || !!intent} onClick={() => ask(msg)}>
              {[<Footprints />, <Clock3 />, <Wallet />][j]}
              <b>{msg}</b>
              <div className="spacer" />
              <ChevronRight />
            </button>
          ))}
          {initial.ai && (
            <>
              <textarea
                value={text}
                maxLength={300}
                onChange={(e) => input(e.target.value)}
                placeholder="说说你现在的想法…"
              />
              <button
                className="primary"
                disabled={!text.trim() || thinking || !!intent}
                onClick={() => ask(text)}
              >
                <Sparkles />
                给我一个建议
              </button>
            </>
          )}
          {(thinking || intent) && (
            <p role="status">{thinking ? '正在生成建议…' : '正在核对候选路线的交通…'}</p>
          )}
          <div className="actions">
            <button onClick={() => open('edit')}>
              <Timer />
              调整时间和顺序
            </button>
            <button onClick={() => open('routes')}>
              <Route />
              比较路线
            </button>
          </div>
          <button onClick={() => open('near')}>
            <Compass />
            看看附近备选
          </button>
        </div>
      )
    if (view === 'trips')
      return (
        <div className="pad">
          <input
            type="search"
            value={search}
            placeholder="搜索旅行或城市"
            onChange={(e) => filter(e.target.value)}
          />
          <label>
            显示已归档
            <input type="checkbox" checked={shown} onChange={() => setShown(!shown)} />
          </label>
          {items.map(
            ({ trip: x, user }, j) =>
              (shown || !user.archived) &&
              x.title.concat(x.city).includes(search) && (
                <button
                  key={x.id}
                  className={'tile tripTile ' + toggleClass(t.id === x.id)}
                  onClick={() => {
                    select(j)
                    open('day')
                  }}
                >
                  <div>
                    <h3>
                      {x.title}
                      {user.archived ? ' · 已归档' : ''}
                    </h3>
                    <p>
                      {range(x)} · {x.days.length} 天 · {x.people} 人
                    </p>
                  </div>
                  <ChevronRight />
                </button>
              ),
          )}
          <button
            onClick={() => save({ ...u, archived: !u.archived }, u.archived ? '已恢复' : '已归档', 'trips')}
          >
            <Archive />
            {u.archived ? '恢复' : '归档'}当前旅行
          </button>
        </div>
      )
    if (view === 'plans')
      return (
        <div className="pad">
          <div className="card">
            <h3>保存当前整趟行程</h3>
            <p>保留各天的选择。实际出行进度由所有方案共享。</p>
            <input
              maxLength={28}
              placeholder="例如，晴天轻松版"
              value={saveName}
              onChange={(e) => name(e.target.value)}
            />
            <button
              className="primary"
              disabled={!saveName.trim() || busy || u.saved.some((s) => s.name === saveName.trim())}
              onClick={() => {
                save(
                  { ...u, saved: [...u.saved, { name: saveName.trim(), plans: u.plans }] },
                  '已另存为新方案',
                  'plans',
                )
                name('')
              }}
            >
              <Save />
              另存方案
            </button>
          </div>
          {[{ name: '原始推荐', plans: {} as User['plans'] }, ...u.saved].map((a, j) => {
            const lock = t.days.some((_, n) =>
              blockage(t, n, u.plans[n] || {}, a.plans[n] || {}, u.progress[n] || []),
            )
            return (
              <section className="card" key={j}>
                <h3>{a.name}</h3>
                {t.days.map((d, n) => (
                  <p key={n}>
                    Day {n + 1} · {routeFor(d, a.plans[n] || {}).name}
                    <br />
                    {stops(t, n, a.plans[n] || {}, u.progress[n] || [])
                      .map((s) => places[s.key].name)
                      .join(' → ')}
                  </p>
                ))}
                {lock && <p>存在已锁定地点，请先解锁。</p>}
                <div className="line">
                  <button
                    disabled={busy || lock}
                    className="soft"
                    onClick={() => save({ ...u, plans: a.plans }, '已使用' + a.name)}
                  >
                    <RotateCcw />
                    使用方案
                  </button>
                  {j > 0 && (
                    <button
                      title="删除方案"
                      onClick={() =>
                        save({ ...u, saved: u.saved.filter((b) => a !== b) }, '已删除，可撤销', 'plans')
                      }
                    >
                      <Trash2 />
                    </button>
                  )}
                </div>
              </section>
            )
          })}
        </div>
      )
    return (
      <div className="pad">
        <h2>{t.title}</h2>
        <p>
          {range(t)} · {t.people} 人 · 计划版本 {t.version}
        </p>
        {t.notes.map((s, k) => (
          <p key={k}>{s}</p>
        ))}
        <h3>出发前确认</h3>
        {all.flatMap((s, j) =>
          s.visits.map((a) => {
            const k = j + a.key
            return (
              places[a.key].reminder && (
                <label className="tile" key={j + a.id}>
                  <div>
                    <b>
                      Day {j + 1} · {places[a.key].name}
                    </b>
                    <p>{places[a.key].reminder}</p>
                  </div>
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={!!u.checked?.includes(k)}
                    onChange={() => save({ ...u, checked: toggle(u.checked, k) }, '确认状态已更新', 'notes')}
                  />
                </label>
              )
            )
          }),
        )}
        <p>地点和图片由高德地图提供。实时天气仅供参考，具体开放和预约政策请以场馆公告为准。</p>
      </div>
    )
  }
  const home = view === 'day' || view === 'overview'
  return (
    <>
      {header}
      <main className={home ? '' : 'subview'}>
        <aside>
          {home ? (
            hero
          ) : (
            <div className="panelHead">
              <button title="返回" onClick={back}>
                <ChevronLeft />
              </button>
              <h2>{titles[view]}</h2>
              {!['trips', 'notes', 'plans'].includes(view) && <small>Day {i + 1}</small>}
            </div>
          )}
          <div className="scroll" ref={scroller}>
            {hasIssue && (
              <button className="warn" onClick={() => retry()}>
                <RefreshCw />
                部分地点或交通待核实 · 仅重试失败项
              </button>
            )}
            <div key={view + i} className="page">
              {panels()}
            </div>
          </div>
        </aside>
        <Atlas
          token={initial.js}
          failedPoints={hasIssue}
          {...{ t, geo, focus, extra, near, full, weather, pick, fitId, notice }}
          days={view === 'overview' && (compareAll || all.every((s) => !s.unknown)) ? all : [actual]}
          highlight={view === 'leg' ? sel : -1}
          preview={!!pre}
          toggle={() => expand(!full)}
          toggleNear={() => open(near ? 'day' : 'near')}
        />
      </main>
      {toast && (
        <div role="status" className="toast">
          {toast}
        </div>
      )}
    </>
  )
}
const root = createRoot(document.getElementById('root')!)
get('trips')
  .then((d) => root.render(<App initial={d} />))
  .catch(() => root.render(<p>旅行服务未连接，请启动本地服务并刷新。</p>))
