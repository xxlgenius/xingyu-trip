import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { schedule, legId, schema, blockage, stops } from '../src/model.ts'
const trip = schema.parse(JSON.parse(readFileSync('./examples/hangzhou.json', 'utf8')))
const legs = (plan = {}, n = 10) => {
  const list = stops(trip, 0, plan, [])
  return Object.fromEntries(
    list.slice(1).map((s, i) => [legId(list[i], s), { minutes: n, meters: 500, mode: s.mode, path: [] }]),
  )
}
test('unresolved travel cannot establish an arrival margin', () => {
  const s = schedule(trip, 0, {}, [], {})
  assert.equal(s.unknown, 5)
  assert.equal(s.visits[0].uncertain, false)
  assert.equal(s.visits[1].uncertain, true)
})
test('route estimates only consume slack before the scheduled arrival', () => {
  const a = schedule(trip, 0, {}, [], legs()),
    b = schedule(trip, 0, {}, [], legs({}, 15))
  assert.equal(a.end, b.end)
  assert.equal(a.visits.at(-1).slack - b.visits.at(-1).slack, 25)
  assert.equal(a.end, 1095)
  const c = schedule(trip, 0, { start: 600 }, [], legs({}, 24))
  assert.ok(c.conflicts[0].late > 0)
})
test('preserve compatible picks, keep unavailable selection when switching back', () => {
  const p = { picks: { lunch: 'zhi' } }
  const alt = { ...p, route: 'culture' }
  assert.equal(stops(trip, 0, alt, [])[2].key, 'lou')
  assert.equal(stops(trip, 0, p, [])[2].key, 'zhi')
  assert.equal(stops(trip, 0, { ...p, route: 'easy' }, [])[2].key, 'zhi')
  assert.ok(blockage(trip, 0, { ...p, locked: ['lunch'] }, alt, []))
})
test('historical stops and actual end time override new choices and start time', () => {
  const a = schedule(trip, 0, {}, [], legs())
  const finished = [{ ...a.visits[0], done: true, end: 600 }]
  const b = schedule(trip, 0, { picks: { sunrise: 'bai' }, start: 900 }, finished, legs())
  assert.equal(b.visits[0].key, 'bridge')
  assert.equal(b.visits[1].begin, 610)
})
test('transport mode updates travel without counting driving as walking', () => {
  const p = { modes: { lunch: 'driving' } }
  const a = schedule(trip, 0, p, [], legs(p))
  assert.equal(a.walking, 2000)
  assert.equal(a.travel, 50)
})
test('invalid DSH references are rejected before publishing', () => {
  const copy = structuredClone(trip)
  delete copy.places.bridge
  assert.equal(schema.safeParse(copy).success, false)
})
