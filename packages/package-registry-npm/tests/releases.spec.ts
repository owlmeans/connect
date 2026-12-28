import { afterAll, describe, expect, test } from 'bun:test'
import { AdvisorySeverity, PackageRegistryError } from '@owlmeans/package-inspector'
import { BUN_DEFAULT_TRUSTED_DEPENDENCIES, createNpmRegistry } from '../src/index.js'
import type { NpmRegistryOptions } from '../src/index.js'
import { startStandIn } from './context.js'
import { TARBALL } from './fixtures.js'

const standIn = startStandIn()
afterAll(() => standIn.stop())

const registryOf = (extra: NpmRegistryOptions = {}) => createNpmRegistry({ ...standIn.options, ...extra })
const callsAfter = (mark: number): string[] => standIn.calls.slice(mark)

describe('@owlmeans/package-registry-npm — versions', () => {
  test('every version with its date, deprecation, install hooks and prerelease mark; the packument read once', async () => {
    const registry = registryOf()
    const mark = standIn.calls.length

    expect((await registry.manifest('acme-releases'))?.latest).toBe('1.1.0')
    const listed = await registry.versions('acme-releases')
    expect(listed?.latest).toBe('1.1.0')
    expect(listed?.partial).toBeUndefined()
    expect(listed?.versions.slice(0, 3)).toEqual([
      { version: '1.0.0', published: '2024-01-01T00:00:00.000Z', installScripts: ['postinstall'], prerelease: false },
      { version: '1.0.1', published: '2024-06-01T00:00:00.000Z', deprecated: 'use 1.1.0', installScripts: [], prerelease: false },
      { version: '1.1.0', published: '2026-11-20T00:00:00.000Z', installScripts: [], prerelease: false },
    ])
    expect(listed?.versions.find(entry => entry.version === '2.0.0-rc.1')?.prerelease).toBe(true)
    expect(callsAfter(mark)).toEqual(['/registry/acme-releases'])
    expect(await registry.versions('no-such-package-here')).toBeNull()
  })

  test('past the cap: the abbreviated document without dates (partial), past that the latest alone', async () => {
    const registry = registryOf({ maxDocumentBytes: 64 * 1024, maxVersionsBytes: 128 * 1024 })

    expect(await registry.versions('big-package')).toEqual({
      name: 'big-package', partial: true, latest: '9.9.9',
      versions: [
        { version: '9.9.8', deprecated: 'old', installScripts: [], prerelease: false },
        { version: '9.9.9', installScripts: ['install'], prerelease: false },
        { version: '10.0.0-beta.1', installScripts: [], prerelease: true },
      ],
    })
    const mark = standIn.calls.length
    expect(await registry.versions('big-stream')).toEqual({
      name: 'big-stream', partial: true, latest: '9.9.9', versions: [{ version: '9.9.9', installScripts: [], prerelease: false }],
    })
    expect(callsAfter(mark)).toEqual(['/registry/big-stream', '/registry/big-stream', '/registry/big-stream/latest'])
  })
})

describe('@owlmeans/package-registry-npm — advisories', () => {
  test('npm\'s bulk advisories, one version of a name per call, ids normalised to GHSA, malware marked', async () => {
    const mark = standIn.posts.length
    const found = await registryOf().advisories([
      { name: 'xlsx', version: '0.18.5' }, { name: 'acme-releases', version: '1.0.0' }, { name: 'acme-releases', version: '1.1.0' },
      { name: 'xlsx' }, { name: 'xlsx', version: '0.18.5' },
    ])

    expect(standIn.posts.slice(mark)).toEqual([{ xlsx: ['0.18.5'], 'acme-releases': ['1.0.0'] }, { 'acme-releases': ['1.1.0'] }])
    expect(found.map(advisory => [advisory.id, advisory.severity, advisory.malicious, advisory.affects.version])).toEqual([
      ['GHSA-4r6h-8v6p-xvw6', AdvisorySeverity.High, false, '0.18.5'], ['GHSA-5pgg-2g8v-p4x9', AdvisorySeverity.High, false, '0.18.5'],
      ['GHSA-mmmm-2222-3333', AdvisorySeverity.Critical, true, '1.0.0'], ['npm:43', AdvisorySeverity.Moderate, false, '1.1.0'],
    ])
    expect(found[0]).toEqual({
      id: 'GHSA-4r6h-8v6p-xvw6', source: 'npm', severity: AdvisorySeverity.High, malicious: false, title: 'Prototype Pollution in sheetJS',
      url: 'https://github.com/advisories/GHSA-4r6h-8v6p-xvw6', affects: { name: 'xlsx', version: '0.18.5' }, range: '<0.19.3', aliases: ['npm:1108110'],
    })
    expect(await registryOf().advisories([{ name: 'xlsx' }])).toEqual([])
  })
})

describe('@owlmeans/package-registry-npm — relations', () => {
  test('what a release needs, its optional dependencies apart; the latest when no version is given', async () => {
    const optional = ['acme-releases-linux-x64-gnu', 'acme-releases-linux-x64-musl']
    expect(await registryOf().relations('acme-releases', '1.1.0')).toEqual({ name: 'acme-releases', version: '1.1.0', dependencies: ['acme-core'], optional })
    expect(await registryOf().relations('acme-releases', '1.0.0')).toEqual({ name: 'acme-releases', version: '1.0.0', dependencies: [], optional: [] })
    expect((await registryOf().relations('big-package'))?.version).toBe('9.9.9')
    const kept = registryOf()
    await kept.manifest('acme-releases')
    expect((await kept.relations('acme-releases'))?.version).toBe('1.1.0')
    expect(await registryOf().relations('no-such-package-here')).toBeNull()
  })
})

describe('@owlmeans/package-registry-npm — tarball', () => {
  test('the archive from the registry\'s host, its sha512 integrity verified', async () => {
    const archive = await registryOf().tarball('acme-releases', '1.1.0')
    expect(archive).toMatchObject({ name: 'acme-releases', version: '1.1.0', size: TARBALL.byteLength })
    expect(Buffer.from(archive!.bytes).equals(Buffer.from(TARBALL))).toBe(true)
    expect(archive!.integrity).toStartWith('sha512-')
    expect(await registryOf().tarball('acme-releases', '9.9.9')).toBeNull()
  })

  test('a foreign host, a digest that does not match, none declared or an archive past the cap is refused', async () => {
    const cases: Array<[string, NpmRegistryOptions, string]> = [
      ['1.2.0', {}, 'foreign-host'], ['1.3.0', {}, 'integrity'], ['1.4.0', {}, 'no-integrity'], ['1.0.0', { maxTarballBytes: 8 }, 'too-large'],
    ]
    for (const [version, options, cause] of cases) {
      const error = await registryOf(options).tarball('acme-releases', version).catch((e: unknown) => e)
      expect(error).toBeInstanceOf(PackageRegistryError)
      expect((error as Error).message).toBe(`package-inspector:registry:npm:tarball:acme-releases@${version}:${cause}`)
    }
  })
})

describe('@owlmeans/package-registry-npm — search and trusted names', () => {
  test('search maps npm\'s answer: version, links, weekly downloads, dependents, score', async () => {
    const mark = standIn.calls.length
    const found = await registryOf().search('excel workbook', { size: 2 })

    expect(found).toEqual([
      {
        name: 'exceljs', version: '4.4.0', description: 'Excel Workbook Manager - Read and Write xlsx and csv Files.',
        links: {
          page: 'https://www.npmjs.com/package/exceljs', homepage: 'https://github.com/exceljs/exceljs#readme',
          repository: 'git+https://github.com/exceljs/exceljs.git', bugs: 'https://github.com/exceljs/exceljs/issues',
        },
        license: 'MIT', published: '2023-10-19T19:49:55.669Z', weeklyDownloads: 28_166_187, dependents: 3127, score: 702.0432,
      },
      expect.objectContaining({ name: 'react-excel-workbook', weeklyDownloads: 1035, dependents: 3 }),
    ])
    expect(callsAfter(mark)).toEqual(['/registry/-/v1/search'])
    expect(await registryOf().search('   ')).toEqual([])
  })

  test('the trusted install-script names default to Bun\'s list excerpt', () => {
    expect(registryOf().trustedInstallScripts).toEqual(BUN_DEFAULT_TRUSTED_DEPENDENCIES)
    expect(registryOf().trustedInstallScripts).toContain('esbuild')
    expect(registryOf({ trustedInstallScripts: ['acme'] }).trustedInstallScripts).toEqual(['acme'])
  })
})
