/** The source id the OSV adapter reports advisories under (`PackageAdvisory.source`, `unavailable` findings). */
export const OSV_ADVISORIES = 'osv'

/** OSV.dev's API. */
export const OSV_API_URL = 'https://api.osv.dev'

/** `POST <api>/v1/querybatch` — every advisory id affecting each query. */
export const OSV_QUERYBATCH_PATH = '/v1/querybatch'

/** `GET <api>/v1/vulns/<id>` — one advisory's details (severity, summary, aliases, affected ranges). */
export const OSV_VULN_PATH = '/v1/vulns'

/** The public page of an advisory: `<url>/<id>`. */
export const OSV_VULNERABILITY_PAGE = 'https://osv.dev/vulnerability'

/** The ecosystem the coordinates are asked in by default. */
export const OSV_ECOSYSTEM = 'npm'

/** Queries per querybatch call (OSV accepts up to 1000). */
export const OSV_BATCH_SIZE = 100

/** Follow-up rounds for a query OSV pages (`next_page_token`); more pages than this fail the call. */
export const OSV_MAX_PAGES = 3

/** Advisory details read per call at most; more fail the call rather than answer incompletely. */
export const OSV_MAX_DETAILS = 500

/** Advisory details read at once. */
export const OSV_DETAIL_CONCURRENCY = 4

/** Milliseconds before one request (headers and body) is abandoned. */
export const OSV_TIMEOUT = 15_000

/** Retries of a throttled (429) or briefly unavailable (502–504) request. */
export const OSV_RETRIES = 3

/** The cap of a querybatch answer. */
export const OSV_MAX_BATCH_BYTES = 8 * 1024 * 1024

/** The cap of one advisory's details. */
export const OSV_MAX_VULN_BYTES = 1024 * 1024

/** How long an advisory's details are reused, in ms; `0` disables the cache. */
export const OSV_CACHE_TTL = 60 * 60_000

/** The most advisory details kept. */
export const OSV_CACHE_SIZE = 5_000

/** The `user-agent` every request carries unless the options name another. */
export const OSV_USER_AGENT = '@owlmeans/package-advisories-osv'

/** The id prefix of the OpenSSF malicious-packages reports OSV carries. */
export const OSV_MALICIOUS_PREFIX = 'MAL-'

/** The CWE of a malware advisory ("Embedded Malicious Code") — GitHub's "Malicious Package in …" entries. */
export const OSV_MALICIOUS_CWE = 'CWE-506'
