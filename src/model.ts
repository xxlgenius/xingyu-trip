import { z } from 'zod'
import type { BusinessInfo } from './poi.ts'
const id = z
  .string()
  .regex(/^[a-zA-Z0-9_-]{1,60}$/)
  .refine((s) => !(s in Object.prototype))
const str = z.string().trim().min(1).max(120)
const minute = z.number().int().min(0).max(1439)
export const travelMode = z.enum(['walking', 'bicycling', 'driving', 'transit'])
export type Mode = z.infer<typeof travelMode>
const slot = z.object({
  id,
  options: z.array(id).min(1).max(10),
  at: minute.optional(),
  label: str.optional(),
  mode: travelMode.optional(),
  required: z.boolean().optional(),
})
const route = z.object({ id, name: str, desc: str, slots: z.array(slot).min(1).max(20) })
const day = z.object({ title: str, start: minute, routes: z.array(route).min(1).max(6) })
const place = z.object({
  name: str,
  poi: z.string().regex(/^[A-Za-z0-9]{6,18}$/),
  type: str,
  minutes: z.number().int().min(5).max(720),
  price: z.number().min(0).max(100000),
  tip: z.string().max(500),
  photo: z.number().int().min(0).max(2).optional(),
  source: z.url({ protocol: /^https?$/ }).optional(),
  reminder: str.optional(),
})
const unique = (keys: string[]) => keys.length === new Set(keys).size
export const schema = z
  .object({
    id,
    version: z.number().int().positive(),
    title: str,
    city: str,
    adcode: z.string().regex(/^\d{6}$/),
    date: z.iso.date(),
    people: z.number().int().positive().max(100),
    places: z.record(id, place),
    days: z.array(day).min(1).max(30),
    notes: z.array(str).max(40),
  })
  .refine(
    (t) =>
      Object.keys(t.places).length <= 100 &&
      t.days.every(
        (d) =>
          unique(d.routes.map((r) => r.id)) &&
          d.routes.every(
            (r) =>
              unique(r.slots.map((s) => s.id)) &&
              r.slots.every((s) => unique(s.options) && s.options.every((k) => Object.hasOwn(t.places, k))),
          ),
      ),
    '地点引用、数量或 ID 重复，请检查',
  )
export type Trip = z.infer<typeof schema>
export type Day = Trip['days'][number]
export type Slot = z.infer<typeof slot>
export type Place = z.infer<typeof place>
export type Geo = BusinessInfo & {
  city: string
  address: string
  location: string
  photos: string[]
  name: string
}
export type Leg = {
  queriedAt?: number
  walking?: number
  lines?: string[]
  meters: number
  minutes: number
  path: number[][]
  mode: string
}
export type Stop = Slot & { key: string; duration: number; lock: boolean }
export type Visit = Stop & {
  begin: number
  end: number
  done: boolean
  leg?: Leg
  late: number
  slack?: number
  uncertain?: boolean
}
export type Plan = {
  route?: string
  picks?: Record<string, string>
  lengths?: Record<string, number>
  modes?: Record<string, Mode>
  extras?: Slot[]
  skip?: string[]
  locked?: string[]
  order?: string[]
  start?: number
  pending?: string[]
}
export type Plans = Record<number, Plan>
export type User = {
  plans: Plans
  progress: Record<number, Visit[]>
  saved: { name: string; plans: Plans }[]
  archived?: boolean
  checked?: string[]
}
export const fresh = (): User => ({ plans: {}, progress: {}, saved: [] })
export function initialTripIndex(
  items: { trip: { id: string }; user: { archived?: boolean } }[],
  lastActive: string | null,
) {
  const open = items.filter((item) => !item.user.archived)
  if (!open.length) return -1
  const preferred = open.find((item) => item.trip.id === lastActive) ?? open[0]
  return preferred ? items.indexOf(preferred) : 0
}
export const clock = (m: number) =>
  (m >= 1440 ? '次日 ' : '') +
  [Math.floor(m / 60) % 24, m % 60].map((n) => String(n).padStart(2, '0')).join(':')
export const parseTime = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3))
export const duration = (m: number) =>
  m < 60 ? m + ' 分钟' : m % 60 === 0 ? m / 60 + ' 小时' : Math.floor(m / 60) + ' 小时 ' + (m % 60) + ' 分'
export const dateFor = (t: Trip, i: number) => new Date(t.date + 'T12:00:00').getTime() + i * 86400000
export function routeFor(d: Day, p: Plan) {
  return d.routes.find((r) => r.id === p.route) || d.routes[0]
}
export function stops(t: Trip, i: number, p: Plan, done: Visit[]): Stop[] {
  const route = routeFor(t.days[i], p)
  let items = [...route.slots, ...(p.extras || [])].filter(
    (s) =>
      !done.some((a) => a.id === s.id) && (!p.skip?.includes(s.id) || s.required) && t.places[s.options[0]],
  )
  if (p.order) {
    const order = p.order
    items.sort((a, b) => (order.indexOf(a.id) + 1 || 999) - (order.indexOf(b.id) + 1 || 999))
  }
  return [
    ...done,
    ...items.map((s) => {
      const pick = p.picks?.[s.id] || '',
        key = s.options.includes(pick) ? pick : s.options[0]
      return {
        ...s,
        key,
        duration: p.lengths?.[s.id + ':' + key] || t.places[key].minutes,
        lock: !!s.required || !!p.locked?.includes(s.id),
        mode: p.modes?.[s.id] || s.mode || 'walking',
      }
    }),
  ]
}
export const legId = (a: Stop, b: Stop) => [a.key, b.key, b.mode].join(':')
export function schedule(t: Trip, i: number, p: Plan, done: Visit[], legs: Record<string, Leg | null>) {
  const list = stops(t, i, p, done)
  let end = p.start ?? t.days[i].start,
    unknown = 0,
    walking = 0,
    travel = 0,
    cost = 0
  const visits: Visit[] = list.map((s, j) => {
    cost += t.places[s.key].price
    const prev = list[j - 1],
      leg = prev ? legs[legId(prev, s)] || undefined : undefined
    if (!leg && prev && j >= done.length) unknown++
    if (leg && j >= done.length) {
      travel += leg.minutes
      walking += leg.mode === 'walking' ? leg.meters : leg.walking || 0
    }
    const arrival = end + (leg?.minutes ?? 0)
    const begin = Math.max(arrival, s.at ?? 0)
    end = begin + s.duration
    if (done[j]) {
      end = done[j].end
      return { ...done[j], leg }
    }
    return {
      ...s,
      done: false,
      begin,
      end,
      leg,
      slack: s.at == null ? undefined : s.at - arrival,
      uncertain: unknown > 0,
      late: s.at == null ? 0 : Math.max(0, arrival - s.at),
    }
  })
  const conflicts = visits.filter((v) => !v.done && !v.uncertain && v.late)
  return { visits, unknown, conflicts, walking, travel, cost, end }
}
export type Schedule = ReturnType<typeof schedule>
export function blockage(t: Trip, i: number, p: Plan, next: Plan, done: Visit[]) {
  const now = stops(t, i, p, done),
    future = stops(t, i, next, done)
  const missing = now.filter(
    (s) =>
      s.lock &&
      !done.some((a) => s.id === a.id) &&
      !future.some((f) => f.id === s.id && f.key === s.key && f.at === s.at),
  )
  if (future.some((s, j) => j && s.key === future[j - 1].key)) return '相邻两站重复，请先更换其中一站'
  return missing.length
    ? '需保留已锁定的' + missing.map((s) => t.places[s.key].name).join('、')
    : future.length
      ? ''
      : '当天至少保留一站'
}
