import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { schedule, legId, schema } from '../src/model.ts'
import { optionPlan, connections, bikeHint, navigationMode } from '../src/connections.ts'
import { demand, riskChecks } from '../src/traffic.ts'
import { once } from 'node:events'
import { spawn } from 'node:child_process'

const t = JSON.parse(readFileSync('examples/hangzhou.json', 'utf8'))
const plan = { modes: { lunch: 'driving', pm: 'driving' }, pending: ['lunch'] }
const b = optionPlan(plan, 'lunch', 'shan')
const c = optionPlan(plan, 'lunch', 'zhi')
function scenario(p, inbound = 12, outbound = 15) {
  const { visits } = schedule(t, 0, p, [], {})
  const legs = {}
  for (const [j, minutes] of [
    [2, inbound],
    [3, outbound],
  ]) {
    const dest = visits[j]
    legs[legId(visits[j - 1], dest)] = { mode: dest.mode, meters: 1200, minutes, path: [] }
  }
  return schedule(t, 0, p, [], legs)
}
test('both sides compare to active stop, not whole-day arrival or option A', () => {
  const current = scenario(c),
    other = scenario(b, 18, 7)
  assert.ok(current.unknown)
  const result = connections(current.visits, other.visits, 2)
  assert.deepEqual(
    result.rows.map((r) => r.delta),
    [6, -8],
  )
  assert.deepEqual(
    result.rows.map((r) => r.neighbor),
    ['moon', 'lotus'],
  )
  assert.equal(result.original, 27)
  assert.equal(result.delta, -2)
  assert.equal(result.total, 25)
  assert.equal(demand(t, current, undefined, [scenario(plan), other]).routes.size, 9)
})
test('per-option mode edits affect just one route and preserve driving, picks and other stops', () => {
  const edited = optionPlan(plan, 'lunch', 'shan', { pm: 'bicycling' })
  const origin = scenario(plan),
    proposed = scenario(edited)
  const result = connections(origin.visits, proposed.visits, 2)
  assert.deepEqual(
    result.rows.map((r) => r.mode),
    ['driving', 'bicycling'],
  )
  assert.equal(b.modes.pm, 'driving')
  assert.equal(c.modes.pm, 'driving')
  assert.deepEqual(plan.pending, ['lunch'])
  assert.deepEqual(edited.pending, [])
  assert.equal(demand(t, origin, undefined, [scenario(b), proposed]).routes.size, 8)
  assert.equal(navigationMode.bicycling, 'ride')
  assert.equal(proposed.walking, 0)
  assert.equal(bikeHint(proposed.visits[3].leg), '')
  assert.ok(bikeHint(origin.visits[2].leg))
  assert.ok(bikeHint({ mode: 'walking', minutes: 25, meters: 1500 }))
})
test('first and last stop have one connection, missing times never produce a fabricated total', () => {
  const base = scenario(plan).visits
  const first = connections(base, base, 0)
  assert.equal(first.rows.length, 1)
  assert.equal(first.rows[0].inbound, false)
  assert.equal(first.delta, undefined)
  const last = connections(base, base, base.length - 1)
  assert.equal(last.rows.length, 1)
  assert.equal(last.rows[0].inbound, true)
  const other = scenario(b).visits
  delete other[3].leg
  const partial = connections(base, other, 2)
  assert.equal(partial.total, undefined)
  assert.equal(partial.delta, undefined)
  assert.equal(partial.rows[0].delta, 0)
  assert.equal(identicalSingleStop(base).rows.length, 0)
})
function identicalSingleStop(base) {
  return connections(base.slice(0, 1), base.slice(0, 1), 0)
}
test('cycling mode is accepted in trip files and does not trigger driving traffic rechecks', () => {
  const trip = structuredClone(t)
  trip.days[0].routes[0].slots[1].mode = 'bicycling'
  schema.parse(trip)
  const s = schedule(trip, 0, {}, [], {
    'bridge:moon:bicycling': { minutes: 17, meters: 2600, mode: 'bicycling', queriedAt: 1, path: [] },
  })
  s.visits[1].slack = 5
  assert.equal(riskChecks(s, 700000, 0, new Set()).size, 0)
})
test(
  'cycling proxy, polyline, active mode and saved combination roundtrip',
  { timeout: 10000 },
  async (ctx) => {
    const mock = `globalThis.fetch=async address=>{
  const url=new URL(address)
  if(url.pathname!=='/v5/direction/bicycling'||url.searchParams.get('show_fields')!=='cost,polyline') throw Error('unexpected')
  return Response.json({status:'1',route:{paths:[{distance:'1234',cost:{duration:'301'},steps:[{polyline:'120.1,30.2;120.11,30.22'}]}]}})
 }`
    const server = spawn(
      process.execPath,
      ['--import', 'data:text/javascript,' + encodeURIComponent(mock), 'server.mjs'],
      {
        windowsHide: true,
        env: { ...process.env, PORT: '17492', TRIP_DB: ':memory:', AMAP_WEB_SERVICE_KEY: 'fake' },
      },
    )
    ctx.after(() => server.kill())
    await once(server.stdout, 'data')
    const prefix = 'http://127.0.0.1:17492/api/'
    const route = await (
      await fetch(prefix + 'route?origin=120.1,30.2&destination=120.11,30.22&mode=bicycling')
    ).json()
    assert.equal(route.minutes, 6)
    assert.equal(route.meters, 1234)
    assert.equal(route.path.length, 2)
    const read = async () => (await (await fetch(prefix + 'trips')).json()).trips[0]
    const { trip, user, rev } = await read()
    user.plans[0] = optionPlan(plan, 'lunch', 'shan', { lunch: 'bicycling' })
    user.saved = [{ name: '混合出行', plans: user.plans }]
    const res = await fetch(prefix + 'state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: trip.id, rev, user }),
    })
    assert.ok(res.ok)
    assert.deepEqual((await read()).user, user)
  },
)
