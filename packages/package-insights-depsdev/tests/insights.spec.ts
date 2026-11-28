import { afterAll, describe, expect, test } from 'bun:test'
import { PackageSourceError } from '@owlmeans/package-inspector'
import { createDepsDevInsights, DEPSDEV_INSIGHTS } from '../src/index.js'
import type { DepsDevInsightsOptions } from '../src/index.js'
import { startStandIn } from './context.js'

const standIn = startStandIn()
afterAll(() => standIn.stop())

const insightsOf = (extra: DepsDevInsightsOptions = {}) => createDepsDevInsights({ ...standIn.options, ...extra })
const callsAfter = (mark: number): string[] => standIn.calls.slice(mark)

describe('@owlmeans/package-insights-depsdev — version', () => {
  test('a release\'s date, advisory keys, licenses and related projects, normalised', async () => {
    const insights = insightsOf()

    expect(insights.id).toBe(DEPSDEV_INSIGHTS)
    expect(await insights.version('xlsx', '0.18.5')).toEqual({
      publishedAt: '2022-03-24T14:23:09Z', advisoryKeys: ['GHSA-4r6h-8v6p-xvw6', 'GHSA-5pgg-2g8v-p4x9'], deprecated: false, licenses: ['Apache-2.0'],
      projects: [
        { id: 'github.com/sheetjs/sheetjs', kind: 'issues', attested: false }, { id: 'github.com/sheetjs/sheetjs', kind: 'source', attested: false },
      ],
    })
    expect(await insights.version('acme-deprecated', '1.0.0')).toEqual({
      publishedAt: '2024-01-01T00:00:00Z', advisoryKeys: ['GHSA-x'], projects: [], deprecated: true,
    })
  })

  test('a scoped name is encoded as one segment; a verified attestation is provenance and an attested relation', async () => {
    const mark = standIn.calls.length
    const sdk = await insightsOf().version('@modelcontextprotocol/sdk', '1.20.0')

    expect(sdk?.advisoryKeys).toHaveLength(8)
    expect(sdk?.provenance).toBe(true)
    expect(sdk?.projects).toEqual([{ id: 'github.com/modelcontextprotocol/typescript-sdk', kind: 'source', attested: true }])
    expect(callsAfter(mark)).toEqual(['/v3/systems/npm/packages/%40modelcontextprotocol%2Fsdk/versions/1.20.0'])
  })

  test('an unknown release is null; answers are cached', async () => {
    const insights = insightsOf()
    const mark = standIn.calls.length

    expect(await insights.version('exceljs', '9.9.9')).toBeNull()
    expect(await insights.version('exceljs', '9.9.9')).toBeNull()
    expect((await insights.version('exceljs', '4.4.0'))?.publishedAt).toBe('2023-10-19T19:49:55Z')
    expect((await insights.version('exceljs', '4.4.0'))?.publishedAt).toBe('2023-10-19T19:49:55Z')
    expect(callsAfter(mark)).toEqual(['/v3/systems/npm/packages/exceljs/versions/9.9.9', '/v3/systems/npm/packages/exceljs/versions/4.4.0'])
    expect(await insightsOf({ system: 'pypi' }).version('exceljs', '4.4.0')).toBeNull()
  })
})

describe('@owlmeans/package-insights-depsdev — project', () => {
  test('stars, forks, open issues, license and the Scorecard; the id encoded whole; unknown is null', async () => {
    const mark = standIn.calls.length

    expect(await insightsOf().project('github.com/exceljs/exceljs')).toEqual({
      id: 'github.com/exceljs/exceljs', stars: 15517, forks: 2076, openIssues: 830, scorecard: 4, license: 'MIT', description: 'Excel Workbook Manager',
    })
    expect(callsAfter(mark)).toEqual(['/v3/projects/github.com%2Fexceljs%2Fexceljs'])
    expect(await insightsOf().project('github.com/acme/none')).toBeNull()
  })

  test('an outage or an unreachable host is a PackageSourceError naming the cause', async () => {
    const outage = await insightsOf().version('flaky', '1.0.0').catch((e: unknown) => e)
    expect([outage instanceof PackageSourceError, (outage as Error).message]).toEqual([true, 'package-inspector:source:deps.dev:version:flaky@1.0.0:503'])
    const unreachable = await insightsOf({ apiUrl: 'http://127.0.0.1:9' }).project('github.com/a/b').catch((e: unknown) => e)
    expect((unreachable as Error).message).toBe('package-inspector:source:deps.dev:project:github.com/a/b:unreachable')
  })
})
