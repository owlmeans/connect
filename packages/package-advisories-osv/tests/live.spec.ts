import { describe, expect, test } from 'bun:test'
import { isSkip } from '@owlmeans/test'
import { AdvisorySeverity } from '@owlmeans/package-inspector'
import { createOsvAdvisories } from '../src/index.js'
import { gates } from './context.js'

const gate = gates.live
const it = isSkip(gate) ? test.skip : test
const skipped = isSkip(gate) ? ` (skipped: ${gate.reason})` : ''

/** The public OSV.dev API — `PACKAGE_ADVISORIES_OSV_LIVE=1`. Read-only. */
describe(`@owlmeans/package-advisories-osv — live OSV.dev${skipped}`, () => {
  it('xlsx@0.18.5 is flagged with its two high GHSA advisories; exceljs@4.4.0 is clean', async () => {
    const found = await createOsvAdvisories().query([{ name: 'xlsx', version: '0.18.5' }, { name: 'exceljs', version: '4.4.0' }])
    const xlsx = found.filter(advisory => advisory.affects.name === 'xlsx')
    expect(xlsx.map(advisory => advisory.id)).toEqual(expect.arrayContaining(['GHSA-4r6h-8v6p-xvw6', 'GHSA-5pgg-2g8v-p4x9']))
    expect(xlsx.every(advisory => advisory.severity === AdvisorySeverity.High)).toBe(true)
    expect(found.filter(advisory => advisory.affects.name === 'exceljs')).toEqual([])
  }, 60_000)

  it('flatmap-stream is malicious', async () => {
    const found = await createOsvAdvisories().query([{ name: 'flatmap-stream' }])
    expect(found.some(advisory => advisory.malicious)).toBe(true)
  }, 60_000)
})
