/** The fields of a deps.dev version answer the adapter reads. */
export interface DepsDevVersion {
  publishedAt?: string
  isDeprecated?: boolean
  licenses?: string[]
  advisoryKeys?: Array<{ id?: string }>
  relatedProjects?: Array<{ projectKey?: { id?: string }, relationProvenance?: string, relationType?: string }>
  slsaProvenances?: Array<{ verified?: boolean }>
  attestations?: Array<{ verified?: boolean }>
}

/** The fields of a deps.dev project answer the adapter reads. */
export interface DepsDevProject {
  projectKey?: { id?: string }
  starsCount?: number
  forksCount?: number
  openIssuesCount?: number
  license?: string
  description?: string
  scorecard?: { overallScore?: number }
}
