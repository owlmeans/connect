/** The source id the deps.dev adapter reports under (`unavailable` findings). */
export const DEPSDEV_INSIGHTS = 'deps.dev'

/** deps.dev's API (v3). */
export const DEPSDEV_API_URL = 'https://api.deps.dev'

/** The package system the names belong to by default. */
export const DEPSDEV_SYSTEM = 'npm'

/** Milliseconds before one request (headers and body) is abandoned. */
export const DEPSDEV_TIMEOUT = 10_000

/** Retries of a throttled (429) or briefly unavailable (502–504) request. */
export const DEPSDEV_RETRIES = 3

/** The cap of one answer. */
export const DEPSDEV_MAX_BYTES = 2 * 1024 * 1024

/** How long an answer is reused, in ms; `0` disables the cache. */
export const DEPSDEV_CACHE_TTL = 10 * 60_000

/** The most answers kept. */
export const DEPSDEV_CACHE_SIZE = 5_000

/** The `user-agent` every request carries unless the options name another. */
export const DEPSDEV_USER_AGENT = '@owlmeans/package-insights-depsdev'

/** deps.dev's relation of a release to its source repository. */
export const DEPSDEV_SOURCE_RELATION = 'SOURCE_REPO'

/** deps.dev's relation of a release to its issue tracker. */
export const DEPSDEV_ISSUES_RELATION = 'ISSUE_TRACKER'

/** The provenance of a relation read from the package's own metadata only — not attested. */
export const DEPSDEV_UNVERIFIED_PROVENANCE = 'UNVERIFIED_METADATA'
