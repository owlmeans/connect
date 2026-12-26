import type { QueueDeclaration } from '@owlmeans/queue'

/** How the jobs part reaches the broker; every member read from the environment when absent. */
export interface TestJobsOptions {
  /** The broker; `VALKEY_URL` when absent. */
  url?: string
  /** The key prefix; `VALKEY_PREFIX` (the test stack's) when absent. */
  prefix?: string
  /** The project's queue registry (`queues` of its backend package); more can be added with `use`. */
  queues?: readonly QueueDeclaration[]
  /** How long `run` waits by default; `TEST_JOB_TIMEOUT_MS` when absent. */
  timeoutMs?: number
}

/** The request a job's processor is handed — the queued entrypoint call, minus what only HTTP means. */
export interface TestJobRequest {
  /** The body the job's protocol declares (the record the work is about: `{ id }`). */
  body?: unknown
  params?: Record<string, unknown>
  query?: Record<string, unknown>
  headers?: Record<string, string | undefined>
}

export interface TestJobRunOptions {
  /** How long to wait for the job to end; the part's default when absent. */
  timeoutMs?: number
  /** The queue to enqueue on; the one of the registry that declares the job when absent. */
  queue?: string
}

/** How one job ended. */
export interface TestJobResult<T = unknown> {
  /** The broker's job id. */
  id: string
  queue: string
  /** The job's name — its protocol's alias. */
  name: string
  /** `completed`, or `failed` when the processor threw or replied with an error. */
  state: 'completed' | 'failed'
  /** What the processor answered — a queued entrypoint's reply `value`, else its return value. */
  value?: T
  /** The reply's outcome word, when the processor gave one. */
  outcome?: string
  /** Why it failed: the processor's error, rebuilt as its original class where the broker could. */
  error?: Error
}

/** How `settled` waits for the project's queues to go quiet. */
export interface TestJobsSettleOptions {
  /** The queues to watch, by name; every queue the part was given when absent. */
  queues?: readonly string[]
  /** How long nothing may be waiting, active or delayed before the queues count as settled; 300 ms when absent. */
  quietMs?: number
  /** How long to wait in all; the part's default (`TEST_JOB_TIMEOUT_MS`, 30 s) when absent. */
  timeoutMs?: number
}

/**
 * What the watched queues hold once they settled, summed over them: the jobs enqueued since the test began
 * (`kit.reset()`, or `fresh`), a schedule's own runs left out; without either, every job the run's stack kept since it
 * came up. A queue that removes its finished jobs keeps none. One answer before an action and one after count that action's jobs.
 */
export interface TestJobsSettled {
  completed: number
  failed: number
}

/**
 * Runs a named job of the project's job registry inside the test stack: enqueued on the stack's broker under
 * its key prefix, processed by the stack's own worker, awaited to its end.
 */
export interface TestJobsKit {
  /** Add queue declarations — the project's `queues` registry; a queue already given by name is kept. */
  use: (queues: readonly QueueDeclaration[]) => void
  /**
   * Enqueue the job (`job:…` alias, or its protocol) with `request` and wait until it ends. A failed job is a
   * result (`state: 'failed'`), never a throw. Throws `TestKitMisconfigured` without a broker, a prefix or a
   * queue declaring the job (naming the declared ones), and `TestJobTimeout` when it did not end in time.
   */
  run: <T = unknown>(job: string | { alias: string }, request?: TestJobRequest, opts?: TestJobRunOptions) => Promise<TestJobResult<T>>
  /**
   * Wait until the project's queues are quiet: polls the broker's counts (the producer connection `run` opens, under the
   * stack's prefix) until no job of the watched queues is waiting, active or delayed for `quietMs` — a schedule's next
   * run, which always waits, is not one — then answers their
   * completed and failed counts — what a test awaits after an action that enqueues work it does not name (a producer's
   * job, a schedule's run) before it reads the result. Throws `TestKitMisconfigured` without a broker, a prefix or a
   * queue (naming the declared ones), and `TestJobTimeout` when the queues did not settle in time.
   */
  settled: (opts?: TestJobsSettleOptions) => Promise<TestJobsSettled>
  /** A test begins here: from now on `settled` counts only the jobs enqueued after this. `kit.reset()` calls it. */
  fresh: () => void
  /** The job names the given queues declare, by queue. */
  declared: () => Record<string, string[]>
  /** Release the broker connections; idempotent. A later `run` connects again. */
  close: () => Promise<void>
}
