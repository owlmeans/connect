import { PackageRegistryError } from '@owlmeans/package-inspector'
import type { PackageSearchResult } from '@owlmeans/package-inspector'
import { NPM_MAX_DOCUMENT_BYTES, NPM_REGISTRY, NPM_SEARCH_MAX_SIZE, NPM_SEARCH_PATH } from '../consts.js'
import type { NpmSearchAnswer } from '../types.local.js'
import type { NpmSearch, NpmSearchOptions } from './types.local.js'

export const createNpmSearch = (options: NpmSearchOptions): NpmSearch => {
  const text = (value: unknown): string | undefined =>
    typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined
  const count = (value: unknown): number | undefined => {
    const number = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : Number.NaN
    return Number.isFinite(number) ? number : undefined
  }

  const search: NpmSearch['search'] = async (query, searchOptions = {}) => {
    const words = query.trim()
    if (words === '') {
      return []
    }
    const size = Math.max(1, Math.min(Math.floor(searchOptions.size ?? options.size), NPM_SEARCH_MAX_SIZE))
    const label = `${NPM_REGISTRY}:search:${words.slice(0, 60)}`
    const document = await options.http.json<NpmSearchAnswer>(
      `${options.registryUrl}${NPM_SEARCH_PATH}?text=${encodeURIComponent(words)}&size=${size}`, label, NPM_MAX_DOCUMENT_BYTES,
    )
    if (document == null) {
      return []
    }
    if (document.truncated || document.body == null || typeof document.body !== 'object') {
      throw new PackageRegistryError(`${label}:${document.truncated ? 'too-large' : 'malformed'}`)
    }

    return (document.body.objects ?? []).flatMap((entry): PackageSearchResult[] => {
      const found = entry.package
      const name = text(found?.name)
      const version = text(found?.version)
      if (name == null || version == null) return []
      const links = found?.links ?? {}
      const description = text(found?.description)
      const license = text(found?.license)
      const published = text(found?.date)
      const weeklyDownloads = count(entry.downloads?.weekly)
      const dependents = count(entry.dependents)
      const score = count(entry.searchScore ?? entry.score?.final)
      return [{
        name, version,
        ...(description != null ? { description } : {}),
        links: {
          ...(text(links.npm) != null ? { page: text(links.npm) } : {}), ...(text(links.homepage) != null ? { homepage: text(links.homepage) } : {}),
          ...(text(links.repository) != null ? { repository: text(links.repository) } : {}), ...(text(links.bugs) != null ? { bugs: text(links.bugs) } : {}),
        },
        ...(license != null ? { license } : {}), ...(published != null ? { published } : {}),
        ...(weeklyDownloads != null ? { weeklyDownloads } : {}), ...(dependents != null ? { dependents } : {}), ...(score != null ? { score } : {}),
      }]
    })
  }

  return { search }
}
