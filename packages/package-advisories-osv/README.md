# @owlmeans/package-advisories-osv

The [OSV.dev](https://osv.dev) adapter of [`@owlmeans/package-inspector`](https://github.com/owlmeans/common/tree/main/packages/package-inspector)'s
`PackageAdvisories` port: every advisory affecting a package or one of its releases — GitHub
security advisories and the OpenSSF malicious-packages reports (`MAL-*`) — so the inspector's
`install` policy refuses a malicious package and passes over a vulnerable release.

## Installation

```sh
bun add @owlmeans/package-advisories-osv@^0.2.6-alpha.0 @owlmeans/package-inspector@^0.2.6-alpha.0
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
| `batchSize`, `maxPages`, `maxDetails`, `detailConcurrency` | 100, 3, 500, 4 | Bounds — past them a call fails rather than answers incompletely |
| `cacheTtlMs` | 1 hour | Advisory details reuse; `0` off |

## License

MIT

<!-- owlmeans:agent-guidance:start -->
## Agent guidance

This package ships embedded agent skills under `agent-meta/`. After installing your
`@owlmeans/*` packages, run the OwlMeans agent-skills installer to place them into
your project's skill store (`.agents/skills/`):

```sh
npx @owlmeans/agent-skills@^0.2.6-alpha.0
```

The embedded files are version-matched to this package release. Do not edit them
directly — they are regenerated on each publish. To contribute guidance edits,
open a PR against the source monorepo.
<!-- owlmeans:agent-guidance:end -->
