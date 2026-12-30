/** Every scratch schema a reset may empty starts so (`test_<level>`). */
export const TEST_SCHEMA_PREFIX = 'test_'

/** The variable the database address is read from, as the target's backend reads it. */
export const TEST_DATABASE_URL_ENV = 'DATABASE_URL'

/** The migrations ledger a reset never empties (`@owlmeans/postgres-resource`'s `DEF_MIGRATIONS_TABLE`). */
export const TEST_MIGRATIONS_TABLE = '_owlmeans_migrations'

/**
 * The auth tables of a generated application a reset never empties: its session registry and its auth cache
 * (the template's `lib/auth-session.ts` and `lib/auth-cache.ts`). They hold the running api's own sign-in
 * state, created once at first use — emptied under a live stack, a signed-in page loses its session mid-test.
 */
export const TEST_AUTH_TABLES: readonly string[] = Object.freeze(['owl_auth_session', 'owl_auth_cache'])

/** The column types whose value is written as JSON. */
export const TEST_JSON_TYPES: readonly string[] = Object.freeze(['json', 'jsonb'])

/** The most values one statement carries (Postgres numbers them in two bytes): more rows go in several, in one transaction. */
export const TEST_INSERT_VALUES = 65_535

/** How many connections the kit opens at most. */
export const TEST_DATA_POOL_SIZE = 2

/**
 * Postgres' "deadlock detected" (`deadlock_detected`): the server ended this statement so another transaction could go
 * on. Nothing of it was applied — it is run again.
 */
export const TEST_DEADLOCK_CODE = '40P01'

/** How many more times a reset's truncate is run after the server ended it for a deadlock. */
export const TEST_RESET_RETRIES = 4

/** The wait before each such run, in milliseconds, multiplied by the run's number. */
export const TEST_RESET_RETRY_MS = 200
