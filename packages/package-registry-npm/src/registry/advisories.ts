import { AdvisorySeverity, PackageRegistryError } from '@owlmeans/package-inspector'
import type { PackageAdvisory } from '@owlmeans/package-inspector'
import { NPM_ADVISORIES_BATCH, NPM_ADVISORIES_PATH, NPM_MALICIOUS_CWE, NPM_MAX_DOCUMENT_BYTES, NPM_REGISTRY } from '../consts.js'
import type { NpmBulkAdvisories, NpmBulkAdvisory } from '../types.local.js'
import type { NpmAdvisoriesOptions, NpmAdvisoriesReader } from './types.local.js'

export const createNpmAdvisories = (options: NpmAdvisoriesOptions): NpmAdvisoriesReader => {
  const { http, registryUrl } = options

  const severityOf = (value: string | undefined): AdvisorySeverity => {
    switch ((value ?? '').toLowerCase()) {
      case 'info':
      case 'low': return AdvisorySeverity.Low
      case 'moderate':
      case 'medium': return AdvisorySeverity.Moderate
      case 'high': return AdvisorySeverity.High
      case 'critical': return AdvisorySeverity.Critical
    }
    return AdvisorySeverity.Unknown
  }

  /** npm's numeric id gives way to the GHSA id its address names, so other sources merge with it. */
  const advisoryOf = (name: string, version: string, entry: NpmBulkAdvisory): PackageAdvisory => {
    const ghsa = /\b(GHSA(?:-[23456789cfghjmpqrvwx]{4}){3})\b/i.exec(entry.url ?? '')?.[1]
    const own = entry.id != null ? `npm:${entry.id}` : undefined
    const id = ghsa != null ? `GHSA${ghsa.slice(4).toLowerCase()}` : own ?? `npm:${name}@${version}`

    return {
      id, source: NPM_REGISTRY, severity: severityOf(entry.severity), malicious: (entry.cwe ?? []).includes(NPM_MALICIOUS_CWE),
      ...(entry.title != null ? { title: entry.title } : {}), ...(entry.url != null ? { url: entry.url } : {}),
      affects: { name, version },
      ...(entry.vulnerable_versions != null ? { range: entry.vulnerable_versions } : {}),
      ...(ghsa != null && own != null ? { aliases: [own] } : {}),
    }
  }

  const advisories: NpmAdvisoriesReader['advisories'] = async batch => {
    // npm answers per name, not per version: each call carries one version of a name, so every
    // advisory it returns affects exactly that version.
    const rounds: Array<Map<string, string>> = []
    const seen = new Set<string>()
    for (const entry of batch) {
      const name = entry.name.trim()
      const version = entry.version?.trim()
      if (version == null || version === '' || seen.has(`${name}@${version}`)) continue
      seen.add(`${name}@${version}`)
      const round = rounds.find(candidate => !candidate.has(name)) ?? rounds[rounds.push(new Map()) - 1]
      round.set(name, version)
    }
    const found: PackageAdvisory[] = []
    for (const round of rounds) {
      const entries = [...round.entries()]
      for (let start = 0; start < entries.length; start += NPM_ADVISORIES_BATCH) {
        const slice = entries.slice(start, start + NPM_ADVISORIES_BATCH)
        const label = `${NPM_REGISTRY}:advisories:${slice[0][0]}${slice.length > 1 ? `+${slice.length - 1}` : ''}`
        const document = await http.json<NpmBulkAdvisories>(`${registryUrl}${NPM_ADVISORIES_PATH}`, label, NPM_MAX_DOCUMENT_BYTES, {
          method: 'POST', body: Object.fromEntries(slice.map(([name, version]) => [name, [version]])),
        })
        if (document == null) continue
        if (document.truncated || document.body == null || typeof document.body !== 'object') {
          throw new PackageRegistryError(`${label}:${document.truncated ? 'too-large' : 'malformed'}`)
        }
        for (const [name, version] of slice) {
          for (const entry of document.body[name] ?? []) {
            found.push(advisoryOf(name, version, entry))
          }
        }
      }
    }

    return found
  }

  return { advisories }
}
