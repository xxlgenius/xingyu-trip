// AMap v3 uses empty arrays for some missing scalar fields.
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')
function positive(value: unknown) {
  const n = typeof value === 'number' ? value : Number(text(value))
  return Number.isFinite(n) && n > 0 ? n : null
}

type RawPoi = {
  biz_ext?: Record<string, unknown> | null
  typecode?: unknown
  tag?: unknown
}

export function businessInfo(p: RawPoi) {
  const biz = p.biz_ext || {}
  const rating = positive(biz.rating)
  const food = text(p.typecode)
    .split('|')
    .some((code) => code.startsWith('05'))
  const dishes = food
    ? text(p.tag)
        .split(/[,，、;；]/)
        .map((s) => s.trim())
        .filter(Boolean)
    : []
  return {
    rating: rating && rating <= 5 ? rating : null,
    average: positive(biz.cost),
    dishes: [...new Set(dishes)],
    hours: text(biz.opentime2),
    todayHours: text(biz.open_time),
  }
}
export type BusinessInfo = ReturnType<typeof businessInfo>

export function poiUrl(id: string) {
  const params = new URLSearchParams({ poiid: id, src: 'xingyu', callnative: '1' })
  return 'https://uri.amap.com/poidetail?' + params
}

// Only evaluate complete, unambiguous weekday schedules. Leave special dates
// and overnight schedules intact for the traveller to check.
export function regularHours(hours: string, date: Date) {
  const days = '日一二三四五六'
  const result: { start: number; end: number }[] = []
  for (const row of hours
    .replace(/[–—～]/g, '-')
    .replace(/星期/g, '周')
    .split(/[；;]/)) {
    const parsed = row
      .trim()
      .match(/^((?:周[一二三四五六日天](?:[至-]周?[一二三四五六日天])?[,，、]?)+)\s+(.+)$/)
    if (!parsed) return null
    const applies = parsed[1]
      .replaceAll('天', '日')
      .split(/[,，、]/)
      .some((range) => {
        const [a, b = a] = range
          .replaceAll('周', '')
          .split(/[至-]/)
          .map((d) => days.indexOf(d))
        return (date.getDay() - a + 7) % 7 <= (b - a + 7) % 7
      })
    if (!applies) continue
    for (const slot of parsed[2].split(/[,，、]/)) {
      const match = slot.trim().match(/^(\d{1,2}):([0-5]\d)\s*-\s*(\d{1,2}):([0-5]\d)$/)
      if (!match) return null
      const start = Number(match[1]) * 60 + Number(match[2]),
        end = Number(match[3]) * 60 + Number(match[4])
      if (end <= start || end > 1440) return null
      result.push({ start, end })
    }
  }
  return result.length ? result : null
}

export function hoursWarning(hours: string, date: Date, begin: number, end: number) {
  const slots = regularHours(hours, date)
  if (!slots || begin >= 1440) return ''
  const open = slots.find((s) => s.start <= begin && begin < s.end)
  if (!open) return '预计到达时可能未营业'
  return end > open.end ? '预计停留将超过营业时段' : ''
}
