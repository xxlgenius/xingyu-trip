import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { spawn } from 'node:child_process'

process.env.PORT = '16947'
process.env.AMAP_WEB_SERVICE_KEY = 'fake-test-key'
const { validate, search, publish } = await import('../.dsh/skills/xingyu-trip/scripts/trip.mjs')
const example = JSON.parse(readFileSync('examples/hangzhou.json', 'utf8'))

test('DSH checks the shipping schema, skipped keys and impossible targets offline', () => {
  const t = structuredClone(example)
  assert.deepEqual(validate(t).nearby, ['garden'])
  assert.deepEqual(validate(t).warnings, [])
  assert.throws(() => validate({ ...t, transportMinutes: 20 }), /transportMinutes/)
  const slots = t.days[0].routes[0].slots
  slots[1].options = ['bridge']
  assert.throws(() => validate(t), /重复/)
  slots[1].options = ['moon']
  slots[1].at = t.days[0].start
  slots[1].required = true
  assert.throws(() => validate(t), /忽略交通/)
})
test('DSH lookup scopes a single request to the city and returns usable IDs only', async (ctx) => {
  const mock = ctx.mock.method(globalThis, 'fetch', async (url) => {
    const query = new URL(url).searchParams
    assert.equal(query.get('keywords'), '园林')
    assert.equal(query.get('region'), '苏州')
    assert.equal(query.get('city_limit'), 'true')
    return Response.json({
      status: '1',
      pois: [{ id: 'B012345678', name: '测试', location: '1,1' }, { name: '缺少 ID' }],
    })
  })
  const result = await search('苏州', '园林')
  assert.equal(mock.mock.callCount(), 1)
  assert.equal(result.length, 1)
  assert.equal(result[0].poi, 'B012345678')
  assert.ok(!JSON.stringify(result).includes('fake-test-key'))
})
test(
  'DSH publishes a new plan, preserves selections, rejects conflicts and verifies readback',
  { timeout: 10000 },
  async (ctx) => {
    const child = spawn(process.execPath, ['server.mjs'], {
      windowsHide: true,
      env: { ...process.env, TRIP_DB: ':memory:' },
    })
    ctx.after(() => child.kill())
    await once(child.stdout, 'data')
    const t = { ...structuredClone(example), id: 'dsh-trip-test' }
    const url = 'http://127.0.0.1:16947/api/'
    const read = async () => (await (await fetch(url + 'trips')).json()).trips.find((x) => x.trip.id === t.id)
    assert.equal((await publish(t, 0)).published, true)
    await assert.rejects(publish(t, 0), /版本冲突/)
    const { user, rev } = await read()
    user.saved = [{ name: '午餐', plans: { 0: { picks: { lunch: 'zhi' } } } }]
    const updated = await fetch(url + 'state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: t.id, user, rev }),
    })
    assert.ok(updated.ok)
    t.version++
    const incompatible = structuredClone(t)
    incompatible.days[0].routes[0].slots[2].options = ['lou']
    await assert.rejects(publish(incompatible, 1), /丢失备选/)
    assert.equal((await read()).trip.version, 1)
    t.title = '更新测试'
    assert.equal((await publish(t, 1)).version, 2)
    const result = await read()
    assert.deepEqual(result.user, user)
    assert.deepEqual(result.trip, t)
  },
)
