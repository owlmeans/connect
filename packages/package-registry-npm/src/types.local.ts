/** A repository as npm documents declare it. */
export type NpmRepositoryField = string | { type?: string, url?: string, directory?: string }

/** The fields of one version's document the adapter reads. */
export interface NpmVersion {
  name?: string
  version?: string
  description?: string
  deprecated?: string | boolean
  scripts?: Record<string, unknown>
  gypfile?: boolean
  repository?: NpmRepositoryField
  homepage?: string
  license?: string | { type?: string }
  maintainers?: unknown[]
  dist?: { attestations?: { url?: string, provenance?: unknown }, tarball?: string, integrity?: string }
  /** The abbreviated document's flag for a version that runs install hooks. */
  hasInstallScript?: boolean
  /** The module system of its `.js` files (`module`, `commonjs`). */
  type?: string
  main?: string
  module?: string
  types?: string
  /** The older spelling of `types`. */
  typings?: string
  exports?: unknown
  dependencies?: Record<string, string>
  optionalDependencies?: Record<string, string>
}

/** The fields of a full packument the adapter reads. */
export interface NpmPackument {
  name?: string
  description?: string
  'dist-tags'?: Record<string, string>
  versions?: Record<string, NpmVersion>
  time?: Record<string, unknown> & { created?: string, modified?: string, unpublished?: unknown }
  maintainers?: unknown[]
  repository?: NpmRepositoryField
  homepage?: string
  license?: string | { type?: string }
  readme?: string
}

/** The abbreviated ("corgi") packument npm serves for installers: no dates, no readme. */
export interface NpmAbbreviated {
  name?: string
  'dist-tags'?: Record<string, string>
  versions?: Record<string, NpmVersion>
}

/** One advisory of npm's bulk advisories answer. */
export interface NpmBulkAdvisory {
  id?: number | string
  url?: string
  title?: string
  severity?: string
  vulnerable_versions?: string
  cwe?: string[]
}

/** npm's bulk advisories answer: name → the advisories affecting the versions asked. */
export interface NpmBulkAdvisories {
  [name: string]: NpmBulkAdvisory[] | undefined
}

/** One object of npm's search answer. */
export interface NpmSearchObject {
  package?: {
    name?: string
    version?: string
    description?: string
    license?: string
    date?: string
    links?: { npm?: string, homepage?: string, repository?: string, bugs?: string }
  }
  downloads?: { weekly?: number, monthly?: number }
  dependents?: string | number
  searchScore?: number
  score?: { final?: number }
}

export interface NpmSearchAnswer {
  objects?: NpmSearchObject[]
}

/** One package's weekly count, alone or as a bulk entry. */
export interface NpmDownloadsPoint {
  downloads?: number
  package?: string
}

/** A bulk answer: name → its point, `null` for a name npm does not know. */
export interface NpmDownloadsBulk {
  [name: string]: NpmDownloadsPoint | null
}
