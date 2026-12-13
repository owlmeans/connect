import { afterAll, describe, expect, test } from 'bun:test'
import { AdvisorySeverity, PackageSourceError } from '@owlmeans/package-inspector'
import { createOsvAdvisories, OSV_ADVISORIES } from '../src/index.js'
import type { OsvAdvisoriesOptions } from '../src/index.js'
import { startStandIn } from './context.js'

const standIn = startStandIn()
afterAll(() => standIn.stop())

const osvOf = (extra: OsvAdvisoriesOptions = {}) => createOsvAdvisories({ ...standIn.options, ...extra })
const callsAfter = (mark: number): string[] => standIn.calls.slice(mark)

describe('@owlmeans/package-advisories-osv — query', () => {
  test('xlsx@0.18.5 carries its two GHSA advisories with severities; exceljs@4.4.0 none — in one batch call', async () => {
    const osv = osvOf()
    const mark = standIn.calls.length

    const found = await osv.query([{ name: 'xlsx', version: '0.18.5' }, { name: 'exceljs', version: '4.4.0' }, { name: 'xlsx', version: '0.18.5' }])
    expect(osv.id).toBe(OSV_ADVISORIES)
    expect(found).toEqual([
      {
        id: 'GHSA-4r6h-8v6p-xvw6', source: 'osv', severity: AdvisorySeverity.High, malicious: false, title: 'Prototype Pollution in sheetJS',
        url: 'https://osv.dev/vulnerability/GHSA-4r6h-8v6p-xvw6', affects: { name: 'xlsx', version: '0.18.5' }, range: '>=0', aliases: ['CVE-2023-30533'],
      },
      {
        id: 'GHSA-5pgg-2g8v-p4x9', source: 'osv', severity: AdvisorySeverity.High, malicious: false,
        title: 'SheetJS Regular Expression Denial of Service (ReDoS)', url: 'https://osv.dev/vulnerability/GHSA-5pgg-2g8v-p4x9',
        affects: { name: 'xlsx', version: '0.18.5' }, range: '>=0 <0.20.2', aliases: ['CVE-2024-22363'],
      },
    ])
    const [batch, ...details] = callsAfter(mark)
    expect(batch).toBe('POST /v1/querybatch 2')
    expect(details.sort()).toEqual(['GET /v1/vulns/GHSA-4r6h-8v6p-xvw6', 'GET /v1/vulns/GHSA-5pgg-2g8v-p4x9'])

    // Details are reused.
    const again = standIn.calls.length
    await osv.query([{ name: 'xlsx', version: '0.18.5' }])
    expect(callsAfter(again)).toEqual(['POST /v1/querybatch 1'])
  })

  test('MAL-* and CWE-506 advisories are malicious and critical; a package without a version is answered by id alone', async () => {
    const mark = standIn.calls.length
    const found = await osvOf().query([{ name: 'flatmap-stream' }, { name: 'flatmap-stream', version: '0.1.1' }])

    expect(found.map(advisory => [advisory.id, advisory.affects.version ?? '*', advisory.malicious, advisory.severity])).toEqual([
      ['GHSA-9x64-5r7x-2q53', '*', false, AdvisorySeverity.Unknown], ['GHSA-mh6f-8j2x-4483', '*', false, AdvisorySeverity.Unknown],
      ['MAL-2025-20690', '*', true, AdvisorySeverity.Critical],
      ['GHSA-9x64-5r7x-2q53', '0.1.1', true, AdvisorySeverity.Critical], ['MAL-2025-20690', '0.1.1', true, AdvisorySeverity.Critical],
    ])
    expect(callsAfter(mark).filter(call => call.startsWith('GET'))).toEqual(['GET /v1/vulns/GHSA-9x64-5r7x-2q53', 'GET /v1/vulns/MAL-2025-20690'])
  })

  test('the affected entry\'s severity is read when GitHub gives none; a withdrawn advisory is dropped', async () => {
    const found = await osvOf().query([{ name: 'acme-unrated', version: '1.0.0' }, { name: 'acme-withdrawn', version: '1.0.0' }])
    expect(found.map(advisory => [advisory.id, advisory.affects.name, advisory.severity, advisory.title])).toEqual([
      ['GHSA-uuuu-0000-0001', 'acme-unrated', AdvisorySeverity.Moderate, 'An unrated flaw.'],
      ['GHSA-uuuu-0000-0001', 'acme-withdrawn', AdvisorySeverity.Unknown, 'An unrated flaw.'],
    ])
  })

  test('paged queries are followed; batches are bounded; another ecosystem knows nothing', async () => {
    const mark = standIn.calls.length
    const paged = await osvOf().query([{ name: 'acme-paged', version: '2.0.0' }])
    expect(paged.map(advisory => [advisory.id, advisory.severity])).toEqual([
      ['GHSA-pppp-0000-0001', AdvisorySeverity.Low], ['GHSA-pppp-0000-0002', AdvisorySeverity.Moderate],
    ])
    expect(callsAfter(mark).filter(call => call.startsWith('POST'))).toEqual(['POST /v1/querybatch 1', 'POST /v1/querybatch 1'])

    const split = standIn.calls.length
    await osvOf({ batchSize: 2 }).query(['a', 'b', 'c', 'd', 'e'].map(name => ({ name: `acme-${name}`, version: '1.0.0' })))
    expect(callsAfter(split)).toEqual(['POST /v1/querybatch 2', 'POST /v1/querybatch 2', 'POST /v1/querybatch 1'])
    expect(await osvOf({ ecosystem: 'PyPI' }).query([{ name: 'xlsx', version: '0.18.5' }])).toEqual([])
  })

  test('an outage, endless pages or too many details fail with PackageSourceError naming the cause', async () => {
    const cases: Array<[OsvAdvisoriesOptions, Array<{ name: string, version?: string }>, string]> = [
      [{}, [{ name: 'flaky', version: '1.0.0' }], 'osv:querybatch:flaky:503'],
      [{}, [{ name: 'acme-endless', version: '1.0.0' }], 'osv:querybatch:acme-endless:incomplete'],
      [{ maxDetails: 1, cacheTtlMs: 0 }, [{ name: 'xlsx', version: '0.18.5' }], 'osv:vulns:2:too-many'],
      [{ apiUrl: 'http://127.0.0.1:9', retries: 0 }, [{ name: 'xlsx' }], 'osv:querybatch:xlsx:unreachable'],
    ]
    for (const [options, batch, cause] of cases) {
      const error = await osvOf(options).query(batch).catch((e: unknown) => e)
      expect(error).toBeInstanceOf(PackageSourceError)
      expect((error as Error).message).toBe(`package-inspector:source:${cause}`)
    }
  })
})
