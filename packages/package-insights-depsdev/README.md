# @owlmeans/package-insights-depsdev

The [deps.dev](https://deps.dev) adapter of [`@owlmeans/package-inspector`](https://github.com/owlmeans/common/tree/main/packages/package-inspector)'s
`PackageInsights` port: a release's publish date, advisory keys and source repository, and the
repository's stars and OpenSSF Scorecard — what the inspector's `install` policy dates releases from
(when a registry document is too large) and verifies a repository with.

## Installation

The `0.2.7-alpha.0` prerelease is available on npm.

```sh
bun add @owlmeans/package-insights-depsdev@^0.2.7-alpha.0 @owlmeans/package-inspector@^0.2.7-alpha.0
```

## Usage

```ts
import { createDepsDevInsights } from '@owlmeans/package-insights-depsdev'

const insights = createDepsDevInsights()
const release = await insights.version('exceljs', '4.4.0')
// { publishedAt: '2023-10-19T19:49:55Z', advisoryKeys: [], projects: [{ id: 'github.com/exceljs/exceljs', kind: 'source', … }], … }
const repository = await insights.project('github.com/exceljs/exceljs')
// { id, stars: 15517, forks: 2076, scorecard: 4, … }
```

Pass it to `createPackageInspector({ registry, advisories, insights, policy: 'install' })`.

## Configuration

| Option | Default | Purpose |
|---|---|---|
| `fetch` | global `fetch` | A pinned or proxied client |
| `apiUrl` | `https://api.deps.dev` | The API |
| `system` | `npm` | The deps.dev package system |
| `timeoutMs`, `retries`, `userAgent` | 10 s, 3, the package name | Per request |
| `cacheTtlMs` | 10 minutes | Answer reuse; `0` off |

## API

| Export | Purpose |
|---|---|
| `createDepsDevInsights(options?)` | A `DepsDevInsights` (`PackageInsights`, id `'deps.dev'`). `version(name, version)` answers a release's publish date, advisory keys, deprecation, licenses, a verified provenance and its related projects (`source`, `issues` or `other`, `attested` unless read from unverified metadata); `project(id)` answers a repository's stars, forks, open issues, license, description and OpenSSF Scorecard score. A 404 is `null`; any other failure throws `PackageSourceError` (`deps.dev:<version\|project>:<subject>:<cause>`). |
| `DEPSDEV_INSIGHTS`, `DEPSDEV_API_URL`, `DEPSDEV_SYSTEM` | The source id, deps.dev's API (v3), the default package system. |
| `DEPSDEV_TIMEOUT`, `DEPSDEV_RETRIES`, `DEPSDEV_MAX_BYTES`, `DEPSDEV_CACHE_TTL`, `DEPSDEV_CACHE_SIZE`, `DEPSDEV_USER_AGENT` | Defaults and caps: 2 MiB per answer, 5 000 cached answers. |
| `DEPSDEV_SOURCE_RELATION`, `DEPSDEV_ISSUES_RELATION`, `DEPSDEV_UNVERIFIED_PROVENANCE` | The deps.dev relation and provenance values the adapter reads (`SOURCE_REPO`, `ISSUE_TRACKER`, `UNVERIFIED_METADATA`). |
| `DepsDevInsights`, `DepsDevInsightsOptions` | Types. |

The package has one entry point; there are no subpath exports.

## Related packages

- [`@owlmeans/package-inspector`](https://github.com/owlmeans/common/tree/main/packages/package-inspector) (common) — the verdict engine and its `PackageInsights` port: the `install` policy dates releases and weighs repositories through this source, `auditLock` dates entries
- [`@owlmeans/package-registry-npm`](../package-registry-npm) — the npm registry adapter; `appendNpmRegistry(ctx, { policy: 'install', insights })` wires this source into the inspector it registers
- [`@owlmeans/package-advisories-osv`](../package-advisories-osv) — the OSV.dev advisories source an install-policy inspector takes beside it

The `package-insights-depsdev` skill covers the same adapter for agents.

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
