import type { PackageAdvisories, PackageFetch } from '@owlmeans/package-inspector'

export interface OsvAdvisoriesOptions {
  /** Default: the global `fetch`. */
  fetch?: PackageFetch
  /** Default `OSV_API_URL`. */
  apiUrl?: string
  /** The OSV ecosystem the coordinates belong to. Default `OSV_ECOSYSTEM` (`npm`). */
  ecosystem?: string
  /** Per request. Default `OSV_TIMEOUT`. */
  timeoutMs?: number
  /** Default `OSV_RETRIES`. */
  retries?: number
  /** Default `OSV_USER_AGENT`. */
  userAgent?: string
  /** Default `OSV_BATCH_SIZE` (≤ 1000). */
  batchSize?: number
  /** Default `OSV_MAX_PAGES`. */
  maxPages?: number
  /** Default `OSV_MAX_DETAILS`. */
  maxDetails?: number
  /** Default `OSV_DETAIL_CONCURRENCY`. */
  detailConcurrency?: number
  /** Default `OSV_CACHE_TTL`; `0` disables the details cache. */
  cacheTtlMs?: number
}

/** OSV.dev behind `@owlmeans/package-inspector`'s `PackageAdvisories` port (`id` `'osv'`). */
export interface OsvAdvisories extends PackageAdvisories {}
