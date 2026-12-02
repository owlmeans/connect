---
name: package-advisories-osv
description: "How to use @owlmeans/package-advisories-osv (OwlMeans connect) — the OSV.dev adapter of @owlmeans/package-inspector's PackageAdvisories port: createOsvAdvisories → query(batch) of { name, version? } over the querybatch API (bounded batches, paged queries followed, advisory details fetched and cached for versioned coordinates), severities normalised (GitHub's, else the affected entry's), MAL-* and CWE-506 entries marked malicious, timeouts and retries over an injectable fetch. Auto-invoked when wiring the install policy's advisory source, checking whether a package or release is malicious or vulnerable, or debugging an advisory source that came back unavailable."
user-invocable: false
---
<!-- AUTO-GENERATED — do not edit. Regenerate via sync-agent-meta. -->

# @owlmeans/package-advisories-osv

**Layer:** Server (Node/Bun; any runtime with `fetch`)
**Repo:** OwlMeans connect — the OSV.dev half; the port, rules and policy are common's
`@owlmeans/package-inspector`
**Install:** `"@owlmeans/package-advisories-osv": "^0.2.7-alpha.0"` in `dependencies`

## Public API

| Symbol | Kind | Purpose |
|---|---|---|
| `createOsvAdvisories(opts?)` | factory | `OsvAdvisories` (a `PackageAdvisories`, `id` `'osv'`): `query(batch: PackageCoordinate[])` → `PackageAdvisory[]` |
| `OsvAdvisoriesOptions` | interface | `fetch?`, `apiUrl?`, `ecosystem?` (`npm`), `timeoutMs?` (15 s), `retries?` (3), `userAgent?`, `batchSize?` (100, ≤ 1000), `maxPages?` (3), `maxDetails?` (500), `detailConcurrency?` (4), `cacheTtlMs?` (1 h, `0` off) |
| `OSV_ADVISORIES`, `OSV_API_URL`, `OSV_QUERYBATCH_PATH`, `OSV_VULN_PATH`, `OSV_VULNERABILITY_PAGE`, `OSV_ECOSYSTEM` | const | `'osv'`, `https://api.osv.dev`, `/v1/querybatch`, `/v1/vulns`, `https://osv.dev/vulnerability`, `'npm'` |
| `OSV_BATCH_SIZE`, `OSV_MAX_PAGES`, `OSV_MAX_DETAILS`, `OSV_DETAIL_CONCURRENCY`, `OSV_TIMEOUT`, `OSV_RETRIES`, `OSV_MAX_BATCH_BYTES`, `OSV_MAX_VULN_BYTES`, `OSV_CACHE_TTL`, `OSV_CACHE_SIZE`, `OSV_USER_AGENT`, `OSV_MALICIOUS_PREFIX`, `OSV_MALICIOUS_CWE` | const | 100, 3, 500, 4, 15 s, 3, 8 MiB, 1 MiB, 1 h, 5 000, `@owlmeans/package-advisories-osv`, `MAL-`, `CWE-506` |

## Usage

```typescript
import { createPackageInspector } from '@owlmeans/package-inspector'
import { createNpmRegistry } from '@owlmeans/package-registry-npm'
import { createOsvAdvisories } from '@owlmeans/package-advisories-osv'
import { createDepsDevInsights } from '@owlmeans/package-insights-depsdev'

const inspector = createPackageInspector({
  registry: createNpmRegistry({ fetch }), advisories: createOsvAdvisories({ fetch }), insights: createDepsDevInsights({ fetch }),
  policy: 'install',
})

const found = await createOsvAdvisories().query([{ name: 'xlsx', version: '0.18.5' }, { name: 'flatmap-stream' }])
// xlsx@0.18.5: GHSA-4r6h-8v6p-xvw6 (high), GHSA-5pgg-2g8v-p4x9 (high); flatmap-stream: MAL-2025-20690 (malicious)
```

## What a query does

- Each coordinate is one query `{ package: { name, ecosystem }, version? }` of a `POST /v1/querybatch`
  (≤ `batchSize` per call); OSV answers ids only (`{}` for none). A query with `next_page_token` is
  asked again with `page_token`, ≤ `maxPages` rounds — more fail the call (`incomplete`): an advisory
  list is never answered in part.
- **With a version**: each id's details `GET /v1/vulns/<id>` (≤ `detailConcurrency` at once, cached
  `cacheTtlMs`, ≤ `maxDetails` per call else `too-many`): `severity` from `database_specific.severity`
  (GitHub), else the affected entry's `database_specific`/`ecosystem_specific` severity, else
  `unknown`; `title` = summary (else the first line of details); `aliases`; `range` from the affected
  entry's events (`>=a <b`, ranges joined by `||`); `url` the osv.dev page. A `withdrawn` advisory is
  dropped; a 404 detail is kept with `unknown` severity.
- **Without a version** (the whole package): ids alone — `malicious` from the `MAL-` prefix, severity
  `unknown` for the rest — cheap enough for packages with hundreds of historical advisories. The
  install policy reads it only for malware.
- `MAL-*` (OpenSSF malicious packages) and CWE-506 ("Embedded Malicious Code", GitHub's "Malicious
  Package in …") → `malicious: true`, `critical`.
- `affects` is exactly the coordinate asked; GHSA ids stay as OSV spells them, so the npm registry's
  own advisories (`npm` source) merge with them in the inspector.

## Rules

- Failures throw `PackageSourceError` (`osv:<querybatch|vuln|vulns>:<subject>:<status|timeout|unreachable|malformed|too-large|incomplete|too-many>`);
  the inspector turns it into `unknown` ("the osv advisories could not be asked") — never installable.
- Pass the same pinned `fetch` as the registry; keep the public API in production.
- Keep OSV's wire values here — the inspector stays source-neutral.

## Tests

`bun test ./tests` in the package.

- `advisories.spec` — a real local HTTP stand-in answering like OSV.dev (`startStandIn`: querybatch
  shapes with `{}` and `next_page_token`, vulns, 404s, `flaky` 503, `acme-endless` paging forever)
  over `fixtures.ts` (`xlsx`, `exceljs`, `flatmap-stream` as OSV answered on 2026-11-27; `acme-*`
  invented): severities and ranges, details cached, MAL and CWE-506, version-less queries by id, the
  affected entry's severity, withdrawn dropped, paging, batch bounds, another ecosystem, every failure.
- `live.spec` — `PACKAGE_ADVISORIES_OSV_LIVE=1`: `xlsx@0.18.5` flagged with its two high GHSA
  advisories, `exceljs@4.4.0` clean, `flatmap-stream` malicious. Read-only.

## Related

- [[package-inspector]] (`@owlmeans/package-inspector`) — the `PackageAdvisories` port and the install policy
- [[package-registry-npm]] — npm's own bulk advisories, merged with these by id
- [[package-insights-depsdev]] — publish dates and repository reputation
