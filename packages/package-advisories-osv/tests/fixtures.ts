/**
 * OSV.dev answers the stand-in serves. `xlsx`, `exceljs` and `flatmap-stream` are the public answers
 * of 2026-11-27 (details trimmed to the fields the adapter reads); the `acme-*` packages are invented
 * to isolate one case each.
 */

/** Advisory ids per `<name>@<version>` (`<name>@*` for a query without a version). */
export const QUERIES: Record<string, string[]> = {
  'xlsx@0.18.5': ['GHSA-4r6h-8v6p-xvw6', 'GHSA-5pgg-2g8v-p4x9'],
  'xlsx@*': ['GHSA-3x9f-74h4-2fqr', 'GHSA-4r6h-8v6p-xvw6', 'GHSA-5pgg-2g8v-p4x9', 'GHSA-8vcr-vxm8-293m', 'GHSA-g973-978j-2c3p'],
  'exceljs@4.4.0': [],
  'flatmap-stream@*': ['GHSA-9x64-5r7x-2q53', 'GHSA-mh6f-8j2x-4483', 'MAL-2025-20690'],
  'flatmap-stream@0.1.1': ['GHSA-9x64-5r7x-2q53', 'MAL-2025-20690'],
  'acme-unrated@1.0.0': ['GHSA-uuuu-0000-0001'],
  'acme-withdrawn@1.0.0': ['GHSA-wwww-0000-0001', 'GHSA-uuuu-0000-0001'],
}

/** Pages of a paged query: the first answer carries a token, the second the rest. */
export const PAGES: Record<string, string[][]> = {
  'acme-paged@2.0.0': [['GHSA-pppp-0000-0001'], ['GHSA-pppp-0000-0002']],
}

export const VULNS: Record<string, Record<string, unknown>> = {
  'GHSA-4r6h-8v6p-xvw6': {
    id: 'GHSA-4r6h-8v6p-xvw6', summary: 'Prototype Pollution in sheetJS', aliases: ['CVE-2023-30533'],
    database_specific: { cwe_ids: ['CWE-1321'], severity: 'HIGH', github_reviewed: true },
    affected: [{
      package: { name: 'xlsx', ecosystem: 'npm', purl: 'pkg:npm/xlsx' }, ranges: [{ type: 'SEMVER', events: [{ introduced: '0' }] }],
      database_specific: { last_known_affected_version_range: '< 0.19.3' },
    }],
    severity: [{ type: 'CVSS_V3', score: 'CVSS:3.1/AV:L/AC:L/PR:N/UI:R/S:U/C:H/I:H/A:H' }],
  },
  'GHSA-5pgg-2g8v-p4x9': {
    id: 'GHSA-5pgg-2g8v-p4x9', summary: 'SheetJS Regular Expression Denial of Service (ReDoS)', aliases: ['CVE-2024-22363'],
    database_specific: { cwe_ids: ['CWE-1333'], severity: 'HIGH' },
    affected: [{ package: { name: 'xlsx', ecosystem: 'npm' }, ranges: [{ type: 'SEMVER', events: [{ introduced: '0' }, { fixed: '0.20.2' }] }] }],
  },
  'GHSA-9x64-5r7x-2q53': {
    id: 'GHSA-9x64-5r7x-2q53', summary: 'Malicious Package in flatmap-stream',
    database_specific: { cwe_ids: ['CWE-506'], severity: 'CRITICAL' },
    affected: [{ package: { name: 'flatmap-stream', ecosystem: 'npm' }, ranges: [{ type: 'SEMVER', events: [{ introduced: '0' }] }] }],
  },
  'MAL-2025-20690': {
    id: 'MAL-2025-20690', summary: 'Malicious code in flatmap-stream (npm)', details: 'The package flatmap-stream was found to contain malicious code.',
    database_specific: { 'malicious-packages-origins': null },
    affected: [{ package: { name: 'flatmap-stream', ecosystem: 'npm' }, ranges: [{ type: 'SEMVER', events: [{ introduced: '0' }] }] }],
  },
  'GHSA-uuuu-0000-0001': {
    id: 'GHSA-uuuu-0000-0001', details: 'An unrated flaw.\nMore text.',
    affected: [{ package: { name: 'acme-unrated', ecosystem: 'npm' }, ecosystem_specific: { severity: 'moderate' } }],
  },
  'GHSA-wwww-0000-0001': { id: 'GHSA-wwww-0000-0001', summary: 'Withdrawn', withdrawn: '2026-01-01T00:00:00Z', database_specific: { severity: 'HIGH' } },
  'GHSA-pppp-0000-0001': { id: 'GHSA-pppp-0000-0001', summary: 'First page', database_specific: { severity: 'LOW' } },
  'GHSA-pppp-0000-0002': { id: 'GHSA-pppp-0000-0002', summary: 'Second page', database_specific: { severity: 'MODERATE' } },
}
