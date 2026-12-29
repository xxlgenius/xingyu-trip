import { legId } from './model.ts'
import type { Mode, Plan, Visit, Leg } from './model.ts'

export const modes = { walking: '步行', bicycling: '骑行', driving: '驾车', transit: '公交' } as const
export const navigationMode = { walking: 'walk', bicycling: 'ride', driving: 'car', transit: 'bus' } as const
export type Overrides = Record<string, Mode>

export function optionPlan(plan: Plan, slot: string, key: string, edits: Overrides = {}): Plan {
  return {
    ...plan,
    picks: { ...plan.picks, [slot]: key },
    ...(Object.keys(edits).length ? { modes: { ...plan.modes, ...edits } } : {}),
    pending: plan.pending?.filter((id) => id !== slot),
  }
}

// Mode belongs to the destination slot. Compare each side separately, even if
// other parts of the day are incomplete, or waiting at a later target absorbs time.
export function connections(base: Visit[], proposed: Visit[], index: number) {
  const rows = [index, index + 1]
    .filter((j) => j > 0 && j < proposed.length)
    .map((j) => {
      const inbound = j === index,
        dest = proposed[j],
        other = inbound ? proposed[j - 1] : dest
      const orig = base[j]
      return {
        inbound,
        neighbor: other.key,
        slot: dest.id,
        id: legId(proposed[j - 1], dest),
        changed: legId(base[j - 1], orig) !== legId(proposed[j - 1], dest),
        mode: dest.mode ?? 'walking',
        originalMode: orig.mode ?? 'walking',
        leg: dest.leg,
        original: orig.leg,
        delta: dest.leg && orig.leg ? dest.leg.minutes - orig.leg.minutes : undefined,
      }
    })
  const sum = (field: 'leg' | 'original') =>
    rows.every((row) => row[field]) ? rows.reduce((n, r) => n + r[field]!.minutes, 0) : undefined
  const total = sum('leg'),
    original = sum('original')
  return { rows, total, original, delta: total != null && original != null ? total - original : undefined }
}

export function bikeHint(leg?: Leg) {
  if (!leg) return ''
  if (leg.mode === 'walking' && leg.minutes >= 20 && leg.meters <= 5000) return '步行较久'
  if (leg.mode === 'driving' && leg.meters >= 800 && leg.meters <= 4000) return '短途驾车'
  return ''
}
