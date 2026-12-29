import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { request } from 'node:http'

const send = (port, { method = 'GET', path = '/api/trips', headers = {}, body } = {}) =>
  new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, method, path, headers }, (res) => {
      let data = ''
      res.setEncoding('utf8')
      res.on('data', (part) => (data += part))
      res.on('end', () => resolve({ status: res.statusCode, body: data }))
    })
    req.on('error', reject)
    req.end(body)
  })

async function start(port, extra) {
  const svc = spawn(process.execPath, ['server.mjs'], {
    env: { ...process.env, PORT: String(port), TRIP_DB: ':memory:', TRIP_PUBLIC_ORIGIN: '', ...extra },
    windowsHide: true,
  })
  await once(svc.stdout, 'data')
  return svc
}

test('public origin is opt-in and still enforces same-origin API access', { timeout: 20000 }, async (t) => {
  let svc = await start(16944, {})
  t.after(() => svc.kill())
  assert.equal((await send(16944, { headers: { host: '127.0.0.1:16944' } })).status, 200)
  assert.equal((await send(16944, { headers: { host: 'trip.example.test' } })).status, 403)
  svc.kill()
  await once(svc, 'exit')

  svc = await start(16945, { TRIP_PUBLIC_ORIGIN: 'https://trip.example.test' })
  t.after(() => svc.kill())
  const host = { host: 'trip.example.test' }
  const origin = { ...host, origin: 'https://trip.example.test' }
  assert.equal((await send(16945, { headers: host })).status, 200)
  assert.equal((await send(16945, { headers: origin })).status, 200)
  assert.equal((await send(16945, { headers: { ...host, origin: 'http://trip.example.test' } })).status, 403)
  assert.equal((await send(16945, { headers: { ...host, origin: 'https://evil.example' } })).status, 403)
  assert.equal((await send(16945, { headers: { host: 'evil.example' } })).status, 403)
  assert.equal((await send(16945, { headers: { ...origin, 'sec-fetch-site': 'cross-site' } })).status, 403)

  const { trips } = JSON.parse((await send(16945, { headers: host })).body)
  const { trip, user, rev } = trips[0]
  const save = (requestOrigin) =>
    send(16945, {
      method: 'PUT',
      path: '/api/state',
      headers: { ...host, origin: requestOrigin, 'content-type': 'application/json' },
      body: JSON.stringify({ id: trip.id, rev, user }),
    })
  assert.equal((await save('https://evil.example')).status, 403)
  assert.equal((await save('https://trip.example.test')).status, 200)
})
