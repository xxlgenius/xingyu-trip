import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
test('isolated DSH publish, version rollback protection and saved state', { timeout: 10000 }, async (t) => {
  const svc = spawn(process.execPath, ['server.mjs'], {
    env: { ...process.env, PORT: '16943', TRIP_DB: ':memory:' },
    windowsHide: true,
  })
  t.after(() => svc.kill())
  await once(svc.stdout, 'data')
  const trips = 'http://127.0.0.1:16943/api/trips'
  const upload = (url, data, method = 'POST') =>
    fetch(url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) })
  const example = JSON.parse(readFileSync('./examples/suzhou.json', 'utf8'))
  example.id = 'fixture'
  assert.equal((await upload(trips, example)).status, 200)
  const get = async () => (await (await fetch(trips)).json()).trips.find((t) => t.trip.id === example.id)
  const { user, rev } = await get()
  user.plans[0] = { route: 'easy' }
  const state = () => upload(trips.replace('trips', 'state'), { id: example.id, user, rev }, 'PUT')
  assert.equal((await state()).status, 200)
  assert.equal((await state()).status, 409)
  assert.equal((await upload(trips, example)).status, 409)
  example.version = 2
  assert.equal((await upload(trips, example)).status, 200)
  assert.deepEqual((await get()).user, user)
  example.places = {}
  assert.equal((await upload(trips, example)).status, 400)
  assert.equal((await get()).trip.version, 2)
})
