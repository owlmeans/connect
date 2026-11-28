import { describe, expect, test } from 'bun:test'
import { isSkip } from '@owlmeans/test'
import { createPackageInspector, PackageReason, PackageVerdictKind } from '@owlmeans/package-inspector'
import { createNpmRegistry } from '../src/index.js'
import { gates } from './context.js'

const gate = gates.live
const it = isSkip(gate) ? test.skip : test
const skipped = isSkip(gate) ? ` (skipped: ${gate.reason})` : ''

/** The public npm registry, download counts API and GitHub raw host — `PACKAGE_REGISTRY_NPM_LIVE=1`. */
describe(`@owlmeans/package-registry-npm — live npm${skipped}`, () => {
  const inspector = createPackageInspector({ registry: createNpmRegistry() })

  it('dayjs is genuine', async () => {
    const verdict = await inspector.inspect('dayjs')
    expect(verdict.verdict).toBe(PackageVerdictKind.Genuine)
    expect(verdict.reasons).toContain(PackageReason.Popular)
    expect(verdict.docs.repository).toBe('https://github.com/iamkun/dayjs')
  }, 60_000)

  it('loadsh is a suspicious lookalike of lodash with a copied description', async () => {
    const verdict = await inspector.inspect('loadsh')
    expect(verdict.verdict).toBe(PackageVerdictKind.Suspicious)
    expect(verdict.lookalikeOf).toBe('lodash')
    expect(verdict.reasons).toEqual(expect.arrayContaining([PackageReason.Lookalike, PackageReason.CopiedDescription]))
  }, 60_000)

  it('momnet is a suspicious security holding package', async () => {
    const verdict = await inspector.inspect('momnet')
    expect(verdict.verdict).toBe(PackageVerdictKind.Suspicious)
    expect(verdict.reasons).toContain(PackageReason.Holding)
  }, 60_000)

  it('a name nobody published is unknown', async () => {
    const verdict = await inspector.inspect(`owlmeans-no-such-package-${Date.now().toString(36)}`)
    expect([verdict.verdict, verdict.reasons]).toEqual([PackageVerdictKind.Unknown, [PackageReason.NotFound]])
  }, 60_000)

  it('search finds exceljs for "excel workbook" with its weekly downloads', async () => {
    const found = await createNpmRegistry().search('excel workbook', { size: 5 })
    expect(found.map(entry => entry.name)).toContain('exceljs')
    expect(found.find(entry => entry.name === 'exceljs')?.weeklyDownloads).toBeGreaterThan(10_000)
  }, 60_000)

  it('versions are dated; xlsx@0.18.5 carries its two GHSA advisories, exceljs@4.4.0 none', async () => {
    const registry = createNpmRegistry()
    const listed = await registry.versions('exceljs')
    expect(listed?.versions.find(entry => entry.version === '4.4.0')?.published).toBe('2023-10-19T19:49:55.669Z')
    const found = await registry.advisories([{ name: 'xlsx', version: '0.18.5' }, { name: 'exceljs', version: '4.4.0' }])
    expect(found.filter(entry => entry.affects.name === 'xlsx').map(entry => entry.id))
      .toEqual(expect.arrayContaining(['GHSA-4r6h-8v6p-xvw6', 'GHSA-5pgg-2g8v-p4x9']))
    expect(found.filter(entry => entry.affects.name === 'exceljs')).toEqual([])
  }, 60_000)

  it('a tarball arrives with its sha512 integrity verified', async () => {
    const archive = await createNpmRegistry().tarball('dayjs', '1.11.13')
    expect(archive?.integrity).toStartWith('sha512-')
    expect(archive?.size).toBeGreaterThan(1_000)
  }, 60_000)
})
