/** The one connection the part works on: the commands go as they are, the client puts the key prefix on every key. */
export interface TestValkeyClient {
  call: (name: string, ...args: Array<string | number>) => Promise<unknown>
  quit: () => Promise<unknown>
}

/** Opens the connection whose client puts `keyPrefix` on every key of a command. */
export interface TestValkeyConnect {
  (keyPrefix: string): Promise<TestValkeyClient>
}

/** How the part reaches the store; every member read from the environment when absent. */
export interface TestValkeyOptions {
  /** The store; `VALKEY_URL` when absent. */
  url?: string
  /** The key prefix; `VALKEY_PREFIX` (the test stack's) when absent. */
  prefix?: string
  /** The connection; the redis client the stack's own processes use when absent. */
  connect?: TestValkeyConnect
}

export interface TestValkeySetOptions {
  /** How long the key lives, in seconds; for ever when absent. */
  seconds?: number
}

/** One argument of a command: text and numbers as they are. */
export type TestValkeyArgument = string | number

/**
 * The key-value store of the test stack, written and read directly — what a job, another area or an outside system would
 * have left there. It is the store the stack's own processes use, and every key is the stack's: a key is named WITHOUT
 * the prefix (`<resource>:<id>` for a record of the application), the prefix is put on by the part. No command reaches a
 * key of another prefix, and none empties the server.
 */
export interface TestValkeyKit {
  /** What stands before every key on the server. */
  prefix: () => string
  /** The value under a key as text; null where there is none. A record of the application is JSON. */
  get: (key: string) => Promise<string | null>
  /** Write a value: text as it is, anything else as JSON — the way the application's records are kept. */
  set: (key: string, value: unknown, opts?: TestValkeySetOptions) => Promise<void>
  /** Remove keys; how many there were. */
  del: (...keys: string[]) => Promise<number>
  /** The stack's keys matching a glob pattern, every one when absent — named without the prefix. */
  keys: (pattern?: string) => Promise<string[]>
  /**
   * One data command (`hset`, `lpush`, `zadd`, `xadd`, `expire`, `incr`, …) with its arguments as the server takes them,
   * the keys without the prefix. Throws `TestKitMisconfigured` for any other command: the server's own, scripts, blocking
   * reads, transactions.
   */
  command: (name: string, ...args: TestValkeyArgument[]) => Promise<unknown>
  /** Close the connection; idempotent. A later call connects again. */
  close: () => Promise<void>
}
