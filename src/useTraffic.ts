import { useEffect, useRef, useState } from 'react'
import { dateFor } from './model'
import type { Trip, Geo, Leg, Schedule } from './model'
import { riskChecks, unresolved } from './traffic'
import type { Demand } from './traffic'

type Display = {
  points: Record<string, Geo | null>
  legs: Record<string, Leg | null>
  weather?: { weather: string; reporttime: string; temperature: string } | null
  checked: Set<string>
}
export type Session = Map<string, Display>
type Job = { controller: AbortController; ids?: string[]; finished?: boolean }

async function query(url: string, signal: AbortSignal) {
  const res = await fetch('/api/' + url, { signal })
  if (!res.ok) throw Error('高德服务暂不可用')
  return res.json()
}

export function useDisplay(t: Trip, session: Session) {
  const [data, set] = useState<Display>(
    () => session.get(t.id) || { points: {}, legs: {}, checked: new Set() },
  )
  useEffect(() => {
    session.set(t.id, data)
  }, [data, session, t.id])
  const geo: Record<string, Geo> = {}
  for (const [key, place] of Object.entries(t.places)) {
    const g = data.points[place.poi]
    if (g) geo[key] = g
  }
  return { data, set, geo }
}

export function useRequests(
  t: Trip,
  day: number,
  display: ReturnType<typeof useDisplay>,
  needs: Demand,
  active: Schedule,
  defer: boolean,
) {
  const { data, set, geo } = display
  const { points, legs, checked } = data
  const jobs = useRef(new Map<string, Job>()).current
  const [, tick] = useState(0)
  const today = new Date(dateFor(t, day)).toDateString() === new Date().toDateString()
  const checks = today ? riskChecks(active, Date.now(), day, checked) : new Map<string, string>()
  const state = unresolved(needs, points, legs, t)
  useEffect(() => {
    const wake = () => {
      if (!document.hidden) tick((n) => n + 1)
    }
    window.addEventListener('focus', wake)
    document.addEventListener('visibilitychange', wake)
    const timer = setInterval(wake, 60_000)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', wake)
      document.removeEventListener('visibilitychange', wake)
      jobs.forEach((job) => job.controller.abort())
      jobs.clear()
    }
  }, [jobs])

  // Reconcile on render. Keep overlapping requests alive when a panel changes.
  useEffect(() => {
    const waiting = new Set<string>()
    for (const [key, job] of jobs) {
      if (job.finished) {
        const applied = job.ids
          ? job.ids.every((id) => id in points)
          : key === 'weather'
            ? data.weather !== undefined
            : key in legs
        if (applied) {
          jobs.delete(key)
          continue
        }
      }
      const keep = job.ids
        ? job.ids.some((id) => needs.ids.has(id))
        : key === 'weather'
          ? today
          : needs.routes.has(key)
      if (!keep) {
        job.controller.abort()
        jobs.delete(key)
      } else job.ids?.forEach((id) => waiting.add(id))
    }
    if (document.hidden) return
    if (checks.size) {
      set((old) => {
        const legs = { ...old.legs },
          checked = new Set(old.checked)
        for (const [id, check] of checks) {
          delete legs[id]
          checked.add(check)
        }
        return { ...old, legs, checked }
      })
    }
    function start(key: string, url: string, apply: (result: any) => void, ids?: string[], delay = 0) {
      if (jobs.has(key)) return
      const controller = new AbortController(),
        { signal } = controller
      const job: Job = { controller, ids }
      jobs.set(key, job)
      const timer = setTimeout(async () => {
        const result = await query(url, signal).catch(() => null)
        if (signal.aborted) return
        job.finished = true
        apply(result)
      }, delay)
      signal.addEventListener('abort', () => clearTimeout(timer), { once: true })
    }
    // Keep browser connections free for previews, cancellation and saving the trip.
    let poiSlots = 2,
      routeSlots = 3
    for (const [key, job] of jobs) {
      if (job.ids) poiSlots--
      else if (key !== 'weather') routeSlots--
    }
    const missing = [...needs.ids].filter((id) => !(id in points) && !waiting.has(id))
    for (let n = 0; n < missing.length && poiSlots > 0; n += 10, poiSlots--) {
      const ids = missing.slice(n, n + 10)
      const batch = ids.join('|')
      start(
        'poi/' + batch,
        'poi?id=' + encodeURIComponent(batch) + '&priority=' + (n ? 3 : 0),
        (result) => {
          const update = Object.fromEntries(ids.map((id) => [id, result?.[id] ?? null]))
          set((old) => ({ ...old, points: { ...old.points, ...update } }))
        },
        ids,
        defer ? 300 : 0,
      )
    }
    for (const [id, { a, b, priority }] of [...needs.routes].sort((a, b) => a[1].priority - b[1].priority)) {
      const from = geo[a.key],
        to = geo[b.key]
      if (routeSlots <= 0) break
      if (!from || !to || id in legs || jobs.has(id)) continue
      routeSlots--
      const params = new URLSearchParams({
        city1: from.city,
        city2: to.city,
        origin: from.location,
        destination: to.location,
        mode: b.mode || 'walking',
        priority: String(priority),
      })
      start(
        id,
        'route?' + params,
        (result) => {
          const leg = result ? { ...result, queriedAt: Date.now() } : null
          set((old) => ({ ...old, legs: { ...old.legs, [id]: leg } }))
        },
        undefined,
        (priority === 1 || priority === 3) && defer ? 350 : 0,
      )
    }
    if (today && data.weather === undefined)
      start('weather', 'weather?city=' + t.adcode, (weather) => set((old) => ({ ...old, weather })))
  })

  function retry(segment?: string) {
    set((old) => {
      const points = { ...old.points },
        legs = { ...old.legs }
      const pair = segment && needs.routes.get(segment)
      const pois = pair ? [t.places[pair.a.key].poi, t.places[pair.b.key].poi] : needs.ids
      for (const id of pois) if (points[id] === null) delete points[id]
      for (const id of needs.routes.keys()) if (segment ? id === segment : legs[id] === null) delete legs[id]
      return { ...old, points, legs }
    })
  }
  return {
    pending: state.pending || checks.size > 0,
    hasIssue: state.failed,
    weather: today ? data.weather : undefined,
    retry,
  }
}
