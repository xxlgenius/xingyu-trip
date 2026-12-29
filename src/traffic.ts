import { legId } from './model.ts'
import type { Schedule, Trip, Visit, Leg } from './model.ts'

export type Segment = { a: Visit; b: Visit; priority: number }
export type Demand = { ids: Set<string>; routes: Map<string, Segment> }

// Ordered by the first unfinished segment, then the selected preview, then the rest.
export function demand(
  t: Trip,
  current: Schedule,
  preview?: Schedule,
  compare: Schedule[] = [],
  extra: string[] = [],
): Demand {
  const ids = new Set<string>()
  const routes = new Map<string, Segment>()
  const point = (key: string) => ids.add(t.places[key].poi)
  function add(s: Schedule, priority: number) {
    const next = s.visits.findIndex((v) => !v.done)
    if (next > 0) point(s.visits[next - 1].key)
    s.visits.forEach((b, j) => {
      if (b.done) return
      point(b.key)
      if (!j) return
      const a = s.visits[j - 1],
        id = legId(a, b)
      const rank = priority === 2 && j === Math.max(1, next) ? 0 : priority
      if (!routes.has(id)) routes.set(id, { a, b, priority: rank })
    })
    s.visits.filter((v) => v.done).forEach((v) => point(v.key))
  }
  add(current, 2)
  if (preview) add(preview, 1)
  compare.forEach((s) => add(s, 3))
  extra.forEach(point)
  return { ids, routes }
}

export const staleAfter = 5 * 60_000
// An arrival target absorbs earlier slack. Only recheck the approach since the last
// completed stop or confirmed on-time target. Never repeat the same check on a timer.
export function riskChecks(s: Schedule, now: number, day: number, checked: Set<string>) {
  const checks = new Map<string, string>()
  let approach: string[] = []
  s.visits.forEach((v, j) => {
    if (v.done) {
      approach = []
      return
    }
    if (v.uncertain) return
    if (
      j &&
      (v.mode === 'driving' || v.mode === 'transit') &&
      v.leg?.queriedAt &&
      now - v.leg.queriedAt >= staleAfter
    )
      approach.push(legId(s.visits[j - 1], v))
    if (v.slack == null) return
    if (v.slack < 15) {
      for (const id of approach) {
        const check = [day, v.id, v.at, id].join('/')
        if (!checked.has(check)) checks.set(id, check)
      }
    }
    if (v.slack >= 0) approach = []
  })
  return checks
}

export function unresolved(
  needs: Demand,
  places: Record<string, unknown>,
  legs: Record<string, Leg | null>,
  t: Trip,
) {
  let pending = false,
    failed = false
  for (const id of needs.ids) {
    if (!(id in places)) pending = true
    if (places[id] === null) failed = true
  }
  for (const [id, { a, b }] of needs.routes) {
    if (legs[id] === null) failed = true
    if (!(id in legs) && places[t.places[a.key].poi] && places[t.places[b.key].poi]) pending = true
  }
  return { pending, failed }
}
