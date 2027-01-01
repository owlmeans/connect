import type { TestSeedHook } from '../types.js'

/** Data from before a change, and what the change does to it. */
export interface TestUpgrade {
  /**
   * The migrations that run again, by the name the source registers them under (`resource.migration('<name>', …)`): a
   * schema made anew counts every one as applied. None — the change is one of the tables alone.
   */
  migrations: readonly string[]
  /**
   * Puts the tables back to what they were before the change and writes the rows of that time: drops the constraint or the
   * column it brought, adds the one it took away, inserts what was stored then. All of it or nothing.
   */
  before: TestSeedHook
}

/** Where an application's server is started over a schema, once. */
export interface TestServerStart {
  /** The tree's root; the working directory when absent. */
  root?: string
  url: string
  schema: string
  /** The apps of the stack, by name: whose api is started where the application has no main one. */
  apps?: readonly string[]
  /** How long it may take; `TEST_UPGRADE_START_MS` when absent. */
  timeoutMs?: number
}

export interface TestServerStarter {
  /**
   * Starts the application's server over the schema, waits until it says it is ready, and ends it: what a release does to
   * the stored data. Throws `TestUpgradeFailed` with the reason it gave.
   */
  once: (start: TestServerStart) => Promise<void>
}
