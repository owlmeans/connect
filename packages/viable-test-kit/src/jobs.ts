import type { JobEnvelope, JobState, QueueDeclaration } from '@owlmeans/queue'
import type { Config, Context } from '@owlmeans/redis-queue'
import { TestJobTimeout, TestKitMisconfigured } from './errors.js'
import {
  TEST_JOB_TIMEOUT_MS, TEST_JOBS_POLL_MS, TEST_JOBS_QUIET_MS, TEST_JOBS_SERVICE, TEST_SCHEDULED_JOB_ID, TEST_VALKEY_PREFIX_ENV, TEST_VALKEY_URL_ENV,
} from './jobs/consts.js'
import type {
  TestJobRequest, TestJobResult, TestJobRunOptions, TestJobsKit, TestJobsOptions, TestJobsSettled,
} from './jobs/types.js'
import type { BrokerAddress, ProducerContext, RedisClients } from './jobs/types.local.js'

/**
 * The jobs part: a producer of the project's own queues, on the broker and key prefix of the test stack, so
 * the stack's worker takes what a test enqueues. The broker packages load on the first `run` only — a test
 * that never runs a job never opens a connection.
 */
export const createTestJobsKit = (opts: TestJobsOptions = {}): TestJobsKit => {
  const queues = new Map<string, QueueDeclaration>()
  let producer: Promise<ProducerContext> | null = null
  /** When this test began (`fresh`): a job enqueued before it is another test's. Unset, every kept job counts. */
  let since: number | null = null

  const use: TestJobsKit['use'] = declarations => {
    let added = false
    for (const queue of declarations) {
      if (queues.has(queue.name)) continue
      queues.set(queue.name, queue)
      added = true
    }
    // A context declares its queues once: the next run builds one that knows the new ones.
    if (added && producer != null) void close()
  }
  use(opts.queues ?? [])

  const declared: TestJobsKit['declared'] = () =>
    Object.fromEntries([...queues.values()].map(queue => [queue.name, [...queue.jobs]]))

  const setting = (given: string | undefined, name: string): string | undefined => {
    const value = given ?? process.env[name]?.trim()

    return value == null || value === '' ? undefined : value
  }

  const addressOf = (url: string): BrokerAddress => {
    let parsed: URL
    try {
      parsed = new URL(url)
    } catch {
      throw new TestKitMisconfigured(`${TEST_VALKEY_URL_ENV} is not a URL`)
    }
    const dbIndex = parsed.pathname.replace(/^\//, '')

    return {
      host: parsed.hostname,
      port: parsed.port !== '' ? Number(parsed.port) : 6379,
      ...(parsed.username !== '' ? { user: decodeURIComponent(parsed.username) } : {}),
      ...(parsed.password !== '' ? { secret: decodeURIComponent(parsed.password) } : {}),
      ...(dbIndex !== '' ? { dbIndex } : {}),
    }
  }

  /** A producer context exactly as the target's api builds one: the redis service, the declared queues. */
  const connect = async (): Promise<ProducerContext> => {
    const url = setting(opts.url, TEST_VALKEY_URL_ENV)
    if (url == null) throw new TestKitMisconfigured(`${TEST_VALKEY_URL_ENV} is not set — the project has no broker for its jobs`)
    const prefix = setting(opts.prefix, TEST_VALKEY_PREFIX_ENV)
    if (prefix == null) {
      throw new TestKitMisconfigured(`${TEST_VALKEY_PREFIX_ENV} is not set — jobs run against a test stack, whose worker consumes under its prefix`)
    }
    const address = addressOf(url)
    const [{ config, makeServerContext }, { appendRedis, DEFAULT_ALIAS: REDIS_ALIAS }, { declareQueue }, { appendRedisQueue }] =
      await Promise.all([
        import('@owlmeans/server-context'), import('@owlmeans/redis'), import('@owlmeans/queue'), import('@owlmeans/redis-queue'),
      ])
    const cfg = config<Config>(TEST_JOBS_SERVICE, {
      dbs: [{
        service: REDIS_ALIAS,
        alias: REDIS_ALIAS,
        host: address.host,
        port: address.port,
        ...(address.user != null ? { user: address.user } : {}),
        ...(address.secret != null ? { secret: address.secret } : {}),
        schema: prefix,
        ...(address.dbIndex != null ? { meta: { dbIndex: address.dbIndex } } : {}),
      }],
    })
    for (const queue of queues.values()) {
      declareQueue(cfg, queue.name, queue.jobs, {
        ...(queue.worker != null ? { worker: queue.worker } : {}),
        ...(queue.defaults != null ? { defaults: queue.defaults } : {}),
      })
    }
    const context = makeServerContext<Config, Context>(cfg)
    appendRedis(context)
    // A producer only: no queue is listened to, so this process never takes a job the stack's worker should.
    appendRedisQueue(context)
    context.configure()
    await context.init()
    const appended = context as unknown as ProducerContext
    const used = new Set<string>()

    return {
      jobs: (queue => {
        if (queue != null) used.add(queue)

        return appended.jobs(queue)
      }) as ProducerContext['jobs'],
      close: async () => {
        for (const queue of used) await appended.jobs(queue).close().catch(() => undefined)
        const redis = context.service(REDIS_ALIAS) as unknown as RedisClients
        for (const client of Object.values(redis.clients)) await client?.quit().catch(() => undefined)
      },
    }
  }

  const queueOf = (alias: string, named?: string): string => {
    if (queues.size === 0) {
      throw new TestKitMisconfigured('no job queues — give the project\'s registry: kit.jobs.use(queues) (its backend package\'s `queues`)')
    }
    const all = Object.entries(declared()).map(([name, jobs]) => `${name}: ${jobs.join(', ') || '-'}`).join('; ')
    const queue = named != null ? queues.get(named) : [...queues.values()].find(entry => entry.jobs.includes(alias))
    if (queue == null || !queue.jobs.includes(alias)) {
      throw new TestKitMisconfigured(`no queue${named != null ? ` "${named}"` : ''} declares the job "${alias}" (${all})`)
    }

    return queue.name
  }

  /** A queued entrypoint replies `{ value?, outcome?, error? }`; any other processor's return value is the value. */
  const isReply = (result: unknown): result is { value?: unknown, outcome?: string, error?: unknown } =>
    result != null && typeof result === 'object' && !Array.isArray(result)
    && Object.keys(result).every(key => key === 'value' || key === 'outcome' || key === 'error')

  const asError = (error: unknown): Error => error instanceof Error ? error : new Error(String(error))

  const run: TestJobsKit['run'] = async <T = unknown>(
    job: string | { alias: string }, request: TestJobRequest = {}, runOpts: TestJobRunOptions = {},
  ): Promise<TestJobResult<T>> => {
    const alias = typeof job === 'string' ? job : job?.alias
    if (typeof alias !== 'string' || alias === '') throw new TestKitMisconfigured('kit.jobs.run needs a job name (its protocol\'s alias)')
    const queue = queueOf(alias, runOpts.queue)
    const timeoutMs = runOpts.timeoutMs ?? opts.timeoutMs ?? TEST_JOB_TIMEOUT_MS
    const envelope: JobEnvelope = {
      alias,
      ...(request.params != null ? { params: request.params } : {}),
      ...(request.body !== undefined ? { body: request.body } : {}),
      ...(request.query != null ? { query: request.query } : {}),
      ...(request.headers != null ? { headers: request.headers } : {}),
      enqueuedAt: new Date().toISOString(),
    }

    let timer: NodeJS.Timeout | undefined
    const late = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(new TestJobTimeout(`job "${alias}" on ${queue} did not end within ${timeoutMs} ms — is the stack's worker running?`))
      }, timeoutMs)
    })
    const work = async (): Promise<TestJobResult<T>> => {
      const jobs = (await (producer ??= connect())).jobs<JobEnvelope, unknown>(queue)
      const record = await jobs.create({ queue, name: alias, data: envelope })
      const { QueueTimeout } = await import('@owlmeans/queue')
      const id = record.id
      if (id == null) throw new Error(`the broker gave job "${alias}" no id`)
      const base = { id, queue, name: alias }
      try {
        const result = await jobs.wait(id, { timeout: timeoutMs })
        if (isReply(result) && result.error != null) return { ...base, state: 'failed', error: asError(result.error) }

        return isReply(result)
          ? {
              ...base,
              state: 'completed',
              ...(result.value !== undefined ? { value: result.value as T } : {}),
              ...(result.outcome != null ? { outcome: result.outcome } : {}),
            }
          : { ...base, state: 'completed', ...(result !== undefined ? { value: result as T } : {}) }
      } catch (error) {
        if (error instanceof QueueTimeout) {
          throw new TestJobTimeout(`job "${alias}" on ${queue} did not end within ${timeoutMs} ms — is the stack's worker running?`)
        }

        return { ...base, state: 'failed', error: asError(error) }
      }
    }
    try {
      return await Promise.race([work(), late])
    } catch (error) {
      // A broker that never answered: the next run connects afresh.
      if (error instanceof TestJobTimeout) await close()
      throw error
    } finally {
      clearTimeout(timer)
    }
  }

  /** The queues `settled` watches: the named ones, else every queue the part was given. */
  const watchedOf = (named?: readonly string[]): string[] => {
    if (queues.size === 0) {
      throw new TestKitMisconfigured('no job queues — give the project\'s registry: kit.jobs.use(queues) (its backend package\'s `queues`)')
    }
    if (named == null) return [...queues.keys()]
    const unknown = named.filter(name => !queues.has(name))
    if (unknown.length > 0) {
      throw new TestKitMisconfigured(`no queue ${unknown.map(name => `"${name}"`).join(', ')} in the registry (${[...queues.keys()].join(', ')})`)
    }

    return [...new Set(named)]
  }

  /** A run a schedule enqueued, never a request or a test. */
  const scheduled = (job: { id?: string }): boolean => job.id?.startsWith(TEST_SCHEDULED_JOB_ID) === true

  const fresh: TestJobsKit['fresh'] = () => { since = Date.now() }

  /** The kept jobs of one state: all of them, or — once a test has begun — those enqueued since. */
  const endedOf = async (context: ProducerContext, name: string, state: JobState, kept: number): Promise<number> => {
    if (since == null || kept === 0) return kept
    const from = since
    const { items } = await context.jobs(name).list({ state })

    return items.filter(job => !scheduled(job) && (job.createdAt == null || Date.parse(job.createdAt) >= from)).length
  }

  /** The delayed jobs somebody waits for: a schedule always holds its next run, which is no work of this test. */
  const pendingOf = async (context: ProducerContext, name: string, delayed: number, state: JobState): Promise<number> =>
    delayed === 0 ? 0 : (await context.jobs(name).list({ state })).items.filter(job => !scheduled(job)).length

  const settled: TestJobsKit['settled'] = async (settleOpts = {}) => {
    const names = watchedOf(settleOpts.queues)
    const quietMs = Math.max(0, settleOpts.quietMs ?? TEST_JOBS_QUIET_MS)
    const timeoutMs = settleOpts.timeoutMs ?? opts.timeoutMs ?? TEST_JOB_TIMEOUT_MS
    const deadline = Date.now() + timeoutMs
    let busy = 0
    const timedOut = (): TestJobTimeout => new TestJobTimeout(`the queues ${names.join(', ')} did not settle within ${timeoutMs} ms`
      + ` (${busy} job${busy === 1 ? '' : 's'} still waiting, active or delayed) — is the stack's worker running?`)

    let timer: NodeJS.Timeout | undefined
    let stopped = false
    const late = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => { stopped = true; reject(timedOut()) }, timeoutMs)
    })
    const work = async (): Promise<TestJobsSettled> => {
      const { JobState } = await import('@owlmeans/queue')
      let quietSince: number | null = null
      for (;;) {
        // Never connect again once the wait has ended: its close released the connection.
        if (stopped) throw timedOut()
        const context = await (producer ??= connect())
        // One queue after another: the redis service opens its client on a queue's first use, and two first uses
        // at once collide ("Cannot replace existing redis client").
        const counts: Array<Record<string, number>> = []
        for (const name of names) counts.push(await context.jobs(name).counts())
        busy = counts.reduce((sum, each) => sum + each[JobState.Waiting] + each[JobState.Active], 0)
        for (const [index, name] of names.entries()) busy += await pendingOf(context, name, counts[index][JobState.Delayed], JobState.Delayed)
        const now = Date.now()
        if (busy > 0) {
          quietSince = null
        } else {
          quietSince ??= now
          if (now - quietSince >= quietMs) {
            const ended = { completed: 0, failed: 0 }
            for (const [index, name] of names.entries()) {
              ended.completed += await endedOf(context, name, JobState.Completed, counts[index][JobState.Completed])
              ended.failed += await endedOf(context, name, JobState.Failed, counts[index][JobState.Failed])
            }

            return ended
          }
        }
        if (stopped || now >= deadline) throw timedOut()
        await new Promise(resolve => setTimeout(resolve, Math.min(TEST_JOBS_POLL_MS, Math.max(1, deadline - now))))
      }
    }
    try {
      return await Promise.race([work(), late])
    } catch (error) {
      // A broker that never answered: the next call connects afresh.
      if (error instanceof TestJobTimeout) await close()
      throw error
    } finally {
      stopped = true
      clearTimeout(timer)
    }
  }

  const close: TestJobsKit['close'] = async () => {
    const open = producer
    producer = null
    if (open == null) return
    await (await open.catch(() => null))?.close()
  }

  return { use, run, settled, fresh, declared, close }
}
