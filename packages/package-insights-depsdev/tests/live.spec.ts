import { describe, expect, test } from 'bun:test'
import { isSkip } from '@owlmeans/test'
import { createDepsDevInsights } from '../src/index.js'
import { gates } from './context.js'

const gate = gates.live
const it = isSkip(gate) ? test.skip : test
const skipped = isSkip(gate) ? ` (skipped: ${gate.reason})` : ''

/** The public deps.dev API — `PACKAGE_INSIGHTS_DEPSDEV_LIVE=1`. Read-only. */
describe(`@owlmeans/package-insights-depsdev — live deps.dev${skipped}`, () => {
  it('exceljs@4.4.0: its date and source repository, the repository with stars and a Scorecard', async () => {
    const insights = createDepsDevInsights()
    const release = await insights.version('exceljs', '4.4.0')
    expect(release?.publishedAt).toBe('2023-10-19T19:49:55Z')
    const source = release?.projects.find(entry => entry.kind === 'source')
    expect(source?.id).toBe('github.com/exceljs/exceljs')
    const project = await insights.project(source!.id)
    expect(project?.stars).toBeGreaterThan(1_000)
    expect(typeof project?.scorecard).toBe('number')
  }, 60_000)

  it('@modelcontextprotocol/sdk@1.20.0 links eight advisories', async () => {
    const release = await createDepsDevInsights().version('@modelcontextprotocol/sdk', '1.20.0')
    expect(release?.advisoryKeys.length).toBeGreaterThanOrEqual(8)
  }, 60_000)
})
