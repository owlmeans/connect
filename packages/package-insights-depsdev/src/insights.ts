import { createPackageHttp, PackageSourceError } from '@owlmeans/package-inspector'
import type { PackageProjectInsight, PackageProjectRef, PackageVersionInsight } from '@owlmeans/package-inspector'
import {
  DEPSDEV_API_URL, DEPSDEV_CACHE_SIZE, DEPSDEV_CACHE_TTL, DEPSDEV_INSIGHTS, DEPSDEV_ISSUES_RELATION, DEPSDEV_MAX_BYTES, DEPSDEV_RETRIES,
  DEPSDEV_SOURCE_RELATION, DEPSDEV_SYSTEM, DEPSDEV_TIMEOUT, DEPSDEV_UNVERIFIED_PROVENANCE, DEPSDEV_USER_AGENT,
} from './consts.js'
import type { DepsDevInsights, DepsDevInsightsOptions } from './types.js'
import type { DepsDevProject, DepsDevVersion } from './types.local.js'

/**
 * deps.dev (v3) behind the package inspector's `PackageInsights` port, over the injected `fetch`:
 *
 * - `version(name, version)` — `GET /v3/systems/<system>/packages/<name>/versions/<version>`: its
 *   publish date, advisory keys, deprecation, licenses, a verified provenance, and the related
 *   projects (`SOURCE_REPO` → `source`, `ISSUE_TRACKER` → `issues`; attested unless the relation was
 *   read from unverified metadata);
 * - `project(id)` — `GET /v3/projects/<id>`: stars, forks, open issues, license and the OpenSSF
 *   Scorecard overall score.
 *
 * Names, versions and ids are encoded whole (`@scope%2Fname`, `github.com%2Fo%2Fr`). A 404 is `null`;
 * any other failure throws `PackageSourceError` (`deps.dev:<version|project>:<subject>:<cause>`).
 * Answers are cached for `cacheTtlMs`.
 */
export const createDepsDevInsights = (options: DepsDevInsightsOptions = {}): DepsDevInsights => {
  const apiUrl = (options.apiUrl ?? DEPSDEV_API_URL).replace(/\/+$/, '')
  const system = options.system ?? DEPSDEV_SYSTEM
  const cacheTtl = options.cacheTtlMs ?? DEPSDEV_CACHE_TTL
  const http = createPackageHttp({
    fetch: options.fetch, timeoutMs: options.timeoutMs ?? DEPSDEV_TIMEOUT, userAgent: options.userAgent ?? DEPSDEV_USER_AGENT,
    retries: options.retries ?? DEPSDEV_RETRIES, error: message => new PackageSourceError(message), scope: 'package-insights-depsdev',
  })
  const cache = new Map<string, { value: unknown, at: number }>()

  const remembered = <T>(key: string): T | undefined => {
    const entry = cache.get(key)
    return entry != null && Date.now() - entry.at < cacheTtl ? entry.value as T : undefined
  }

  const remember = (key: string, value: unknown): void => {
    if (cacheTtl <= 0) return
    cache.delete(key)
    cache.set(key, { value, at: Date.now() })
    for (const oldest of cache.keys()) {
      if (cache.size <= DEPSDEV_CACHE_SIZE) break
      cache.delete(oldest)
    }
  }

  /** The document at `path`; `null` for a 404. */
  const read = async <T>(path: string, what: string, subject: string): Promise<T | null> => {
    const label = `${DEPSDEV_INSIGHTS}:${what}:${subject}`
    const document = await http.json<T>(`${apiUrl}${path}`, label, DEPSDEV_MAX_BYTES)
    if (document == null) {
      return null
    }
    if (document.truncated || document.body == null || typeof document.body !== 'object') {
      throw new PackageSourceError(`${label}:${document.truncated ? 'too-large' : 'malformed'}`)
    }

    return document.body
  }

  const text = (value: unknown): string | undefined => typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined
  const count = (value: unknown): number | undefined => typeof value === 'number' && Number.isFinite(value) ? value : undefined

  const kindOf = (relation: string | undefined): PackageProjectRef['kind'] =>
    relation === DEPSDEV_SOURCE_RELATION ? 'source' : relation === DEPSDEV_ISSUES_RELATION ? 'issues' : 'other'

  const versionOf = (body: DepsDevVersion): PackageVersionInsight => {
    const publishedAt = text(body.publishedAt)
    const licenses = (body.licenses ?? []).flatMap(license => text(license) != null ? [text(license)!] : [])
    const provenance = [...body.slsaProvenances ?? [], ...body.attestations ?? []].some(entry => entry?.verified === true)
    return {
      ...(publishedAt != null ? { publishedAt } : {}),
      advisoryKeys: [...new Set((body.advisoryKeys ?? []).flatMap(entry => text(entry?.id) != null ? [text(entry.id)!] : []))],
      projects: (body.relatedProjects ?? []).flatMap((entry): PackageProjectRef[] => {
        const id = text(entry?.projectKey?.id)
        return id != null
          ? [{ id, kind: kindOf(entry.relationType), attested: entry.relationProvenance != null && entry.relationProvenance !== DEPSDEV_UNVERIFIED_PROVENANCE }]
          : []
      }),
      ...(typeof body.isDeprecated === 'boolean' ? { deprecated: body.isDeprecated } : {}),
      ...(licenses.length > 0 ? { licenses } : {}),
      ...(provenance ? { provenance } : {}),
    }
  }

  const projectOf = (body: DepsDevProject, id: string): PackageProjectInsight => {
    const stars = count(body.starsCount)
    const forks = count(body.forksCount)
    const openIssues = count(body.openIssuesCount)
    const scorecard = count(body.scorecard?.overallScore)
    const license = text(body.license)
    const description = text(body.description)
    return {
      id: text(body.projectKey?.id) ?? id,
      ...(stars != null ? { stars } : {}), ...(forks != null ? { forks } : {}), ...(openIssues != null ? { openIssues } : {}),
      ...(scorecard != null ? { scorecard } : {}), ...(license != null ? { license } : {}), ...(description != null ? { description } : {}),
    }
  }

  const version: DepsDevInsights['version'] = async (rawName, rawVersion) => {
    const name = rawName.trim()
    const wanted = rawVersion.trim()
    const key = `version:${name}@${wanted}`
    const known = remembered<PackageVersionInsight | null>(key)
    if (known !== undefined) {
      return known
    }
    const body = await read<DepsDevVersion>(
      `/v3/systems/${encodeURIComponent(system)}/packages/${encodeURIComponent(name)}/versions/${encodeURIComponent(wanted)}`,
      'version', `${name}@${wanted}`,
    )
    const insight = body != null ? versionOf(body) : null
    remember(key, insight)

    return insight
  }

  const project: DepsDevInsights['project'] = async rawId => {
    const id = rawId.trim()
    const key = `project:${id}`
    const known = remembered<PackageProjectInsight | null>(key)
    if (known !== undefined) {
      return known
    }
    const body = await read<DepsDevProject>(`/v3/projects/${encodeURIComponent(id)}`, 'project', id)
    const insight = body != null ? projectOf(body, id) : null
    remember(key, insight)

    return insight
  }

  return { id: DEPSDEV_INSIGHTS, version, project }
}
