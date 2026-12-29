import { useEffect, useRef, useState } from 'react'
import {
  Plus,
  Minus,
  LocateFixed,
  Scan,
  Maximize,
  Minimize,
  Map as MapIcon,
  Layers,
  Route,
  Compass,
  CloudSun,
  Sun,
  CloudRain,
  Cloud,
} from 'lucide-react'
import type { Geo, Schedule, Trip } from './model'
declare global {
  interface Window {
    AMap: any
    _AMapSecurityConfig: any
  }
}
let loader: Promise<any> | null
function sdk(key: string) {
  if (!loader)
    loader = new Promise((ok, no) => {
      window._AMapSecurityConfig = { serviceHost: location.origin + '/_AMapService' }
      const s = document.createElement('script')
      s.src = 'https://webapi.amap.com/maps?v=2.0&key=' + encodeURIComponent(key)
      s.onload = () => (window.AMap?.Map ? ok(window.AMap) : no())
      s.onerror = no
      document.head.append(s)
    })
  return loader
}
export const nav = (g: Geo | undefined, n: string) =>
  g
    ? 'https://uri.amap.com/marker?position=' +
      g.location +
      '&name=' +
      encodeURIComponent(n) +
      '&src=xingyu&coordinate=gaode&callnative=1'
    : 'https://uri.amap.com/search?keyword=' + encodeURIComponent(n)
type Props = {
  failedPoints: boolean
  token: string
  t: Trip
  geo: Record<string, Geo>
  days: Schedule[]
  focus: string
  highlight: number
  extra: string[]
  near: boolean
  full: boolean
  weather: any
  preview: boolean
  pick: (key: string) => void
  fitId: number
  toggle: () => void
  toggleNear: () => void
  notice: (s: string) => void
}
export default function Atlas({
  failedPoints,
  token,
  t,
  geo,
  days,
  focus,
  highlight,
  extra,
  near,
  full,
  weather,
  preview,
  pick,
  fitId,
  toggle,
  toggleNear,
  notice,
}: Props) {
  const div = useRef<HTMLDivElement>(null),
    [map, init] = useState<any>(),
    [failed, setFailed] = useState(false),
    [base, setBase] = useState(false)
  const pickRef = useRef(pick)
  pickRef.current = pick
  const sat = useRef<any>(null),
    marker = useRef<any>(null),
    fit = useRef(() => {}),
    markers = useRef<any[]>([])
  useEffect(() => {
    // Run map destruction after marker cleanup on trip changes.
    let active = true,
      m: any
    const timer = setTimeout(() => {
      if (!m) setFailed(true)
    }, 13000)
    sdk(token)
      .then((A) => {
        if (!active) return
        m = new A.Map(div.current, {
          viewMode: '2D',
          zoom: 13,
          center: [120.144, 30.244],
          resizeEnable: true,
          mapStyle: 'amap://styles/normal',
          showIndoorMap: false,
          showBuildingBlock: false,
        })
        setFailed(false)
        init(m)
      })
      .catch(() => setFailed(true))
    return () => {
      active = false
      clearTimeout(timer)
      queueMicrotask(() => m?.destroy())
    }
  }, [])
  const positions = days.flatMap((d) => d.visits.map((s) => s.key)),
    keys = [...new Set([...positions, ...extra])].filter((k) => geo[k])
  const layout = JSON.stringify([
    keys,
    days.map((d) => d.visits.map((v) => [v.key, v.done, v.leg?.queriedAt, v.leg?.path.length])),
    extra,
    highlight,
    preview,
    t.id,
  ])
  useEffect(() => {
    if (!map) return
    const resize = new ResizeObserver(() => {
      map.resize?.()
      requestAnimationFrame(() => fit.current())
    })
    resize.observe(div.current!)
    return () => resize.disconnect()
  }, [map])
  useEffect(() => {
    if (!map || !keys.length) return
    const A = window.AMap,
      overlays: any[] = [],
      selected: any[] = []
    const pos = (k: string) => geo[k].location.split(',').map(Number)
    days.forEach((d, di) =>
      d.visits.forEach((v, j) => {
        if (v.done && !v.leg) return
        if (!j || !geo[v.key] || !geo[d.visits[j - 1].key]) return
        const path = v.leg?.path?.length ? v.leg.path : [pos(d.visits[j - 1].key), pos(v.key)]
        const dim = highlight >= 0 && j !== highlight
        const color =
          days.length > 1
            ? ['#098362', '#5667bf', '#cf782d'][di % 3]
            : preview
              ? '#5f61c9'
              : v.leg?.mode === 'transit'
                ? '#995fa7'
                : v.leg?.mode === 'driving'
                  ? '#4774bb'
                  : v.leg?.mode === 'bicycling'
                    ? '#b56418'
                    : '#088665'
        const l = new A.Polyline({
          path,
          strokeWeight: dim ? 4 : 7,
          strokeColor: color,
          strokeOpacity: dim ? 0.3 : 1,
          isOutline: true,
          borderWeight: 2,
          outlineColor: '#fff',
          lineJoin: 'round',
          lineCap: 'round',
          strokeStyle: v.leg?.path.length ? 'solid' : 'dashed',
          showDir: !!v.leg?.path.length,
          zIndex: dim ? 13 : 16,
        })
        l.on('click', () => pickRef.current(v.key))
        overlays.push(l)
        if (j === highlight) selected.push(l)
      }),
    )
    markers.current = keys.map((k) => {
      const index = positions.indexOf(k),
        alt = index < 0
      const el = document.createElement('button')
      el.className = 'pin' + (alt ? ' alt' : '') + (focus === k ? ' hot' : '')
      el.title = t.places[k].name
      const dot = document.createElement('b'),
        name = document.createElement('span')
      dot.textContent =
        !near && extra.includes(k)
          ? String.fromCharCode(65 + extra.indexOf(k))
          : alt
            ? '+'
            : String(index + 1)
      name.textContent = t.places[k].name.split('（')[0]
      el.append(dot, name)
      const pin = new A.Marker({
        position: pos(k),
        offset: new A.Pixel(-16, -16),
        content: el,
        zIndex: k === focus ? 320 : alt ? 110 : 160,
      })
      pin.on('click', () => pickRef.current(k))
      overlays.push(pin)
      return { pin, el, k, alt }
    })
    map.add(overlays)
    // Keep small-screen labels away from pins and previously placed names.
    function arrange() {
      const w = div.current?.clientWidth || 800,
        h = div.current?.clientHeight || 700
      const compact = w <= 600
      const rects = markers.current.map(({ pin }) => {
        const { x, y } = map.lngLatToContainer(pin.getPosition())
        return [x - 15, y - 15, x + 15, y + 15]
      })
      markers.current.forEach(({ pin, el, alt }) => {
        const { x, y } = map.lngLatToContainer(pin.getPosition())
        const label = el.querySelector('span'),
          lw = label.offsetWidth || 70,
          lh = label.offsetHeight || 24
        const gap = compact ? 17 : 21
        const offsets = [
          [0, -gap - lh / 2],
          [x > w / 2 ? -1 : 1, 0],
          [x > w / 2 ? 1 : -1, 0],
          [0, gap + lh / 2],
        ]
        label.style.visibility = 'hidden'
        if (near && alt && !el.classList.contains('hot')) return
        for (const [sign, dy] of offsets) {
          const dx = sign * (lw / 2 + gap),
            l = x + dx - lw / 2,
            u = y + dy - lh / 2,
            r = l + lw,
            b = u + lh
          if (
            l < 3 ||
            r > w - 3 ||
            u < 2 ||
            b > h - 4 ||
            rects.some(([a, b1, c, d]) => r + 2 > a && l < c + 2 && b + 2 > b1 && u < d + 2)
          )
            continue
          rects.push([l, u, r, b])
          label.style.left = 'calc(50% + ' + dx + 'px)'
          label.style.top = 'calc(50% + ' + (dy - lh / 2) + 'px)'
          label.style.visibility = 'visible'
          break
        }
      })
    }
    map.on('moveend', arrange)
    map.on('zoomend', arrange)
    fit.current = () => {
      const w = div.current?.clientWidth || 800,
        h = div.current?.clientHeight || 700
      const pad = h < 380 ? [64, 48, 36, 40] : w < 600 ? [102, 90, 72, 66] : [115, 115, 90, 110]
      map.setFitView(selected.length ? selected : overlays, true, pad, h < 350 ? 15 : 16)
    }
    let id = requestAnimationFrame(() => {
      fit.current()
      arrange()
    })
    return () => {
      cancelAnimationFrame(id)
      map.off('moveend', arrange)
      map.off('zoomend', arrange)
      map.remove(overlays)
      fit.current = () => {}
    }
  }, [map, layout, fitId])
  useEffect(() => {
    if (!map) return
    const pos = geo[focus]?.location.split(',').map(Number)
    markers.current.forEach(({ pin, el, k, alt }) => {
      el.classList.toggle('hot', k === focus)
      pin.setzIndex(k === focus ? 320 : alt ? 110 : 160)
    })
    if (pos && highlight < 0) {
      const tick = requestAnimationFrame(() => map.panTo(pos))
      return () => cancelAnimationFrame(tick)
    }
  }, [map, focus])
  function locate() {
    if (!navigator.geolocation) return notice('当前设备无法定位')
    navigator.geolocation.getCurrentPosition(
      (p) => {
        window.AMap.convertFrom([p.coords.longitude, p.coords.latitude], 'gps', (_: string, r: any) => {
          if (!r?.locations?.length) return notice('定位转换失败')
          if (marker.current) map.remove(marker.current)
          marker.current = new window.AMap.Marker({
            position: r.locations[0],
            content: '<div class="user-location"></div>',
            offset: new window.AMap.Pixel(-8, -8),
          })
          map.add(marker.current)
          map.setZoomAndCenter(16, r.locations[0])
        })
      },
      () => notice('无法定位，请检查浏览器定位权限'),
      { timeout: 8000 },
    )
  }
  const W = weather?.weather?.includes('雨')
    ? CloudRain
    : weather?.weather === '晴'
      ? Sun
      : weather?.weather === '阴'
        ? Cloud
        : CloudSun
  return (
    <section className={'atlas ' + (full ? 'full' : '')} aria-label="高德地图">
      <div className="map" ref={div} />
      {(!map || !keys.length) && (
        <div className="maploading">
          <MapIcon />
          {failed
            ? '地图加载失败，请刷新重试'
            : !keys.length
              ? failedPoints
                ? '地点位置暂不可用，请在行程中重试'
                : '正在获取地点位置'
              : '正在打开高德地图'}
        </div>
      )}
      <div className="layers float">
        <button
          className={!near ? 'sel' : ''}
          onClick={() => {
            if (near) toggleNear()
            else fit.current()
          }}
        >
          <Route />
          {days.length > 1 ? '全程' : preview ? '预览' : '今日'}路线
        </button>
        <button className={near ? 'sel' : ''} onClick={toggleNear}>
          <Compass />
          附近备选
        </button>
      </div>
      {weather?.weather && (
        <button
          className="float weather"
          onClick={() => notice(t.city + '实况 · ' + weather.reporttime + ' 更新，非行程日预报')}
        >
          <W />
          {t.city} · {weather.weather} {weather.temperature}°
        </button>
      )}
      <div className="maptools">
        <div className="float">
          <button title={full ? '退出全屏' : '全屏地图'} onClick={toggle}>
            {full ? <Minimize /> : <Maximize />}
          </button>
          <button
            title="切换卫星地图"
            onClick={() => {
              if (!map) return
              sat.current ??= new window.AMap.TileLayer.Satellite()
              base ? map.remove(sat.current) : map.add(sat.current)
              setBase(!base)
            }}
          >
            <Layers />
          </button>
        </div>
        <div className="float">
          <button title="回到路线" onClick={() => fit.current()}>
            <Scan />
          </button>
          <button title="定位我" onClick={() => map && locate()}>
            <LocateFixed />
          </button>
        </div>
        <div className="float">
          <button title="放大" onClick={() => map?.zoomIn()}>
            <Plus />
          </button>
          <button title="缩小" onClick={() => map?.zoomOut()}>
            <Minus />
          </button>
        </div>
      </div>
      {days.some((d) => d.unknown > 0) && <span className="hint float">虚线为示意 · 交通待确认</span>}
    </section>
  )
}
