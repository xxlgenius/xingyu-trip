import { test } from 'node:test'
import assert from 'node:assert/strict'
import { initialTripIndex } from '../src/model.ts'

const item = (id, archived = false) => ({ trip: { id }, user: { archived } })

test('startup skips archived trips when the remembered trip is archived', () => {
  const items = [
    item('hangzhou', true),
    item('suzhou', true),
    item('mangdangshan-daytrip'),
    item('shangqiu-daytrip'),
  ]
  assert.equal(initialTripIndex(items, 'hangzhou'), 2)
  assert.equal(initialTripIndex(items, null), 2)
})

test('startup keeps an unarchived remembered trip and ignores unknown ids', () => {
  const items = [item('hangzhou', true), item('suzhou'), item('shangqiu')]
  assert.equal(initialTripIndex(items, 'shangqiu'), 2)
  assert.equal(initialTripIndex(items, 'deleted-trip'), 1)
})

test('startup selects no trip when every trip is archived', () => {
  const items = [item('hangzhou', true), item('suzhou', true)]
  assert.equal(initialTripIndex(items, 'suzhou'), -1)
  assert.equal(initialTripIndex(items, null), -1)
  assert.equal(initialTripIndex([], null), -1)
})
