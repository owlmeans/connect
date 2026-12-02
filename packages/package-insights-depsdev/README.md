# @owlmeans/package-insights-depsdev

The [deps.dev](https://deps.dev) adapter of [`@owlmeans/package-inspector`](https://github.com/owlmeans/common/tree/main/packages/package-inspector)'s
`PackageInsights` port: a release's publish date, advisory keys and source repository, and the
repository's stars and OpenSSF Scorecard — what the inspector's `install` policy dates releases from
(when a registry document is too large) and verifies a repository with.

## Installation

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

## License

MIT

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
