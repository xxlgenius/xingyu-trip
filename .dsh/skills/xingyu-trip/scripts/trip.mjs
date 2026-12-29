import { existsSync, readFileSync } from 'node:fs'
import { parseEnv, isDeepStrictEqual } from 'node:util'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { schema } from '../../../../src/model.ts'

const envFile = new URL('../../../../.env.local', import.meta.url)
const local = existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8')) : {}
const port = Number(process.env.PORT || local.PORT || 5173)
const server = 'http://127.0.0.1:' + port + '/api/trips'
const show = (value) => console.log(JSON.stringify(value, null, 2))
function fail(message) {
  throw new Error(message)
}

async function request(url, body) {
  const remote = url !== server
  let res
  try {
    res = await fetch(url, {
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
      ...(body
        ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
        : {}),
    })
  } catch {
    fail(
      remote
        ? '高德查询连接失败'
        : '无法连接行屿 ' + server + (body ? '，写入结果未知，请先读取版本' : '，请检查服务及端口'),
    )
  }
  const data = await res.json().catch(() => null)
  if (!res.ok || !data)
    fail(
      remote
        ? '高德查询失败，HTTP ' + res.status
        : '行屿 HTTP ' + res.status + ' ' + (data?.error || '响应异常，请先读取版本'),
    )
  return data
}

export async function search(region, keywords) {
  const key = process.env.AMAP_WEB_SERVICE_KEY || local.AMAP_WEB_SERVICE_KEY
  if (!key) fail('缺少 AMAP_WEB_SERVICE_KEY，请使用项目已有的本机配置')
  const query = new URLSearchParams({ region, keywords, city_limit: 'true', page_size: '10', key })
  const result = await request('https://restapi.amap.com/v5/place/text?' + query)
  if (result.status !== '1') fail('高德查询失败 ' + String(result.infocode).replace(/\D/g, '').slice(0, 6))
  return (result.pois || [])
    .filter((p) => p.id && p.location)
    .map((p) => ({
      poi: p.id,
      name: p.name,
      city: p.cityname,
      district: p.adname,
      address: p.address,
    }))
}

// Server parsing strips extra keys. Report those typos before any write.
function checkKeys(raw, parsed, path = 'trip') {
  if (!raw || typeof raw !== 'object') return
  for (const k of Object.keys(raw)) {
    if (!Object.hasOwn(parsed, k)) fail(path + '.' + k + ' 是网页不支持的字段')
    checkKeys(raw[k], parsed[k], path + '.' + k)
  }
}
export function validate(raw) {
  const result = schema.safeParse(raw)
  if (!result.success) fail(result.error.issues.map((e) => e.path.join('.') + ' ' + e.message).join('\n'))
  const t = result.data
  checkKeys(raw, t)
  if (Buffer.byteLength(JSON.stringify(t)) > 800000) fail('行程超过发布接口大小限制')
  const warnings = []
  const used = new Set()
  const pois = new Map()
  for (const [k, p] of Object.entries(t.places)) {
    if (pois.has(p.poi)) warnings.push(k + ' 和 ' + pois.get(p.poi) + ' 使用同一 POI，请核对是否可合并')
    pois.set(p.poi, k)
    if (p.source && (new URL(p.source).username || new URL(p.source).password)) fail(k + ' 来源含认证信息')
  }
  t.days.forEach((d, i) => {
    const fixed = new Map()
    for (const r of d.routes) {
      const label = '第' + (i + 1) + '天 ' + r.id + ' '
      let earliest = d.start
      const seen = new Set()
      r.slots.forEach((slot, j) => {
        const first = slot.options[0],
          poi = t.places[first].poi
        slot.options.forEach((k) => used.add(k))
        if (j && t.places[r.slots[j - 1].options[0]].poi === poi)
          fail(label + '默认路线相邻两站重复 ' + first)
        if (seen.has(poi)) warnings.push(label + '再次到访 ' + first + '，请确认是有意折返')
        seen.add(poi)
        if (slot.required) fixed.set(slot.id, slot)
        if (slot.at != null && earliest > slot.at) {
          const msg = label + slot.id + ' 即使忽略交通也比目标晚 ' + (earliest - slot.at) + ' 分钟'
          if (slot.required) fail(msg)
          warnings.push(msg)
        }
        earliest = Math.max(earliest, slot.at ?? 0) + t.places[first].minutes
      })
      if (earliest > 1440) warnings.push(label + '未计交通已跨日，建议拆分')
    }
    for (const r of d.routes)
      for (const [id, s] of fixed) {
        const match = r.slots.find((v) => v.id === id)
        if (!match?.required || match.at !== s.at || match.options[0] !== s.options[0])
          warnings.push('第' + (i + 1) + '天 ' + r.id + ' 与锁定活动 ' + id + ' 不一致，可能无法切换')
      }
  })
  return { trip: t, warnings, nearby: Object.keys(t.places).filter((k) => !used.has(k)) }
}

async function trips() {
  const result = await request(server)
  if (!Array.isArray(result.trips)) fail('行屿返回格式异常')
  return result.trips
}
const summary = (t) => ({
  id: t.id,
  version: t.version,
  title: t.title,
  date: t.date,
  days: t.days.length,
  places: Object.keys(t.places).length,
})
export async function publish(raw, base) {
  const { trip: t, warnings } = validate(raw)
  if (!Number.isSafeInteger(base) || base < 0 || t.version !== base + 1)
    fail('新版本必须是基准版本加一，新建基准为 0')
  const old = (await trips()).find((x) => x.trip.id === t.id)
  if ((old?.trip.version ?? 0) !== base) fail('版本冲突，请重新读取目标行程并合并，勿直接递增重试')
  if (old) {
    const before = old.trip
    if (t.city !== before.city || t.adcode !== before.adcode) fail('目的地发生变化，请核对或使用新的旅行 ID')
    for (const [key, place] of Object.entries(before.places)) {
      if (t.places[key] && place.poi !== t.places[key].poi) fail('请为不同 POI 分配新地点键 ' + key)
    }
    const { progress, plans, saved } = old.user
    for (const [i, done] of Object.entries(progress)) {
      if (done.length && (t.date !== before.date || !t.days[i] || done.some((v) => !t.places[v.key])))
        fail('请保留已出行日期和地点')
    }
    for (const choices of [plans, ...saved.map((s) => s.plans)]) {
      for (const [i, p] of Object.entries(choices)) {
        const d = t.days[i]
        if (!d || p.extras?.some((slot) => !t.places[slot.options[0]]))
          fail('请保留已保存方案引用的日期和插入地点')
        const previous = before.days[i].routes.find((r) => r.id === p.route) || before.days[i].routes[0]
        const route = p.route ? d.routes.find((r) => r.id === p.route) : d.routes[0]
        if (!route) fail('已保存路线将丢失 ' + p.route)
        const selected = (r, id) => r.slots.find((s) => s.id === id) || p.extras?.find((s) => s.id === id)
        for (const id of p.locked || []) {
          const was = selected(previous, id),
            now = selected(route, id)
          if (was && (!now || was.at !== now.at || !now.options.includes(p.picks?.[id] || was.options[0])))
            fail('已锁定活动将改变 ' + id)
        }
        for (const [slot, key] of Object.entries(p.picks || {})) {
          if (
            selected(previous, slot)?.options.includes(key) &&
            !selected(route, slot)?.options.includes(key)
          )
            fail('已选路线将丢失备选 ' + slot + ' / ' + key)
          if (
            !d.routes.some((r) => r.slots.some((s) => s.id === slot && s.options.includes(key))) &&
            !p.extras?.some((s) => s.id === slot && s.options.includes(key))
          )
            fail('已选备选将丢失 ' + slot + ' / ' + key)
        }
      }
    }
  }
  const ack = await request(server, t)
  if (ack.id !== t.id || ack.version !== t.version) fail('发布回执异常，先读取核对')
  const saved = (await trips()).find((x) => x.trip.id === t.id)
  if (!isDeepStrictEqual(saved?.trip, t)) fail('写入后回读不一致，请检查最新版本，勿自动重发')
  return { published: true, ...summary(t), warnings }
}
async function run([cmd, ...args]) {
  const [file, base] = args
  if (cmd === 'search' && args.length === 2 && args.every((x) => x.trim())) return search(file, base)
  if (cmd === 'list' && !args.length) return (await trips()).map((x) => summary(x.trip))
  if (cmd === 'read' && args.length === 1) {
    const match = (await trips()).find((x) => x.trip.id === file)
    if (!match) fail('未找到目标行程')
    return match.trip
  }
  if (
    (cmd === 'check' && args.length === 1) ||
    (cmd === 'publish' && args.length === 2 && /^\d+$/.test(base))
  ) {
    const raw = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
    if (cmd === 'publish') return publish(raw, Number(base))
    const { trip, warnings, nearby } = validate(raw)
    return { valid: true, ...summary(trip), nearby, warnings }
  }
  fail('用法：trip.mjs list | read ID | search 城市 关键词 | check 文件 | publish 文件 基准版本')
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  run(process.argv.slice(2))
    .then(show)
    .catch((err) => {
      console.error(err instanceof SyntaxError ? '文件 JSON 格式错误' : err.message)
      process.exitCode = 1
    })
