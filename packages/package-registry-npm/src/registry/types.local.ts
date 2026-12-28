import type {
  PackageAdvisory, PackageCoordinate, PackageDocument, PackageFacts, PackageHttp, PackageRelations, PackageSearchOptions, PackageSearchResult, PackageTarball,
  PackageVersions,
} from '@owlmeans/package-inspector'
import type { RepositoryLocator } from '../repository/types.js'
import type { NpmAbbreviated, NpmPackument, NpmVersion } from '../types.local.js'

export interface NpmFactsOptions {
  locator: RepositoryLocator
  maxReadmeChars: number
}

/** npm documents → the inspector's provider-neutral facts. */
export interface NpmFactsMapper {
  /**
   * The facts of `name` from its full packument, or — when the packument was too large to read —
   * from the latest version's own document alone (`partial`).
   */
  factsOf: (name: string, packument: NpmPackument | null, latest: NpmVersion | null) => PackageFacts
  /** The install hooks one version runs: `preinstall`/`install`/`postinstall`, plus `install` for a `gypfile`. */
  scriptsOf: (version: NpmVersion | undefined) => string[]
}

export interface NpmDocumentsOptions {
  http: PackageHttp
  registryUrl: string
  /** Packuments read within this cap are kept for the next member (`NPM_DOCUMENT_CACHE_TTL`). */
  cacheBytes: number
}

/** The registry's documents of one package, a packument read whole reused for a minute. */
export interface NpmDocuments {
  /** `@scope/name` as one path segment of the registry (`@scope%2fname`) or as two (`@scope/name`). */
  pathOf: (name: string, separator: '%2f' | '/') => string
  /** The full packument within `maxBytes`; `null` for a 404. */
  packument: (name: string, maxBytes: number) => Promise<PackageDocument<NpmPackument> | null>
  /** The abbreviated packument within `maxBytes`; `null` for a 404. */
  abbreviated: (name: string, maxBytes: number) => Promise<PackageDocument<NpmAbbreviated> | null>
  /** One version's document, named by its version or by a tag — from a kept packument, else its own; `null` when there is no such version. */
  version: (name: string, version: string) => Promise<NpmVersion | null>
}

export interface NpmReleasesOptions {
  http: PackageHttp
  documents: NpmDocuments
  mapper: NpmFactsMapper
  registryUrl: string
  maxVersionsBytes: number
  maxTarballBytes: number
}

/** Version lists and archives. */
export interface NpmReleases {
  versions: (name: string) => Promise<PackageVersions | null>
  tarball: (name: string, version: string) => Promise<PackageTarball | null>
  relations: (name: string, version?: string) => Promise<PackageRelations | null>
}

export interface NpmAdvisoriesOptions {
  http: PackageHttp
  registryUrl: string
}

/** npm's bulk advisories, normalised. */
export interface NpmAdvisoriesReader {
  advisories: (batch: PackageCoordinate[]) => Promise<PackageAdvisory[]>
}

export interface NpmSearchOptions {
  http: PackageHttp
  registryUrl: string
  size: number
}

/** npm's search API, normalised. */
export interface NpmSearch {
  search: (text: string, options?: PackageSearchOptions) => Promise<PackageSearchResult[]>
}
