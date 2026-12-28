import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { Queue } from 'bullmq'
import { MiddlewareStage, MiddlewareType } from '@owlmeans/context'
import { configureLog, logConfig } from '@owlmeans/log'
import { DEFAULT_ALIAS as QUEUE_ALIAS, declareQueue, listenQueues } from '@owlmeans/queue'
import type { JobEnvelope, QueueDeclaration, QueueWorkerService } from '@owlmeans/queue'
import { appendRedis, DEFAULT_ALIAS as REDIS_ALIAS } from '@owlmeans/redis'
import { appendRedisQueue, queueConnectionHelper } from '@owlmeans/redis-queue'
import type { Config, Context, RedisQueueWorkerService } from '@owlmeans/redis-queue'
import { config, makeServerContext } from '@owlmeans/server-context'
import { TestJobTimeout, TestKitMisconfigured } from '../src/errors.js'
import { createTestJobsKit } from '../src/jobs.js'

/**
 * `kit.jobs`: a named job of the project's registry, enqueued under the stack's key prefix and awaited until
 * the stack's worker ends it. The refusals run offline; the round trips against the local test broker,
 * env-gated like the data spec: `tmp/e2e/host.env` naming a loopback `REDIS_URL` (read, never printed).
 */

const QUEUE = 'spec-jobs'
const IDLE_QUEUE = 'spec-idle'
const queues: QueueDeclaration[] = [
  { name: QUEUE, jobs: ['job:echo', 'job:refuse'] },
  { name: IDLE_QUEUE, jobs: ['job:nobody'] },
]

const saved = { url: process.env.VALKEY_URL, prefix: process.env.VALKEY_PREFIX }
let level: ReturnType<typeof logConfig>['level']
beforeAll(() => { level = logConfig().level; configureLog({ level: 'silent' }) })

describe('viable-test-kit — jobs, refused', () => {
  test('without a broker, a prefix or a queue declaring the job, it refuses naming what is missing', async () => {
    delete process.env.VALKEY_URL
    delete process.env.VALKEY_PREFIX
    await expect(createTestJobsKit().run('job:echo')).rejects.toThrow(/no job queues/)
    const jobs = createTestJobsKit({ queues })
    await expect(jobs.run('job:echo')).rejects.toThrow(/VALKEY_URL is not set/)
    await expect(createTestJobsKit({ queues, url: 'redis://127.0.0.1:1' }).run('job:echo')).rejects.toThrow(/VALKEY_PREFIX is not set/)
    const undeclared = jobs.run('job:missing')
    await expect(undeclared).rejects.toBeInstanceOf(TestKitMisconfigured)
    await expect(jobs.run('job:missing')).rejects.toThrow('spec-jobs: job:echo, job:refuse; spec-idle: job:nobody')
    await expect(jobs.run('job:echo', {}, { queue: IDLE_QUEUE })).rejects.toThrow(/no queue "spec-idle" declares the job "job:echo"/)
    expect(jobs.declared()).toEqual({ 'spec-jobs': ['job:echo', 'job:refuse'], 'spec-idle': ['job:nobody'] })
    // `settled` refuses the same way: no queues, a queue the registry lacks, no broker.
    await expect(createTestJobsKit().settled()).rejects.toThrow(/no job queues/)
    await expect(jobs.settled({ queues: ['spec-none'] })).rejects.toThrow('no queue "spec-none" in the registry (spec-jobs, spec-idle)')
    await expect(jobs.settled()).rejects.toThrow(/VALKEY_URL is not set/)
    await expect(createTestJobsKit({ queues, url: 'redis://127.0.0.1:1' }).settled()).rejects.toThrow(/VALKEY_PREFIX is not set/)
    // A queue given again by name is kept as it was.
    jobs.use([{ name: QUEUE, jobs: ['job:other'] }])
    expect(jobs.declared()[QUEUE]).toEqual(['job:echo', 'job:refuse'])
    await jobs.close()
  })
})

/** `tmp/e2e/host.env`'s loopback `REDIS_URL`, from the nearest checkout above the working directory. */
const redisUrl = (): string | null => {
  for (const start of [process.env.PWD, process.cwd(), import.meta.dir]) {
    for (let dir = start != null ? resolve(start) : null; dir != null; dir = dirname(dir) === dir ? null : dirname(dir)) {
      const candidate = join(dir, 'tmp', 'e2e', 'host.env')
      if (!existsSync(candidate)) continue
      const line = readFileSync(candidate, 'utf8').split('\n').find(entry => entry.startsWith('REDIS_URL='))
      const value = line?.slice('REDIS_URL='.length).trim().replace(/^["']|["']$/g, '')
      try {
        return value != null && value !== '' && ['127.0.0.1', 'localhost'].includes(new URL(value).hostname) ? value : null
      } catch {
        return null
      }
    }
  }

  return null
}

const url = redisUrl()

if (url == null) {
  describe('viable-test-kit — jobs on the broker', () => {
    test.skip('skipped: tmp/e2e/host.env with a loopback REDIS_URL is not present', () => {})
  })
} else {
  const prefix = `vtk_jobs_${Math.random().toString(36).slice(2, 10)}:integration:`
  let worker: Context

  /** The stack's worker: consumes the project's queue (never the idle one) under the stack's prefix. */
  beforeAll(async () => {
    const parsed = new URL(url)
    const cfg = config<Config>('viable-test-kit-spec-worker', {
      dbs: [{ service: REDIS_ALIAS, alias: REDIS_ALIAS, host: parsed.hostname, port: Number(parsed.port || 6379), schema: prefix }],
    })
    queues.forEach(queue => declareQueue(cfg, queue.name, queue.jobs))
    listenQueues(cfg, QUEUE)
    worker = makeServerContext<Config, Context>(cfg)
    appendRedis(worker)
    appendRedisQueue(worker)
    worker.registerMiddleware({
      type: MiddlewareType.Context,
      stage: MiddlewareStage.Loading,
      apply: async () => {
        const service = worker.service<RedisQueueWorkerService>(QUEUE_ALIAS)
        // What a bound queued entrypoint replies: `{ value, outcome? }`, or a refusal.
        service.process<JobEnvelope, unknown>(QUEUE, 'job:echo', async job => {
          // A body naming `delayMs` keeps the job active that long — what `settled` waits out.
          const delay = (job.data.body as { delayMs?: number } | undefined)?.delayMs
          if (delay != null) await new Promise(resolve => setTimeout(resolve, delay))

          return { value: { echoed: job.data.body, alias: job.data.alias }, outcome: 'done' }
        })
        service.process<JobEnvelope, unknown>(QUEUE, 'job:refuse', async () => { throw new Error('deliberate refusal') })
      },
    })
    worker.configure()
    await worker.init()
  })
  afterAll(async () => {
    await worker.service<QueueWorkerService>(QUEUE_ALIAS).stop()
    const client = await worker.service<{ client: () => Promise<import('ioredis').Redis> }>(REDIS_ALIAS).client()
    for (const name of [QUEUE, IDLE_QUEUE]) {
      const queue = new Queue(name, { connection: client, prefix: queueConnectionHelper.queuePrefix(prefix) })
      await queue.obliterate({ force: true }).catch(() => undefined)
      await queue.close()
    }
    await client.quit().catch(() => undefined)
  })

  describe('viable-test-kit — jobs on the broker', () => {
    test('runs a named job with its payload through the stack\'s worker and answers how it ended', async () => {
      process.env.VALKEY_URL = url
      process.env.VALKEY_PREFIX = prefix
      const jobs = createTestJobsKit({ queues })
      try {
        const done = await jobs.run<{ echoed: unknown, alias: string }>({ alias: 'job:echo' }, { body: { id: 'r1' } })
        expect(done).toMatchObject({ queue: QUEUE, name: 'job:echo', state: 'completed', outcome: 'done' })
        expect(done.value).toEqual({ echoed: { id: 'r1' }, alias: 'job:echo' })
        expect(done.id).toBeString()

        const failed = await jobs.run('job:refuse', { body: { id: 'r2' } })
        expect(failed.state).toBe('failed')
        expect(failed.error?.message).toContain('deliberate refusal')

        // A queue nothing consumes: the wait ends, naming the job — never a hang.
        await expect(jobs.run('job:nobody', {}, { timeoutMs: 1_500 })).rejects.toBeInstanceOf(TestJobTimeout)
        // And the part connects again after it.
        expect((await jobs.run('job:echo', { body: 'again' })).value).toMatchObject({ echoed: 'again' })
      } finally {
        await jobs.close()
        await jobs.close()
      }
    }, 60_000)

    test('settled waits until the watched queues are quiet, answers their counts, and times out on a queue never consumed', async () => {
      process.env.VALKEY_URL = url
      process.env.VALKEY_PREFIX = prefix
      const jobs = createTestJobsKit({ queues })
      try {
        const before = await jobs.settled({ queues: [QUEUE] })
        const pending = jobs.run('job:echo', { body: { delayMs: 800 } })
        await new Promise(resolve => setTimeout(resolve, 150))
        const started = Date.now()
        const after = await jobs.settled({ queues: [QUEUE], quietMs: 200 })
        expect(Date.now() - started).toBeGreaterThanOrEqual(400)
        expect(after.completed).toBe(before.completed + 1)
        expect(after.failed).toBe(before.failed)
        expect((await pending).state).toBe('completed')

        // A job nobody takes keeps its queue busy: the wait ends named, never a hang — and the part connects again.
        await expect(jobs.run('job:nobody', {}, { timeoutMs: 300 })).rejects.toBeInstanceOf(TestJobTimeout)
        await expect(jobs.settled({ queues: [IDLE_QUEUE], timeoutMs: 800 })).rejects.toThrow(/did not settle within 800 ms \(\d+ jobs? still waiting, active or delayed\)/)
        await expect(jobs.settled({ timeoutMs: 800 })).rejects.toBeInstanceOf(TestJobTimeout)
        expect((await jobs.settled({ queues: [QUEUE] })).completed).toBe(after.completed)
      } finally {
        await jobs.close()
      }
    }, 60_000)

    test('settled counts only the jobs enqueued since the test began: another test\'s failures are not this one\'s', async () => {
      process.env.VALKEY_URL = url
      process.env.VALKEY_PREFIX = prefix
      const jobs = createTestJobsKit({ queues })
      try {
        expect((await jobs.run('job:refuse', { body: { id: 'earlier' } })).state).toBe('failed')
        expect((await jobs.settled({ queues: [QUEUE] })).failed).toBeGreaterThan(0)
        jobs.fresh()
        expect(await jobs.settled({ queues: [QUEUE] })).toEqual({ completed: 0, failed: 0 })
        await jobs.run('job:echo', { body: { id: 'mine' } })
        expect(await jobs.settled({ queues: [QUEUE] })).toEqual({ completed: 1, failed: 0 })
        await jobs.run('job:refuse', { body: { id: 'mine' } })
        expect(await jobs.settled({ queues: [QUEUE] })).toEqual({ completed: 1, failed: 1 })
      } finally {
        await jobs.close()
      }
    }, 60_000)

    test('settled never waits for a schedule: its next run always stands in the queue', async () => {
      process.env.VALKEY_URL = url
      process.env.VALKEY_PREFIX = prefix
      const jobs = createTestJobsKit({ queues })
      const client = await worker.service<{ client: () => Promise<import('ioredis').Redis> }>(REDIS_ALIAS).client()
      const queue = new Queue(QUEUE, { connection: client, prefix: queueConnectionHelper.queuePrefix(prefix) })
      try {
        await queue.upsertJobScheduler('nightly', { every: 3_600_000 }, { name: 'job:echo', data: { alias: 'job:echo' } })
        await queue.upsertJobScheduler('nightly', { every: 3_600_000 }, { name: 'job:echo', data: { alias: 'job:echo' } })
        jobs.fresh()
        await jobs.run('job:echo', { body: { id: 'mine' } })
        const delayed = (await queue.getDelayed()).map(job => job.id)
        expect(delayed.some(id => id?.startsWith('repeat:'))).toBe(true)
        expect(await jobs.settled({ queues: [QUEUE], timeoutMs: 5_000 })).toEqual({ completed: 1, failed: 0 })
        // A job of the test itself that waits for its moment is still waited for.
        await queue.add('job:echo', { alias: 'job:echo' }, { delay: 700 })
        const started = Date.now()
        expect((await jobs.settled({ queues: [QUEUE], timeoutMs: 5_000 })).completed).toBe(2)
        expect(Date.now() - started).toBeGreaterThanOrEqual(500)
      } finally {
        await queue.removeJobScheduler('nightly')
        await queue.close()
        await jobs.close()
      }
    }, 60_000)
  })
}

// Last: after the worker above has stopped, so its shutdown stays silent too.
afterAll(() => {
  configureLog({ level })
  for (const [name, value] of [['VALKEY_URL', saved.url], ['VALKEY_PREFIX', saved.prefix]] as const) {
    if (value == null) delete process.env[name]
    else process.env[name] = value
  }
})
