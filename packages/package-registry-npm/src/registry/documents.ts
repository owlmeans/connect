import { NPM_ABBREVIATED_ACCEPT, NPM_DOCUMENT_CACHE_SIZE, NPM_DOCUMENT_CACHE_TTL, NPM_MAX_SMALL_BYTES, NPM_REGISTRY } from '../consts.js'
import type { NpmPackument, NpmVersion } from '../types.local.js'
import type { NpmDocuments, NpmDocumentsOptions } from './types.local.js'

export const createNpmDocuments = (options: NpmDocumentsOptions): NpmDocuments => {
  const { http, registryUrl } = options
  const kept = new Map<string, { body: NpmPackument, at: number }>()

  const pathOf: NpmDocuments['pathOf'] = (name, separator) => {
    const slash = name.indexOf('/')
    return name.startsWith('@') && slash > 1
      ? `@${encodeURIComponent(name.slice(1, slash))}${separator}${encodeURIComponent(name.slice(slash + 1))}`
      : encodeURIComponent(name)
  }

  const recall = (name: string): NpmPackument | null => {
    const entry = kept.get(name)
    if (entry == null || Date.now() - entry.at >= NPM_DOCUMENT_CACHE_TTL) {
      kept.delete(name)
      return null
    }
    return entry.body
  }

  const keep = (name: string, body: NpmPackument): void => {
    kept.delete(name)
    kept.set(name, { body, at: Date.now() })
    for (const oldest of kept.keys()) {
      if (kept.size <= NPM_DOCUMENT_CACHE_SIZE) break
      kept.delete(oldest)
    }
  }

  const packument: NpmDocuments['packument'] = async (name, maxBytes) => {
    const known = recall(name)
    if (known != null) {
      return { body: known, truncated: false }
    }
    const document = await http.json<NpmPackument>(`${registryUrl}/${pathOf(name, '%2f')}`, `${NPM_REGISTRY}:packument:${name}`, maxBytes)
    // Only a document within the small cap is kept: a version list's large read is used once.
    if (document?.body != null && !document.truncated && typeof document.body === 'object' && maxBytes <= options.cacheBytes) {
      keep(name, document.body)
    }

    return document
  }

  const abbreviated: NpmDocuments['abbreviated'] = async (name, maxBytes) => await http.json(
    `${registryUrl}/${pathOf(name, '%2f')}`, `${NPM_REGISTRY}:abbreviated:${name}`, maxBytes, { headers: { accept: NPM_ABBREVIATED_ACCEPT } },
  )

  const version: NpmDocuments['version'] = async (name, wanted) => {
    const held = recall(name)
    const known = held?.versions?.[held['dist-tags']?.[wanted] ?? wanted]
    if (known != null) {
      return known
    }
    const document = await http.json<NpmVersion>(
      `${registryUrl}/${pathOf(name, '%2f')}/${encodeURIComponent(wanted)}`, `${NPM_REGISTRY}:version:${name}@${wanted}`, NPM_MAX_SMALL_BYTES,
    )

    return document?.body != null && typeof document.body === 'object' ? document.body : null
  }

  return { pathOf, packument, abbreviated, version }
}
