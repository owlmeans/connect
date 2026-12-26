/** The registry id the npm adapter registers under in the package inspector host. */
export const NPM_REGISTRY = 'npm'

/** The tag of the version an installer picks by default. */
export const NPM_LATEST_TAG = 'latest'

/** The public npm registry: packuments at `/<name>`, a version's document at `/<name>/<version>`. */
export const NPM_REGISTRY_URL = 'https://registry.npmjs.org'

/** npm's download counts API: `/downloads/point/<period>/<names>`. */
export const NPM_DOWNLOADS_URL = 'https://api.npmjs.org'

/** The public page of a package: `<url>/<name>`. */
export const NPM_PACKAGE_PAGE_URL = 'https://www.npmjs.com/package'

/** The period every count covers. */
export const NPM_DOWNLOADS_PERIOD = 'last-week'

/** The most unscoped names one bulk downloads call accepts; scoped names are never bulk. */
export const NPM_BULK_LIMIT = 128

/** Bulk downloads calls in flight at once — npm's download counts API throttles bursts. */
export const NPM_BULK_CONCURRENCY = 2

/** Single scoped downloads calls in flight at once. */
export const NPM_SCOPED_CONCURRENCY = 2

/** How many times a throttled (429) or briefly unavailable request is retried. */
export const NPM_RETRIES = 3

/** The statuses that are retried. */
export const NPM_RETRY_STATUSES: readonly number[] = Object.freeze([429, 502, 503, 504])

/** The first backoff without a `retry-after`, in ms; it doubles per retry. */
export const NPM_RETRY_BACKOFF = 1_000

/** The longest single wait before a retry, in ms, whatever `retry-after` says. */
export const NPM_RETRY_MAX_WAIT = 10_000

/** Milliseconds before one request (headers and body) is abandoned. */
export const NPM_TIMEOUT = 10_000

/** The packument is read up to this many bytes; a larger one is read through the latest version's document. */
export const NPM_MAX_DOCUMENT_BYTES = 4 * 1024 * 1024

/** The cap of a version document, a downloads answer and a repository manifest. */
export const NPM_MAX_SMALL_BYTES = 1024 * 1024

/**
 * The packument is read up to this many bytes for its version list (`versions`) — the full document
 * carries every version's date; a larger one is read through the abbreviated document (no dates).
 */
export const NPM_MAX_VERSIONS_BYTES = 48 * 1024 * 1024

/** The media type of npm's abbreviated packument — versions, dist and deprecation, no dates or readme. */
export const NPM_ABBREVIATED_ACCEPT = 'application/vnd.npm.install-v1+json'

/** How long a packument read whole (within `maxDocumentBytes`) is reused by the next member, in ms. */
export const NPM_DOCUMENT_CACHE_TTL = 60_000

/** The most packuments kept for reuse. */
export const NPM_DOCUMENT_CACHE_SIZE = 8

/** npm's search API: `<registry>/-/v1/search?text=…&size=…`. */
export const NPM_SEARCH_PATH = '/-/v1/search'

/** How many results `search` returns by default. */
export const NPM_SEARCH_SIZE = 20

/** The most results npm's search answers in one call. */
export const NPM_SEARCH_MAX_SIZE = 250

/** npm's bulk advisories API: `POST <registry>/-/npm/v1/security/advisories/bulk` with `{ "<name>": ["<version>"] }`. */
export const NPM_ADVISORIES_PATH = '/-/npm/v1/security/advisories/bulk'

/** The most names one bulk advisories call carries. */
export const NPM_ADVISORIES_BATCH = 100

/** The CWE npm (GitHub) advisories mark malware with — "Embedded Malicious Code". */
export const NPM_MALICIOUS_CWE = 'CWE-506'

/** A release archive larger than this is refused by `tarball`. */
export const NPM_MAX_TARBALL_BYTES = 16 * 1024 * 1024

/**
 * Packages Bun runs install scripts for by default — a short, vendored excerpt of Bun's default
 * trusted dependencies, each name checked present in
 * https://github.com/oven-sh/bun/blob/main/src/install/default-trusted-dependencies.txt
 * (revision fee33bce9c99, 2026-11-20). Only names on that list may stand here; keep it short.
 */
export const BUN_DEFAULT_TRUSTED_DEPENDENCIES: readonly string[] = Object.freeze([
  '@discordjs/opus', '@prisma/client', '@prisma/engines', '@sentry/profiling-node', '@serialport/bindings-cpp', 'argon2', 'bcrypt',
  'better-sqlite3', 'bufferutil', 'canvas', 'cpu-features', 'cypress', 'deasync', 'electron', 'esbuild', 'isolated-vm', 'keytar',
  'leveldown', 'lmdb', 'msgpackr-extract', 'node-pty', 'node-sass', 'nx', 'prisma', 'puppeteer', 're2', 'sharp', 'sodium-native',
  'sqlite3', 'ssh2', 'utf-8-validate', 'vue-demi', 'zeromq',
])

/** The documentation index pages read from a package's repository (its directory first, then the root). */
export const NPM_REPOSITORY_DOCS_FILES: readonly string[] = Object.freeze(['docs/README.md', 'docs/index.md', 'examples/README.md'])

/** A readme longer than this is cut (`readmeTruncated`). */
export const NPM_MAX_README_CHARS = 64_000

/** The readme files tried in a repository when the packument was too large to carry its readme. */
export const NPM_README_FILES: readonly string[] = Object.freeze(['README.md', 'readme.md'])

/** How many neighbours `neighbours` returns. */
export const NPM_MAX_NEIGHBOURS = 5

/** How many name variants are priced by downloads. */
export const NPM_MAX_VARIANTS = 1024

/** How many scoped variants are looked up — each one is a call of its own. */
export const NPM_MAX_SCOPED_LOOKUPS = 8

/** How long a download count is reused, in ms; `0` disables the cache. */
export const NPM_CACHE_TTL = 10 * 60_000

/** The most download counts kept. */
export const NPM_CACHE_SIZE = 20_000

/** The `user-agent` every request carries unless the options name another. */
export const NPM_USER_AGENT = '@owlmeans/package-registry-npm'

/** The version npm publishes over a removed malicious package's name. */
export const NPM_HOLDING_VERSION = '0.0.1-security'

/** The description of npm's security holding packages. */
export const NPM_HOLDING_DESCRIPTION = 'security holding package'

/** The lifecycle scripts npm runs while a package is installed. */
export const NPM_INSTALL_SCRIPTS: readonly string[] = Object.freeze(['preinstall', 'install', 'postinstall'])

/** Where GitHub serves a repository's raw files: `<url>/<owner>/<name>/<ref>/<path>`. */
export const GITHUB_RAW_URL = 'https://raw.githubusercontent.com'

export const GITHUB_URL = 'https://github.com'

/** GitLab's web host; raw files at `<url>/<path>/-/raw/<ref>/<file>`. */
export const GITLAB_URL = 'https://gitlab.com'

/** The repository hosts whose manifests the adapter reads. */
export enum RepositoryHost {
  GitHub = 'github',
  GitLab = 'gitlab',
}
