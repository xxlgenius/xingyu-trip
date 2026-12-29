import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { schedule, legId } from '../src/model.ts'
import { demand, riskChecks, unresolved, staleAfter } from '../src/traffic.ts'
import { Lane, webService } from '../amap.mjs'
import { setTimeout as wait } from 'node:timers/promises'

const t = JSON.parse(readFileSync('examples/hangzhou.json', 'utf8'))
const plan = (p = {}, done = [], legs = {}) => schedule(t, 0, p, done, legs)
const day = plan()
const lunch = (k) => plan({ picks: { lunch: k } })
const base = demand(t, day)
const resolved = Object.fromEntries(
  [...base.routes].map(([id]) => [id, { minutes: 10, mode: 'walking', meters: 500 }]),
)

test('first day, browsing, one preview, full comparison and duration edits request only changed segments', () => {
  assert.equal(base.ids.size, 6)
  assert.equal(base.routes.size, 5)
  const menu = demand(t, day, undefined, [], ['lou', 'shan', 'zhi'])
  assert.equal(menu.ids.size, 8)
  assert.equal(menu.routes.size, 5)
  const preview = demand(t, day, lunch('zhi'))
  assert.equal(preview.routes.size, 7)
  assert.equal([...preview.routes.values()].filter((a) => a.priority === 1).length, 2)
  assert.equal(demand(t, day, undefined, [lunch('zhi'), lunch('shan')]).routes.size, 9)
  assert.equal(demand(t, day, plan({ lengths: { 'lunch:lou': 105 } })).routes.size, 5)
  assert.equal(demand(t, day, plan({ skip: ['north'] })).routes.size, 6)
  assert.equal(demand(t, day, plan({ modes: { lunch: 'driving' } })).routes.size, 6)
})
test('completed legs are never requested, next connection has highest priority', () => {
  const [a, b, c] = day.visits
  const remaining = demand(
    t,
    plan(
      {},
      [a, b].map((v) => ({ ...v, done: true })),
    ),
  )
  assert.equal(remaining.routes.size, 4)
  assert.equal(remaining.routes.get(legId(b, c)).priority, 0)
  assert.ok(!remaining.routes.has(legId(a, b)))
})
test('missing POI or route marks failure without a perpetual pending state or false arrival', () => {
  const points = Object.fromEntries([...base.ids].map((id) => [id, {}]))
  assert.deepEqual(unresolved(base, points, resolved, t), { pending: false, failed: false })
  const legs = { ...resolved }
  const id = [...base.routes.keys()][0]
  delete legs[id]
  assert.equal(unresolved(base, points, legs, t).pending, true)
  assert.deepEqual(unresolved(base, { ...points, [t.places.bridge.poi]: null }, legs, t), {
    pending: false,
    failed: true,
  })
  legs[id] = null
  assert.deepEqual(unresolved(base, points, legs, t), { pending: false, failed: true })
  assert.deepEqual(plan({ start: 1000 }, [], legs).conflicts, [])
})
test('tight arrival checks only stale affected driving/transit legs once per target, never walking or unknown', () => {
  const fresh = 500000
  const s = plan({}, [], resolved)
  const end = s.visits.at(-1)
  s.visits.forEach((v) => {
    if (v.leg) v.leg = { ...v.leg, queriedAt: fresh }
  })
  end.mode = 'transit'
  end.slack = 14
  const check = (age = staleAfter, seen = new Set()) => riskChecks(s, fresh + age, 0, seen)
  assert.equal(check(1).size, 0)
  const changes = check()
  assert.deepEqual([...changes.keys()], [legId(s.visits.at(-2), end)])
  assert.equal(check(staleAfter, new Set(changes.values())).size, 0)
  end.slack = 15
  assert.equal(check().size, 0)
  end.slack = -1
  end.uncertain = true
  assert.equal(check().size, 0)
})
test('concurrent clients share work, cancellation drops unused requests and queued high priority wins', async () => {
  const lane = new Lane(15, 2)
  const calls = []
  const run = (k, priority, c = new AbortController()) =>
    lane.enqueue(k, priority, c.signal, async () => {
      calls.push(k)
      await wait(55)
      return k
    })
  const a = new AbortController(),
    b = new AbortController()
  const one = run('a', 2, a),
    another = run('a', 0),
    low = run('low', 3),
    high = run('high', 1),
    out = run('out', 0, b)
  const pending = Promise.allSettled([one, another, low, high, out])
  a.abort()
  b.abort()
  assert.deepEqual(
    (await pending).map((r) => r.status),
    ['rejected', 'fulfilled', 'fulfilled', 'fulfilled', 'rejected'],
  )
  assert.deepEqual(calls, ['a', 'high', 'low'])
  assert.equal(lane.jobs.size, 0)
  await run('a', 0)
  assert.equal(calls.length, 4)
})
test('service limits overlapping work, spaces start times and retries temporary errors once', async () => {
  const lane = new Lane(30, 2)
  const times = []
  let active = 0,
    peak = 0
  await Promise.all(
    ['a', 'b', 'c'].map((k) =>
      lane.enqueue(k, 0, new AbortController().signal, async () => {
        times.push(performance.now())
        peak = Math.max(peak, ++active)
        await wait(100)
        active--
      }),
    ),
  )
  assert.equal(peak, 2)
  assert.ok(times[1] - times[0] >= 29)
  let count = 0
  await assert.rejects(
    lane.enqueue('retry', 2, new AbortController().signal, async () => {
      count++
      throw Object.assign(new Error('temporary'), { transient: true })
    }),
  )
  assert.equal(count, 2)
})
test('same outbound parameters share a Web request and business errors never retry', async (ctx) => {
  const call = webService('dummy', new AbortController().signal, 1)
  const fetch = ctx.mock.method(globalThis, 'fetch', async () =>
    Response.json({ status: '0', infocode: '10003' }),
  )
  await Promise.all([
    assert.rejects(call('v5/direction/walking', { origin: 'a', destination: 'b' }), /10003/),
    assert.rejects(call('v5/direction/walking', { destination: 'b', origin: 'a' }), /10003/),
  ])
  assert.equal(fetch.mock.callCount(), 1)
})
