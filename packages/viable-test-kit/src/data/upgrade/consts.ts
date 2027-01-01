/** The api of the application's main app and what its build emits, from the tree's root. */
export const TEST_API_DIR = 'sources/api'
export const TEST_API_SCRIPT = 'dist/index.js'

/** The api of another app of the application: `sources/<app>-api`. */
export const TEST_APP_API_SUFFIX = '-api'

/** The variables a started api reads its place from, as the application's own configuration names them. */
export const TEST_API_PORT_ENV = 'BACKEND_PORT'
export const TEST_API_BASE_ENV = 'BACKEND_BASE_URL'
export const TEST_API_SCHEMA_ENV = 'DATABASE_SCHEMA'
export const TEST_API_SECRET_ENV = 'APP_SECRET'

/** What tells this process from the application's own ones. */
export const TEST_UPGRADE_MARKER = '--viable-test-upgrade'

/** How long one start may take — every table is brought in line in it —, how often it is asked, and how long one answer may take. */
export const TEST_UPGRADE_START_MS = 90_000
export const TEST_UPGRADE_POLL_MS = 250
export const TEST_UPGRADE_ASK_MS = 2_000

/** How long the process may take to end by itself. */
export const TEST_UPGRADE_STOP_MS = 2_000

/** The most characters of the process's own output an error quotes: its end. */
export const TEST_UPGRADE_LOG_CHARS = 2_000
