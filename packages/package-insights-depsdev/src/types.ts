import type { PackageFetch, PackageInsights } from '@owlmeans/package-inspector'

export interface DepsDevInsightsOptions {
  /** Default: the global `fetch`. */
  fetch?: PackageFetch
  /** Default `DEPSDEV_API_URL`. */
  apiUrl?: string
  /** The deps.dev system of the names (`npm`, `pypi`, …). Default `DEPSDEV_SYSTEM`. */
  system?: string
  /** Per request. Default `DEPSDEV_TIMEOUT`. */
  timeoutMs?: number
  /** Default `DEPSDEV_RETRIES`. */
  retries?: number
  /** Default `DEPSDEV_USER_AGENT`. */
  userAgent?: string
  /** Default `DEPSDEV_CACHE_TTL`; `0` disables the cache. */
  cacheTtlMs?: number
}

/** deps.dev behind `@owlmeans/package-inspector`'s `PackageInsights` port (`id` `'deps.dev'`). */
export interface DepsDevInsights extends PackageInsights {}
