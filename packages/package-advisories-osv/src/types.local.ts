/** One query of a querybatch call. */
export interface OsvQuery {
  package: { name: string, ecosystem: string }
  version?: string
  page_token?: string
}

/** One query's answer: the advisory ids, a token when OSV pages it. */
export interface OsvQueryResult {
  vulns?: Array<{ id?: string, modified?: string }>
  next_page_token?: string
}

export interface OsvBatchAnswer {
  results?: OsvQueryResult[]
}

export interface OsvRangeEvent {
  introduced?: string
  fixed?: string
  last_affected?: string
  limit?: string
}

export interface OsvAffected {
  package?: { name?: string, ecosystem?: string }
  ranges?: Array<{ type?: string, events?: OsvRangeEvent[] }>
  versions?: string[]
  database_specific?: { severity?: string }
  ecosystem_specific?: { severity?: string }
}

/** The fields of one advisory's details the adapter reads. */
export interface OsvVuln {
  id?: string
  summary?: string
  details?: string
  aliases?: string[]
  withdrawn?: string
  database_specific?: { severity?: string, cwe_ids?: string[] }
  affected?: OsvAffected[]
}
