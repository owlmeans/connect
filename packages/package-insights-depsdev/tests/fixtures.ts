/**
 * deps.dev answers the stand-in serves: `xlsx`, `exceljs`, `@modelcontextprotocol/sdk` and the
 * `exceljs` project are the public answers of 2026-11-27 (trimmed); `acme-*` is invented.
 */

/** Version answers by `<system>/<name>@<version>`. */
export const VERSIONS: Record<string, Record<string, unknown>> = {
  'npm/xlsx@0.18.5': {
    versionKey: { system: 'NPM', name: 'xlsx', version: '0.18.5' }, publishedAt: '2022-03-24T14:23:09Z', isDefault: true, isDeprecated: false,
    deprecatedReason: '', licenses: ['Apache-2.0'], advisoryKeys: [{ id: 'GHSA-4r6h-8v6p-xvw6' }, { id: 'GHSA-5pgg-2g8v-p4x9' }],
    links: [{ label: 'HOMEPAGE', url: 'https://sheetjs.com/' }, { label: 'SOURCE_REPO', url: 'git://github.com/SheetJS/sheetjs.git' }],
    slsaProvenances: [], attestations: [], registries: ['https://registry.npmjs.org/'],
    relatedProjects: [
      { projectKey: { id: 'github.com/sheetjs/sheetjs' }, relationProvenance: 'UNVERIFIED_METADATA', relationType: 'ISSUE_TRACKER' },
      { projectKey: { id: 'github.com/sheetjs/sheetjs' }, relationProvenance: 'UNVERIFIED_METADATA', relationType: 'SOURCE_REPO' },
    ],
  },
  'npm/exceljs@4.4.0': {
    versionKey: { system: 'NPM', name: 'exceljs', version: '4.4.0' }, publishedAt: '2023-10-19T19:49:55Z', isDefault: true, isDeprecated: false,
    licenses: ['MIT'], advisoryKeys: [], slsaProvenances: [], attestations: [],
    relatedProjects: [
      { projectKey: { id: 'github.com/exceljs/exceljs' }, relationProvenance: 'UNVERIFIED_METADATA', relationType: 'ISSUE_TRACKER' },
      { projectKey: { id: 'github.com/exceljs/exceljs' }, relationProvenance: 'UNVERIFIED_METADATA', relationType: 'SOURCE_REPO' },
    ],
  },
  'npm/@modelcontextprotocol/sdk@1.20.0': {
    versionKey: { system: 'NPM', name: '@modelcontextprotocol/sdk', version: '1.20.0' }, publishedAt: '2025-10-09T21:00:24Z', isDefault: false,
    isDeprecated: false, licenses: ['MIT'],
    advisoryKeys: [
      { id: 'GHSA-345p-7cg4-v4c7' }, { id: 'GHSA-46jr-4wx8-v453' }, { id: 'GHSA-6prh-2h8m-c8cw' }, { id: 'GHSA-6qxp-vccf-f47h' },
      { id: 'GHSA-8r9q-7v3j-jr4g' }, { id: 'GHSA-f897-62hf-6gxq' }, { id: 'GHSA-rvq5-wwqv-78pq' }, { id: 'GHSA-w48q-cv73-mx4w' },
    ],
    slsaProvenances: [{ sourceRepository: 'https://github.com/modelcontextprotocol/typescript-sdk', verified: true }],
    attestations: [{ type: 'https://slsa.dev/provenance/v1', verified: true }],
    relatedProjects: [{ projectKey: { id: 'github.com/modelcontextprotocol/typescript-sdk' }, relationProvenance: 'SLSA_ATTESTATION', relationType: 'SOURCE_REPO' }],
  },
  'npm/acme-deprecated@1.0.0': { publishedAt: '2024-01-01T00:00:00Z', isDeprecated: true, advisoryKeys: [{ id: 'GHSA-x' }, { id: 'GHSA-x' }, {}], relatedProjects: [{}] },
}

/** Project answers by id. */
export const PROJECTS: Record<string, Record<string, unknown>> = {
  'github.com/exceljs/exceljs': {
    projectKey: { id: 'github.com/exceljs/exceljs' }, openIssuesCount: 830, starsCount: 15517, forksCount: 2076, license: 'MIT',
    description: 'Excel Workbook Manager', homepage: '',
    scorecard: { date: '2026-08-24T00:00:00Z', repository: { name: 'github.com/exceljs/exceljs' }, overallScore: 4, checks: [] },
  },
}
