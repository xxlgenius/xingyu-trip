// One lane per Web service. Retain only queued/running work, never completed responses.
export class Lane {
  constructor(interval, limit = 2) {
    this.interval = interval
    this.limit = limit
    this.jobs = new Map()
    this.running = 0
    this.next = 0
  }
  enqueue(key, priority, signal, run) {
    if (signal.aborted) return Promise.reject(signal.reason)
    let job = this.jobs.get(key)
    if (!job) {
      job = { run, key, clients: new Set(), active: false, attempts: 0, ready: 0 }
      this.jobs.set(key, job)
    }
    return new Promise((resolve, reject) => {
      const cancel = () => {
        job.clients.delete(client)
        reject(signal.reason)
        if (!job.active && !job.clients.size) this.jobs.delete(key)
        this.pump()
      }
      const client = { priority, resolve, reject, cleanup: () => signal.removeEventListener('abort', cancel) }
      signal.addEventListener('abort', cancel, { once: true })
      job.clients.add(client)
      this.pump()
    })
  }
  pump() {
    clearTimeout(this.timer)
    if (this.running >= this.limit) return
    const now = performance.now()
    let wake = Infinity,
      picked,
      best = Infinity
    for (const job of this.jobs.values()) {
      if (job.active) continue
      const due = Math.max(this.next, job.ready)
      if (due > now) {
        wake = Math.min(wake, due)
        continue
      }
      for (const { priority } of job.clients) {
        if (priority < best) {
          picked = job
          best = priority
        }
      }
    }
    if (picked) {
      picked.active = true
      this.running++
      this.next = now + this.interval
      void this.execute(picked)
      this.pump()
    } else if (wake < Infinity) {
      this.timer = setTimeout(() => this.pump(), Math.ceil(wake - now))
    }
  }
  async execute(job) {
    try {
      const result = await job.run()
      for (const c of job.clients) c.resolve(result)
    } catch (err) {
      if (err.transient && !job.attempts && job.clients.size) {
        job.attempts++
        job.ready = performance.now() + 650 + Math.random() * 250
        job.active = false
      } else {
        for (const c of job.clients) c.reject(err)
      }
    } finally {
      if (job.active) {
        for (const c of job.clients) c.cleanup()
        this.jobs.delete(job.key)
      }
      this.running--
      this.pump()
    }
  }
}

const lanes = { route: new Lane(510), poi: new Lane(510), weather: new Lane(1010, 1) }

export function webService(key, signal, priority) {
  return (path, params) => {
    const kind = path.startsWith('v5/direction/') ? 'route' : path.startsWith('v3/place/') ? 'poi' : 'weather'
    const query = new URLSearchParams(params)
    query.sort()
    const id = path + '?' + query
    return lanes[kind].enqueue(id, priority, signal, async () => {
      const url = 'https://restapi.amap.com/' + id + '&key=' + encodeURIComponent(key)
      let response
      try {
        response = await fetch(url, { signal: AbortSignal.timeout(7500) })
      } catch (err) {
        throw Object.assign(new Error('高德连接失败'), {
          transient: err.name === 'TimeoutError' || !!err.cause?.code,
        })
      }
      if (!response.ok) {
        await response.body?.cancel()
        throw Object.assign(new Error('高德请求失败'), { transient: response.status >= 500 })
      }
      const data = await response.json()
      if (data.status !== '1') throw Error('高德服务暂不可用 ' + data.infocode)
      return data
    })
  }
}
