import { AdvisorySeverity, createPackageHttp, PackageSourceError } from '@owlmeans/package-inspector'
import type { PackageAdvisory, PackageCoordinate } from '@owlmeans/package-inspector'
import {
  OSV_ADVISORIES, OSV_API_URL, OSV_BATCH_SIZE, OSV_CACHE_SIZE, OSV_CACHE_TTL, OSV_DETAIL_CONCURRENCY, OSV_ECOSYSTEM, OSV_MALICIOUS_CWE,
  OSV_MALICIOUS_PREFIX, OSV_MAX_BATCH_BYTES, OSV_MAX_DETAILS, OSV_MAX_PAGES, OSV_MAX_VULN_BYTES, OSV_QUERYBATCH_PATH, OSV_RETRIES,
  OSV_TIMEOUT, OSV_USER_AGENT, OSV_VULN_PATH, OSV_VULNERABILITY_PAGE,
} from './consts.js'
import type { OsvAdvisories, OsvAdvisoriesOptions } from './types.js'
import type { OsvAffected, OsvBatchAnswer, OsvQuery, OsvVuln } from './types.local.js'

/**
 * OSV.dev behind the package inspector's `PackageAdvisories` port, over the injected `fetch`:
 *
 * - every coordinate is one query of a `querybatch` call (≤ `batchSize` per call), a paged query
 *   followed up to `maxPages` rounds — more pages fail the call;
 * - a coordinate WITH a version gets each advisory's details (`/v1/vulns/<id>`, cached): severity
 *   (GitHub's, else the affected entry's), summary, aliases, the affected range; one WITHOUT a version
 *   is answered by id alone — `malicious` from the `MAL-` prefix, severity `unknown`;
 * - `MAL-*` (OpenSSF malicious packages) and CWE-506 advisories are `malicious` and `critical`.
 *
 * A failure, timeout or unreadable answer throws `PackageSourceError` (`osv:<what>:<subject>:<cause>`).
 */
export const createOsvAdvisories = (options: OsvAdvisoriesOptions = {}): OsvAdvisories => {
  const apiUrl = (options.apiUrl ?? OSV_API_URL).replace(/\/+$/, '')
  const ecosystem = options.ecosystem ?? OSV_ECOSYSTEM
  const batchSize = Math.max(1, Math.min(options.batchSize ?? OSV_BATCH_SIZE, 1000))
  const maxPages = Math.max(0, options.maxPages ?? OSV_MAX_PAGES)
  const maxDetails = options.maxDetails ?? OSV_MAX_DETAILS
  const width = Math.max(1, options.detailConcurrency ?? OSV_DETAIL_CONCURRENCY)
  const cacheTtl = options.cacheTtlMs ?? OSV_CACHE_TTL
  const http = createPackageHttp({
    fetch: options.fetch, timeoutMs: options.timeoutMs ?? OSV_TIMEOUT, userAgent: options.userAgent ?? OSV_USER_AGENT,
    retries: options.retries ?? OSV_RETRIES, error: message => new PackageSourceError(message), scope: 'package-advisories-osv',
  })
  const details = new Map<string, { vuln: OsvVuln | null, at: number }>()

  const fail = (what: string, subject: string, cause: string): PackageSourceError =>
    new PackageSourceError(`${OSV_ADVISORIES}:${what}:${subject}:${cause}`)

  const severityOf = (value: string | undefined): AdvisorySeverity | null => {
    switch ((value ?? '').toUpperCase()) {
      case 'LOW': return AdvisorySeverity.Low
      case 'MODERATE':
      case 'MEDIUM': return AdvisorySeverity.Moderate
      case 'HIGH': return AdvisorySeverity.High
      case 'CRITICAL': return AdvisorySeverity.Critical
    }
    return null
  }

  /** `>=a <b` per range of the affected entry for the package, ranges joined with `||`. */
  const rangeOf = (affected: OsvAffected | undefined): string | undefined => {
    const ranges = (affected?.ranges ?? []).map(range => (range.events ?? []).map(event =>
      event.introduced != null ? `>=${event.introduced}` : event.fixed != null ? `<${event.fixed}`
        : event.last_affected != null ? `<=${event.last_affected}` : event.limit != null ? `<${event.limit}` : '',
    ).filter(part => part !== '').join(' ')).filter(range => range !== '')
    return ranges.length > 0 ? ranges.join(' || ') : undefined
  }

  const advisoryOf = (id: string, coordinate: PackageCoordinate, vuln: OsvVuln | null): PackageAdvisory => {
    const affected = vuln?.affected?.find(entry => entry.package?.name === coordinate.name)
    const malicious = id.startsWith(OSV_MALICIOUS_PREFIX) || (vuln?.database_specific?.cwe_ids ?? []).includes(OSV_MALICIOUS_CWE)
    const severity = malicious
      ? AdvisorySeverity.Critical
      : severityOf(vuln?.database_specific?.severity) ?? severityOf(affected?.database_specific?.severity)
        ?? severityOf(affected?.ecosystem_specific?.severity) ?? AdvisorySeverity.Unknown
    const title = (vuln?.summary ?? vuln?.details?.split('\n')[0])?.trim().slice(0, 200)
    const range = rangeOf(affected)
    const aliases = (vuln?.aliases ?? []).filter(alias => typeof alias === 'string' && alias !== id)

    return {
      id, source: OSV_ADVISORIES, severity, malicious,
      ...(title != null && title !== '' ? { title } : {}),
      url: `${OSV_VULNERABILITY_PAGE}/${encodeURIComponent(id)}`,
      affects: coordinate.version != null ? { name: coordinate.name, version: coordinate.version } : { name: coordinate.name },
      ...(range != null ? { range } : {}),
      ...(aliases.length > 0 ? { aliases } : {}),
    }
  }

  /** The ids of each query, following OSV's pages; more pages than `maxPages` fail the call. */
  const idsOf = async (queries: OsvQuery[]): Promise<string[][]> => {
    const ids: string[][] = queries.map(() => [])
    let pending = queries.map((query, index) => ({ index, query }))
    for (let round = 0; pending.length > 0; round++) {
      if (round > maxPages) {
        throw fail('querybatch', pending[0].query.package.name, 'incomplete')
      }
      const label = `${OSV_ADVISORIES}:querybatch:${pending[0].query.package.name}${pending.length > 1 ? `+${pending.length - 1}` : ''}`
      const document = await http.json<OsvBatchAnswer>(`${apiUrl}${OSV_QUERYBATCH_PATH}`, label, OSV_MAX_BATCH_BYTES, {
        method: 'POST', body: { queries: pending.map(entry => entry.query) },
      })
      const results = document?.body?.results
      if (document == null || document.truncated || !Array.isArray(results) || results.length !== pending.length) {
        throw fail('querybatch', pending[0].query.package.name, document?.truncated === true ? 'too-large' : 'malformed')
      }
      const next: typeof pending = []
      results.forEach((result, at) => {
        const entry = pending[at]
        for (const vuln of result?.vulns ?? []) {
          if (typeof vuln?.id === 'string' && vuln.id !== '') ids[entry.index].push(vuln.id)
        }
        if (typeof result?.next_page_token === 'string' && result.next_page_token !== '') {
          next.push({ index: entry.index, query: { ...entry.query, page_token: result.next_page_token } })
        }
      })
      pending = next
    }

    return ids.map(list => [...new Set(list)])
  }

  const remembered = (id: string): OsvVuln | null | undefined => {
    const entry = details.get(id)
    return entry != null && Date.now() - entry.at < cacheTtl ? entry.vuln : undefined
  }

  const remember = (id: string, vuln: OsvVuln | null): void => {
    if (cacheTtl <= 0) return
    details.delete(id)
    details.set(id, { vuln, at: Date.now() })
    for (const oldest of details.keys()) {
      if (details.size <= OSV_CACHE_SIZE) break
      details.delete(oldest)
    }
  }

  /** Each id's details; a 404 (an id withdrawn meanwhile) is `null`. */
  const detailsOf = async (ids: string[]): Promise<Map<string, OsvVuln | null>> => {
    const found = new Map<string, OsvVuln | null>()
    const missing = ids.filter(id => {
      const known = remembered(id)
      if (known !== undefined) found.set(id, known)
      return known === undefined
    })
    if (missing.length > maxDetails) {
      throw fail('vulns', `${missing.length}`, 'too-many')
    }
    let next = 0
    const worker = async (): Promise<void> => {
      while (next < missing.length) {
        const id = missing[next++]
        const document = await http.json<OsvVuln>(`${apiUrl}${OSV_VULN_PATH}/${encodeURIComponent(id)}`, `${OSV_ADVISORIES}:vuln:${id}`, OSV_MAX_VULN_BYTES)
        if (document?.truncated === true || (document != null && (document.body == null || typeof document.body !== 'object'))) {
          throw fail('vuln', id, document.truncated ? 'too-large' : 'malformed')
        }
        const vuln = document?.body ?? null
        found.set(id, vuln)
        remember(id, vuln)
      }
    }
    await Promise.all(Array.from({ length: Math.min(width, missing.length) }, worker))

    return found
  }

  const query: OsvAdvisories['query'] = async batch => {
    const seen = new Set<string>()
    const coordinates: PackageCoordinate[] = []
    for (const entry of batch) {
      const name = entry.name.trim()
      const version = entry.version?.trim()
      const key = `${name}@${version ?? ''}`
      if (name === '' || seen.has(key)) continue
      seen.add(key)
      coordinates.push(version != null && version !== '' ? { name, version } : { name })
    }
    const advisories: PackageAdvisory[] = []
    for (let start = 0; start < coordinates.length; start += batchSize) {
      const slice = coordinates.slice(start, start + batchSize)
      const ids = await idsOf(slice.map(coordinate => ({
        package: { name: coordinate.name, ecosystem }, ...(coordinate.version != null ? { version: coordinate.version } : {}),
      })))
      const wanted = [...new Set(slice.flatMap((coordinate, at) => coordinate.version != null ? ids[at] : []))]
      const read = await detailsOf(wanted)
      slice.forEach((coordinate, at) => {
        for (const id of ids[at]) {
          const vuln = coordinate.version != null ? read.get(id) ?? null : null
          if (vuln?.withdrawn != null) continue
          advisories.push(advisoryOf(id, coordinate, vuln))
        }
      })
    }

    return advisories
  }

  return { id: OSV_ADVISORIES, query }
}
