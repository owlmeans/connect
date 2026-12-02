---
name: package-insights-depsdev
description: "How to use @owlmeans/package-insights-depsdev (OwlMeans connect) — the deps.dev (v3) adapter of @owlmeans/package-inspector's PackageInsights port: createDepsDevInsights → version(name, version) (publish date, advisory keys, deprecation, licenses, verified provenance, related projects as source/issues with attestation) and project(id) (stars, forks, open issues, license, OpenSSF Scorecard), names and ids encoded as one path segment, cached answers, timeouts and retries over an injectable fetch. Auto-invoked when wiring the install policy's insights source, dating releases of an oversized npm packument, verifying a package's source repository or reading its Scorecard."
user-invocable: false
---
<!-- AUTO-GENERATED — do not edit. Regenerate via sync-agent-meta. -->

# @owlmeans/package-insights-depsdev

**Layer:** Server (Node/Bun; any runtime with `fetch`)
**Repo:** OwlMeans connect — the deps.dev half; the port, rules and policy are common's
`@owlmeans/package-inspector`
**Install:** `"@owlmeans/package-insights-depsdev": "^0.2.6-alpha.0"` in `dependencies`

## Public API

| Symbol | Kind | Purpose |
|---|---|---|
| `createDepsDevInsights(opts?)` | factory | `DepsDevInsights` (a `PackageInsights`, `id` `'deps.dev'`): `version(name, version)` → `PackageVersionInsight \| null`, `project(id)` → `PackageProjectInsight \| null` |
| `DepsDevInsightsOptions` | interface | `fetch?`, `apiUrl?`, `system?` (`npm`), `timeoutMs?` (10 s), `retries?` (3), `userAgent?`, `cacheTtlMs?` (10 min, `0` off) |
| `DEPSDEV_INSIGHTS`, `DEPSDEV_API_URL`, `DEPSDEV_SYSTEM`, `DEPSDEV_TIMEOUT`, `DEPSDEV_RETRIES`, `DEPSDEV_MAX_BYTES`, `DEPSDEV_CACHE_TTL`, `DEPSDEV_CACHE_SIZE`, `DEPSDEV_USER_AGENT`, `DEPSDEV_SOURCE_RELATION`, `DEPSDEV_ISSUES_RELATION`, `DEPSDEV_UNVERIFIED_PROVENANCE` | const | `'deps.dev'`, `https://api.deps.dev`, `'npm'`, 10 s, 3, 2 MiB, 10 min, 5 000, `@owlmeans/package-insights-depsdev`, `SOURCE_REPO`, `ISSUE_TRACKER`, `UNVERIFIED_METADATA` |

## Usage

```typescript
import { createDepsDevInsights } from '@owlmeans/package-insights-depsdev'

const insights = createDepsDevInsights({ fetch })
const release = await insights.version('@modelcontextprotocol/sdk', '1.20.0')
// { publishedAt: '2025-10-09T21:00:24Z', advisoryKeys: [8 GHSA ids], provenance: true,
//   projects: [{ id: 'github.com/modelcontextprotocol/typescript-sdk', kind: 'source', attested: true }], … }
const repository = await insights.project('github.com/exceljs/exceljs')
// { id, stars: 15517, forks: 2076, openIssues: 830, scorecard: 4, license: 'MIT', description }
```

Hand it to `createPackageInspector({ registry, advisories, insights, policy: 'install' })` — see
[[package-inspector]] "Install policy".

## What each member reads

- **`version`** — deps.dev's v3 version route (`GET /v3/systems/…`, with the system, the package
  name and the version as its path segments), each part encoded whole (`@modelcontextprotocol%2Fsdk`): `publishedAt`, `advisoryKeys[].id` (deduplicated),
  `isDeprecated` → `deprecated`, `licenses`, a `verified` entry in `slsaProvenances` or
  `attestations` → `provenance: true`, `relatedProjects` → `projects` (`SOURCE_REPO` → `source`,
  `ISSUE_TRACKER` → `issues`, else `other`; `attested` unless `relationProvenance` is
  `UNVERIFIED_METADATA`).
- **`project`** — deps.dev's v3 project route (the project id as its one path segment) with the id
  encoded whole (`github.com%2Fo%2Fr`):
  `starsCount`, `forksCount`, `openIssuesCount`, `license`, `description`,
  `scorecard.overallScore` → `scorecard` (0–10).
- A 404 is `null` (cached too); answers are cached `cacheTtlMs` per instance.

What the install policy uses it for: publish dates when the registry's version list is `partial`
(and the first publish when the registry gives none), the chosen release's provenance, the source
project that verifies a repository (an attested one even where the repository's manifest cannot be
read), and the Scorecard/stars reputation.

## Rules

- Failures throw `PackageSourceError` (`deps.dev:<version|project>:<subject>:<status|timeout|unreachable|malformed|too-large>`);
  the inspector turns it into `unknown` ("the deps.dev insights could not be asked").
- `advisoryKeys` carry no severity: advisories come from [[package-advisories-osv]] and the registry.
- Keep deps.dev's wire values here — the inspector stays source-neutral.

## Tests

`bun test ./tests` in the package.

- `insights.spec` — a real local HTTP stand-in answering like deps.dev v3 (`startStandIn`; names and
  ids must arrive as one encoded segment) over `fixtures.ts` (`xlsx`, `exceljs`,
  `@modelcontextprotocol/sdk` and the `exceljs` project as deps.dev answered on 2026-11-27): mapping,
  scoped encoding, provenance and attested relations, null and caching, another system, outages.
- `live.spec` — `PACKAGE_INSIGHTS_DEPSDEV_LIVE=1`: `exceljs@4.4.0`'s date and source repository with
  stars and a Scorecard; `@modelcontextprotocol/sdk@1.20.0`'s eight advisory keys. Read-only.

## Related

- [[package-inspector]] (`@owlmeans/package-inspector`) — the `PackageInsights` port and the install policy
- [[package-advisories-osv]] — the advisory database
- [[package-registry-npm]] — the registry whose oversized version lists this dates
