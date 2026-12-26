import { createHash } from 'node:crypto'
import { packageVersionHelper, PackageRegistryError } from '@owlmeans/package-inspector'
import type { PackageVersionFacts } from '@owlmeans/package-inspector'
import { NPM_LATEST_TAG, NPM_MAX_SMALL_BYTES, NPM_REGISTRY } from '../consts.js'
import type { NpmVersion } from '../types.local.js'
import type { NpmReleases, NpmReleasesOptions } from './types.local.js'

export const createNpmReleases = (options: NpmReleasesOptions): NpmReleases => {
  const { http, documents, mapper, registryUrl } = options
  const origin = new URL(registryUrl).origin

  const text = (value: unknown): string | undefined =>
    typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined

  const factsOf = (version: string, document: NpmVersion | undefined, published: string | undefined, abbreviated: boolean): PackageVersionFacts => {
    const deprecated = typeof document?.deprecated === 'string' ? text(document.deprecated) : undefined
    const installScripts = abbreviated
      ? (document?.hasInstallScript === true ? ['install'] : [])
      : mapper.scriptsOf(document)

    return {
      version,
      ...(published != null ? { published } : {}),
      ...(deprecated != null ? { deprecated } : {}),
      installScripts,
      prerelease: packageVersionHelper.prerelease(version),
    }
  }

  const versions: NpmReleases['versions'] = async raw => {
    const name = raw.trim()
    const full = await documents.packument(name, options.maxVersionsBytes)
    if (full == null) {
      return null
    }
    if (!full.truncated && full.body != null && typeof full.body === 'object') {
      const time = full.body.time ?? {}
      const latest = text(full.body['dist-tags']?.latest)
      return {
        name,
        ...(latest != null ? { latest } : {}),
        versions: Object.entries(full.body.versions ?? {}).map(([version, document]) => factsOf(version, document, text(time[version]), false)),
      }
    }
    // Past the cap: the abbreviated document lists every version without dates; past that, the latest alone.
    const short = await documents.abbreviated(name, options.maxVersionsBytes)
    if (short != null && !short.truncated && short.body != null && typeof short.body === 'object') {
      const latest = text(short.body['dist-tags']?.latest)
      return {
        name, partial: true,
        ...(latest != null ? { latest } : {}),
        versions: Object.entries(short.body.versions ?? {}).map(([version, document]) => factsOf(version, document, undefined, true)),
      }
    }
    const latest = await http.json<NpmVersion>(`${registryUrl}/${documents.pathOf(name, '%2f')}/latest`, `${NPM_REGISTRY}:latest:${name}`, NPM_MAX_SMALL_BYTES)
    const version = text(latest?.body?.version)

    return { name, partial: true, ...(version != null ? { latest: version } : {}), versions: version != null ? [factsOf(version, latest?.body ?? undefined, undefined, false)] : [] }
  }

  const tarball: NpmReleases['tarball'] = async (raw, version) => {
    const name = raw.trim()
    const label = `${NPM_REGISTRY}:tarball:${name}@${version}`
    const document = await documents.version(name, version)
    if (document == null) {
      return null
    }
    const url = text(document.dist?.tarball)
    const digests = (document.dist?.integrity ?? '').split(/\s+/).filter(entry => entry.startsWith('sha512-'))
    if (url == null) {
      throw new PackageRegistryError(`${label}:no-tarball`)
    }
    if (digests.length === 0) {
      throw new PackageRegistryError(`${label}:no-integrity`)
    }
    let address: URL
    try {
      address = new URL(url)
    } catch {
      throw new PackageRegistryError(`${label}:malformed`)
    }
    // The archive is read from the registry itself, never from an address a document points elsewhere.
    if (address.origin !== origin) {
      throw new PackageRegistryError(`${label}:foreign-host`)
    }
    const answer = await http.bytes(address.toString(), label, options.maxTarballBytes)
    if (answer == null) {
      return null
    }
    if (answer.truncated || answer.body == null) {
      throw new PackageRegistryError(`${label}:too-large`)
    }
    const integrity = `sha512-${createHash('sha512').update(answer.body).digest('base64')}`
    if (!digests.includes(integrity)) {
      throw new PackageRegistryError(`${label}:integrity`)
    }

    return { name, version, bytes: answer.body, integrity, size: answer.body.byteLength }
  }

  const relations: NpmReleases['relations'] = async (raw, version) => {
    const name = raw.trim()
    const document = await documents.version(name, version ?? NPM_LATEST_TAG)
    if (document == null) {
      return null
    }
    // npm lists an optional dependency in `dependencies` as well.
    const optional = Object.keys(document.optionalDependencies ?? {})

    return {
      name, version: text(document.version) ?? version ?? '', optional,
      dependencies: Object.keys(document.dependencies ?? {}).filter(dependency => !optional.includes(dependency)),
    }
  }

  return { versions, tarball, relations }
}
