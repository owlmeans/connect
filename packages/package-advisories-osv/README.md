# @owlmeans/package-advisories-osv

The [OSV.dev](https://osv.dev) adapter of [`@owlmeans/package-inspector`](https://github.com/owlmeans/common/tree/main/packages/package-inspector)'s
`PackageAdvisories` port: every advisory affecting a package or one of its releases — GitHub
security advisories and the OpenSSF malicious-packages reports (`MAL-*`) — so the inspector's
`install` policy refuses a malicious package and passes over a vulnerable release.

## Installation

The `0.2.7-alpha.0` prerelease is available on npm.

```sh
bun add @owlmeans/package-advisories-osv@^0.2.7-alpha.0 @owlmeans/package-inspector@^0.2.7-alpha.0
```

## Usage

```ts
import { createPackageInspector } from '@owlmeans/package-inspector'
import { createOsvAdvisories } from '@owlmeans/package-advisories-osv'
import { createNpmRegistry } from '@owlmeans/package-registry-npm'

const inspector = createPackageInspector({ registry: createNpmRegistry(), advisories: createOsvAdvisories(), policy: 'install' })
const advisories = await createOsvAdvisories().query([{ name: 'xlsx', version: '0.18.5' }])
// GHSA-4r6h-8v6p-xvw6 (high), GHSA-5pgg-2g8v-p4x9 (high)
```

## Configuration

| Option | Default | Purpose |
|---|---|---|
| `fetch` | global `fetch` | A pinned or proxied client |
| `apiUrl` | `https://api.osv.dev` | The API |
| `ecosystem` | `npm` | The OSV ecosystem of the coordinates |
| `timeoutMs`, `retries`, `userAgent` | 15 s, 3, the package name | Per request |
| `batchSize` | 100 (at most 1000) | Queries per querybatch call; more coordinates take more calls |
| `maxPages`, `maxDetails` | 3, 500 | Bounds — past them a call fails rather than answers incompletely |
| `detailConcurrency` | 4 | Advisory details read at once |
| `cacheTtlMs` | 1 hour | Advisory details reuse; `0` off |

## API

| Export | Purpose |
|---|---|
| `createOsvAdvisories(options?)` | An `OsvAdvisories` (`PackageAdvisories`, id `'osv'`): `query(coordinates)` answers every advisory affecting each `{ name, version? }`. With a version, each advisory's details are read — severity, title, aliases, affected range — and a withdrawn one is left out; without one, an advisory is answered by its id alone. `MAL-*` advisories (and, from the details, CWE-506 ones) are `malicious` and `critical`; any other without a known severity is `unknown`. A failure throws `PackageSourceError` (`osv:<what>:<subject>:<cause>`). |
| `OSV_ADVISORIES`, `OSV_API_URL`, `OSV_QUERYBATCH_PATH`, `OSV_VULN_PATH`, `OSV_VULNERABILITY_PAGE`, `OSV_ECOSYSTEM` | The source id, OSV.dev's API and paths, the advisory page each result links to, the default ecosystem. |
| `OSV_BATCH_SIZE`, `OSV_MAX_PAGES`, `OSV_MAX_DETAILS`, `OSV_DETAIL_CONCURRENCY`, `OSV_TIMEOUT`, `OSV_RETRIES`, `OSV_MAX_BATCH_BYTES`, `OSV_MAX_VULN_BYTES`, `OSV_CACHE_TTL`, `OSV_CACHE_SIZE`, `OSV_USER_AGENT` | Defaults and caps: 8 MiB per querybatch answer, 1 MiB per advisory, 5 000 cached advisories. |
| `OSV_MALICIOUS_PREFIX`, `OSV_MALICIOUS_CWE` | `'MAL-'`, `'CWE-506'` — what marks an advisory malicious. |
| `OsvAdvisories`, `OsvAdvisoriesOptions` | Types. |

The package has one entry point; there are no subpath exports.

## Related packages

- [`@owlmeans/package-inspector`](https://github.com/owlmeans/common/tree/main/packages/package-inspector) (common) — the verdict engine and its `PackageAdvisories` port: the `install` policy and `auditLock` ask this source
- [`@owlmeans/package-registry-npm`](../package-registry-npm) — the npm registry adapter; `appendNpmRegistry(ctx, { policy: 'install', advisories })` wires this source into the inspector it registers
- [`@owlmeans/package-insights-depsdev`](../package-insights-depsdev) — the deps.dev insights source an install-policy inspector takes beside it

The `package-advisories-osv` skill covers the same adapter for agents.

## License

MIT — see the repository [LICENSE](https://github.com/owlmeans/connect/blob/main/LICENSE).

<!-- owlmeans:agent-guidance:start -->
## Agent guidance

This package ships embedded agent skills under `agent-meta/`. After installing your
`@owlmeans/*` packages, run the OwlMeans agent-skills installer to place them into
your project's skill store (`.agents/skills/`):

```sh
npx @owlmeans/agent-skills@^0.2.7-alpha.0
```

The embedded files are version-matched to this package release. Do not edit them
directly — they are regenerated on each publish. To contribute guidance edits,
open a PR against the source monorepo.
<!-- owlmeans:agent-guidance:end -->
