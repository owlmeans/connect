import type { TestServerStarter, TestUpgrade } from './upgrade/types.js'

/** What one query answered. */
export interface TestQueryResult {
  rows: Record<string, unknown>[]
  rowCount: number
}

/** One row to write: the values by column name. An absent (or `undefined`) one is the column's default. */
export interface TestRow {
  [column: string]: unknown
}

/** One column of a table of the scratch schema. */
export interface TestColumn {
  name: string
  /** The type as Postgres writes it: `text`, `timestamp with time zone`, `jsonb`, `text[]`, an enumeration's name. */
  type: string
  nullable: boolean
  /** The default's expression; null where the column has none — a value has to be given then, unless it is nullable. */
  default: string | null
}

/** What a seed hook is handed: the scratch schema and a query running inside it (`search_path`). */
export interface TestSeedContext {
  schema: string
  query: (sql: string, params?: readonly unknown[]) => Promise<TestQueryResult>
}

/** Re-creates a level's base data after a reset — the test author's `tests/kit/seed.ts`. */
export interface TestSeedHook {
  (ctx: TestSeedContext): Promise<void> | void
}

export interface TestDataOptions {
  /** The database; `DATABASE_URL` when absent. */
  url?: string
  /** The scratch schema; `VIABLE_TEST_DB_SCHEMA` when absent. It must start with `test_`. */
  schema?: string
  /** Tables a reset leaves alone, beside the migrations table and the auth tables (`TEST_AUTH_TABLES`). */
  keep?: readonly string[]
  /** Seed hooks run after every reset, in order. */
  seed?: readonly TestSeedHook[]
  /** The apps of the stack, by name: whose server `upgrade` starts where the application has no main one. */
  apps?: () => readonly string[]
  /** What starts the application's server for `upgrade`; the tree's own build when absent. */
  server?: TestServerStarter
}

export interface TestResetResult {
  schema: string
  /** The tables emptied. */
  truncated: string[]
  /** How many seed hooks ran. */
  seeded: number
}

/** The scratch schema of a test level: emptied and re-seeded between tests. */
export interface TestDataKit {
  /** Add a seed hook, run after every reset. */
  seed: (hook: TestSeedHook) => void
  /**
   * Empty every table of the scratch schema (identities restarted; the migrations table, the auth
   * session and cache tables and `keep` left alone), then run the seed hooks. Refuses a schema that does
   * not start with `test_`.
   */
  reset: () => Promise<TestResetResult>
  /** The tables of the scratch schema. */
  tables: () => Promise<string[]>
  /** One query inside the scratch schema. */
  query: (sql: string, params?: readonly unknown[]) => Promise<TestQueryResult>
  /**
   * Write rows straight into a table of the scratch schema — a start no screen or call of the application makes: an
   * earlier day, a given state, what another area would have left. Answers the stored rows, in the order given, with
   * every column (ids and defaults included). Dates go in as they are; for a json column an object, a list, a number or
   * a flag is written as JSON, and text that already is JSON as it stands. Several rows go in together or not at all.
   * Throws `TestKitMisconfigured` naming the tables or the columns there are where one named does not exist.
   */
  insert: (table: string, rows: TestRow | readonly TestRow[]) => Promise<Record<string, unknown>[]>
  /** The columns of a table of the scratch schema, in their order. Throws `TestKitMisconfigured` naming the tables there are. */
  columns: (table: string) => Promise<TestColumn[]>
  /**
   * Data from before a change, brought over it as a release brings it: takes `migrations` out of the ledger, runs `before`
   * (in one transaction with it), then starts the application's own server once over the schema — its pending migrations
   * run, its tables are brought in line — and ends it. The running stack stays up and serves what came of it. Throws
   * `TestKitMisconfigured` naming the migrations there are where one named was never applied, `TestUpgradeFailed` with the
   * application's own reason where it does not start.
   */
  upgrade: (upgrade: TestUpgrade) => Promise<void>
  /** Close the connections; idempotent. */
  close: () => Promise<void>
}
