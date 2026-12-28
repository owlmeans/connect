import type {
  PackageCoordinate, PackageAdvisory, PackageFetch, PackageInspectorOptions, PackageRegistry, PackageRelations, PackageSearchOptions,
  PackageSearchResult, PackageTarball, PackageVersions,
} from '@owlmeans/package-inspector'

/** The one call the adapter makes — `fetch`, or a stand-in a test injects. */
export interface NpmFetch extends PackageFetch {}

/** Where repository manifests are read from — the public hosts unless a test points elsewhere. */
export interface NpmRepositoryHosts {
  /** GitHub's raw file host. Default `GITHUB_RAW_URL`. */
  githubRaw?: string
  /** GitLab's host (raw files under `/-/raw/`). Default `GITLAB_URL`. */
  gitlab?: string
}

export interface NpmRegistryOptions {
  /** Default: the global `fetch`. */
  fetch?: NpmFetch
  /** Default `NPM_REGISTRY_URL`. */
  registryUrl?: string
  /** Default `NPM_DOWNLOADS_URL`. */
  downloadsUrl?: string
  repositoryHosts?: NpmRepositoryHosts
  /** Per request, headers and body. Default `NPM_TIMEOUT`. */
  timeoutMs?: number
  /** Default `NPM_USER_AGENT`. */
  userAgent?: string
  /** Retries of a throttled (429) or briefly unavailable (502–504) request. Default `NPM_RETRIES`. */
  retries?: number
  /** Default `NPM_MAX_NEIGHBOURS`. */
  maxNeighbours?: number
  /** Default `NPM_MAX_VARIANTS`. */
  maxVariants?: number
  /** Default `NPM_MAX_SCOPED_LOOKUPS`. */
  maxScopedLookups?: number
  /** Default `NPM_MAX_DOCUMENT_BYTES`. */
  maxDocumentBytes?: number
  /** Default `NPM_MAX_README_CHARS`. */
  maxReadmeChars?: number
  /** Default `NPM_CACHE_TTL`; `0` disables the download count cache. */
  cacheTtlMs?: number
  /** The packument read for `versions`. Default `NPM_MAX_VERSIONS_BYTES`. */
  maxVersionsBytes?: number
  /** The largest archive `tarball` reads. Default `NPM_MAX_TARBALL_BYTES`. */
  maxTarballBytes?: number
  /** Default `NPM_SEARCH_SIZE`. */
  searchSize?: number
  /** Names whose install hooks are trusted. Default `BUN_DEFAULT_TRUSTED_DEPENDENCIES`. */
  trustedInstallScripts?: readonly string[]
}

/** The npm registry behind `@owlmeans/package-inspector`'s port — every optional member implemented. */
export interface NpmRegistry extends PackageRegistry {
  search: (text: string, options?: PackageSearchOptions) => Promise<PackageSearchResult[]>
  versions: (name: string) => Promise<PackageVersions | null>
  advisories: (batch: PackageCoordinate[]) => Promise<PackageAdvisory[]>
  tarball: (name: string, version: string) => Promise<PackageTarball | null>
  relations: (name: string, version?: string) => Promise<PackageRelations | null>
  trustedInstallScripts: readonly string[]
}

export interface AppendNpmRegistryOptions extends NpmRegistryOptions, Omit<PackageInspectorOptions, 'registry'> {}
