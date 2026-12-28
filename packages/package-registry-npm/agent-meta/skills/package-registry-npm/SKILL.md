---
name: package-registry-npm
description: "How to use @owlmeans/package-registry-npm (OwlMeans connect) — the npm adapter of @owlmeans/package-inspector's PackageRegistry port: createNpmRegistry (packuments with a size cap and the latest-version fallback, bulk weekly download counts, name neighbours, the repository's own package.json on GitHub/GitLab, npm search, dated version lists, npm bulk advisories, integrity-verified tarballs, Bun's trusted install-script names), appendNpmRegistry (explicit registration, the inspector's install policy passed through), the repository locator with documentation index pages, npm's security-holding marker and timeouts over an injectable fetch. Auto-invoked when verifying an npm package, searching npm, picking an aged release, reading npm advisories or a tarball, or debugging an npm verdict that came back unknown."
user-invocable: false
---
<!-- AUTO-GENERATED — do not edit. Regenerate via sync-agent-meta. -->

# @owlmeans/package-registry-npm

**Layer:** Server (Node/Bun; any runtime with `fetch`)
**Repo:** OwlMeans connect — the npm half; the verdict engine, rules and host are common's
`@owlmeans/package-inspector`
**Install:** `"@owlmeans/package-registry-npm": "^0.2.8"` in `dependencies`

## Public API

| Symbol | Kind | Purpose |
|---|---|---|
| `createNpmRegistry(opts?)` | factory | `NpmRegistry` (a `PackageRegistry`, `id` `'npm'`, every optional member implemented): `manifest`, `downloads`, `neighbours`, `repositoryManifest`, `search`, `versions`, `advisories`, `tarball`, `relations`, `trustedInstallScripts` |
| `appendNpmRegistry(ctx, opts?)` | fn | `appendPackageInspector(ctx, { registry: createNpmRegistry(opts), thresholds, concurrency, now, policy?, advisories?, insights?, minReleaseAgeDays?, licenses? })` — reach it with `ensurePackageInspectorService(ctx).get(NPM_REGISTRY)` |
| `createRepositoryLocator(hosts?)` / `repositoryLocator` | helper | `locate(url, directory?)` → `{ host, path, directory? } \| null`, `webOf(location)`, `rawUrlOf(location, file)`, `docsPages(repository)` → raw `docs/README.md`, `docs/index.md`, `examples/README.md` at the package directory then the root (a web-research `repositoryDocs.pages`) |
| `NpmRegistryOptions` | interface | `fetch?`, `registryUrl?`, `downloadsUrl?`, `repositoryHosts?` (`{ githubRaw?, gitlab? }`), `timeoutMs?` (10 s), `userAgent?`, `retries?` (3), `maxNeighbours?` (5), `maxVariants?` (1024), `maxScopedLookups?` (8), `maxDocumentBytes?` (4 MiB), `maxReadmeChars?` (64 000), `cacheTtlMs?` (10 min, `0` off), `maxVersionsBytes?` (48 MiB), `maxTarballBytes?` (16 MiB), `searchSize?` (20), `trustedInstallScripts?` (`BUN_DEFAULT_TRUSTED_DEPENDENCIES`) |
| `AppendNpmRegistryOptions` | interface | `NpmRegistryOptions` + every inspector option but `registry` |
| `NPM_REGISTRY`, `NPM_REGISTRY_URL`, `NPM_DOWNLOADS_URL`, `NPM_PACKAGE_PAGE_URL`, `NPM_HOLDING_VERSION`, `NPM_HOLDING_DESCRIPTION`, `NPM_INSTALL_SCRIPTS`, `NPM_BULK_LIMIT` | const | `'npm'`, `https://registry.npmjs.org`, `https://api.npmjs.org`, `https://www.npmjs.com/package`, `'0.0.1-security'`, `'security holding package'`, `preinstall`/`install`/`postinstall`, `128` |
| `NPM_SEARCH_PATH`, `NPM_SEARCH_SIZE`, `NPM_SEARCH_MAX_SIZE`, `NPM_ADVISORIES_PATH`, `NPM_ADVISORIES_BATCH`, `NPM_MALICIOUS_CWE`, `NPM_MAX_VERSIONS_BYTES`, `NPM_ABBREVIATED_ACCEPT`, `NPM_DOCUMENT_CACHE_TTL`, `NPM_DOCUMENT_CACHE_SIZE`, `NPM_MAX_TARBALL_BYTES`, `NPM_REPOSITORY_DOCS_FILES` | const | `/-/v1/search`, 20, 250; `/-/npm/v1/security/advisories/bulk`, 100 names per call, `CWE-506`; 48 MiB, `application/vnd.npm.install-v1+json`; 60 s / 8 packuments kept; 16 MiB; the three docs index files |
| `BUN_DEFAULT_TRUSTED_DEPENDENCIES` | const | A short vendored excerpt of Bun's default trusted dependencies (each name checked in oven-sh/bun `src/install/default-trusted-dependencies.txt`); only names on Bun's list may be added |
| `NPM_DOWNLOADS_PERIOD`, `NPM_BULK_CONCURRENCY`, `NPM_SCOPED_CONCURRENCY`, `NPM_RETRIES`, `NPM_RETRY_STATUSES`, `NPM_RETRY_BACKOFF`, `NPM_RETRY_MAX_WAIT`, `NPM_TIMEOUT`, `NPM_MAX_DOCUMENT_BYTES`, `NPM_MAX_SMALL_BYTES`, `NPM_MAX_README_CHARS`, `NPM_README_FILES`, `NPM_MAX_NEIGHBOURS`, `NPM_MAX_VARIANTS`, `NPM_MAX_SCOPED_LOOKUPS`, `NPM_CACHE_TTL`, `NPM_CACHE_SIZE`, `NPM_USER_AGENT` | const | `last-week`; 2 / 2 calls in flight; 3 retries on 429/502/503/504, 1 s doubling, ≤ 10 s; 10 s; 4 MiB packument, 1 MiB other documents; 64 000-char readme; 5 neighbours of ≤ 1024 variants, ≤ 8 scoped lookups; 10 min / 20 000 cached counts; `@owlmeans/package-registry-npm` |
| `GITHUB_RAW_URL`, `GITHUB_URL`, `GITLAB_URL` | const | `https://raw.githubusercontent.com`, `https://github.com`, `https://gitlab.com` |
| `RepositoryHost` | enum | `github`, `gitlab` |
| `NpmFetch`, `NpmRepositoryHosts`, `NpmRegistry`, `RepositoryLocation`, `RepositoryLocator` | types | |

## Usage

```typescript
import { createPackageInspector, PackageVerdictKind } from '@owlmeans/package-inspector'
import { createNpmRegistry } from '@owlmeans/package-registry-npm'

const inspector = createPackageInspector({ registry: createNpmRegistry({ timeoutMs: 8_000 }) })
const [dayjs, loadsh] = await inspector.inspectAll(['dayjs', 'loadsh'])
// dayjs: genuine (provenance, popular); loadsh: suspicious, lookalikeOf 'lodash', copied-description
```

## What each member reads

- **`manifest`** — the full packument `GET <registry>/<name>` (scoped: `@scope%2fname`), read up to
  `maxDocumentBytes` (a declared length past the cap skips the read). Larger documents — `react`,
  `vite`, `next`, `typescript`, `@types/node` run to 7–40 MB — are read through
  `<registry>/<name>/latest` instead, the readme from the repository (`README.md`, `readme.md`), and
  the facts are `partial` (no dates, no version count). Holding = latest `0.0.1-security` or the
  description "security holding package". `unpublished` = `time.unpublished` with no versions.
  `installScripts` = the latest version's `preinstall`/`install`/`postinstall`, plus `install` for a
  `gypfile`. `provenance` = `dist.attestations.provenance`. `entry` = the latest version's `type`,
  `main`, `module`, `types` (else `typings`) and `exports` (JSON values only), absent when it declares none.
- **`downloads`** — `GET <downloads>/downloads/point/last-week/<a,b,…>`: unscoped names in bulk calls of
  ≤ 128 (npm answers 400 past that), two in flight; scoped names one call each (npm refuses them in
  bulk). A missing name is `null` in the bulk map, a 404 alone. A single name gets npm's single-package
  shape. Counts are cached per registry instance.
- **`neighbours`** — `packageNameHelper.variants(name)` (≤ `maxVariants`, ≤ `maxScopedLookups` scoped
  ones) priced through `downloads`; the existing ones, most downloaded first, ≤ `maxNeighbours`. npm
  search is never used: `/-/v1/search?text=loadsh` does not return `lodash`.
- **`repositoryManifest`** — `package.json` at `HEAD` of the repository on GitHub
  (`raw.githubusercontent.com/<o>/<r>/HEAD/<dir>/package.json`) or GitLab (`/-/raw/HEAD/`), at the
  declared `directory`; `root` when it is `private` or declares workspaces. Other hosts → `null`.
- **`search(text, { size? })`** — `GET <registry>/-/v1/search?text=…&size=…` (≤ 250): `name`,
  `version`, `description`, `links` (`page`, `homepage`, `repository`, `bugs`), `license`,
  `published`, `weeklyDownloads`, `dependents` (npm sends a string), `score` (`searchScore`).
  Discovery only — never a neighbour source.
- **`versions(name)`** — the full packument read up to `maxVersionsBytes`: per version `published`
  (`time[<version>]`), `deprecated`, `installScripts` (as for the latest), `prerelease`. A packument
  `manifest` read within `maxDocumentBytes` is kept 60 s and reused (one fetch for manifest + versions
  + tarball). Past the cap: the abbreviated document (`accept: application/vnd.npm.install-v1+json`,
  no dates; `hasInstallScript` → `['install']`), `partial: true`; past that, the latest alone.
- **`advisories(batch)`** — `POST <registry>/-/npm/v1/security/advisories/bulk` with
  `{ "<name>": ["<version>"] }`; npm answers per name, so each call carries ONE version of a name
  (rounds) and every advisory's `affects` is exact. Coordinates without a version are skipped. `id` =
  the GHSA id in its `url` (npm's numeric id kept as alias `npm:<id>`), severity `info`/`low` → low,
  `moderate`, `high`, `critical`; CWE-506 → `malicious`; `vulnerable_versions` → `range`.
- **`tarball(name, version)`** — the version document (from a kept packument, else
  `/<name>/<version>`), `dist.tarball` read ONLY from the registry's own origin (else
  `foreign-host`), ≤ `maxTarballBytes` (else `too-large`), its sha512 compared with `dist.integrity`
  (`integrity` on mismatch, `no-integrity` when only a sha1 is declared). Returns `{ name, version,
  bytes, integrity, size }`; extract with `@owlmeans/file-streams`' `archiveHelper.extract`.
- **`relations(name, version?)`** — what one release needs, from the version document (the latest when no
  version is given): `dependencies` and `optional` names (npm repeats an optional dependency in
  `dependencies`; it is listed as optional only).

Every request goes through the inspector's shared `createPackageHttp`: `user-agent`, a timeout, and a
retry on 429/502/503/504 after `retry-after` (else 1 s, 2 s, 4 s; ≤ 10 s each, `retries` times) —
npm's download counts API throttles bursts.

## Rules

- A 404 is `null`; anything else throws `PackageRegistryError` (`npm:<packument|abbreviated|latest|version|downloads|repository|readme|search|advisories|tarball>:<subject>:<status|timeout|unreachable|malformed|too-large|integrity|no-integrity|no-tarball|foreign-host>`).
  The inspector turns that into an `unknown` verdict, so a throttled npm never yields `genuine`.
- Pass `fetch` for a pinned or proxied client; keep the defaults' public hosts in production.
- Register only through `appendNpmRegistry(ctx, opts)` (or pass the registry to
  `createPackageInspector`) — nothing registers on import.
- Keep npm's wire values here — `@owlmeans/package-inspector` stays registry-neutral; the rules
  for any adapter are its skill's "Writing a registry adapter".

## Pitfalls

- An `unknown` verdict with `unavailable` means npm could not be asked (a timeout, a throttle past
  `retries`, an unreadable answer) — retry later; never treat it as installable.
- Facts marked `partial` (a packument past `maxDocumentBytes`) carry no dates or version count, so
  the drafting `young` rule cannot fire for them; under the install policy `versions` (48 MiB) or the
  insights source supplies the dates.
- `trustedInstallScripts` is Bun's list, not npm's: npm itself trusts no install script.
- One registry instance caches download counts for `cacheTtlMs`; build a new one (or pass
  `cacheTtlMs: 0`) where fresh counts matter.

## Tests

`bun test ./tests` in the package.

- Offline specs run against a real local HTTP stand-in (`startStandIn` in the test context:
  packuments, bulk downloads with `null`s, the 128 limit, raw repository files, 404s, a streamed
  oversized packument, a throttled call, search, the bulk advisories POST (`posts`), abbreviated
  documents, version documents and archives — `{base}` in a `dist.tarball` is the stand-in):
  `registry.spec` (facts mapping, scoped names, the latest-version fallback, failures naming their
  cause, bulk pricing, retries, neighbours, the repository manifest), `releases.spec` (dated
  versions sharing the packument, the abbreviated and latest-only fallbacks, advisories in rounds with
  GHSA ids and malware, tarball integrity and every refusal, search, trusted names), `repository.spec`
  (every declared repository form, browse, raw and docs index URLs), `append.spec` (registration; the
  install policy over the registry's own advisories).
- `live.spec` is gated by `PACKAGE_REGISTRY_NPM_LIVE=1`: `dayjs` genuine, `loadsh` suspicious
  lookalike of `lodash` with a copied description, `momnet` holding, a random name `not-found`,
  search finding `exceljs`, dated versions, `xlsx@0.18.5`'s two GHSA advisories, a verified tarball.

## Related

- [[package-inspector]] (`@owlmeans/package-inspector`) — the verdict engine, its rules and host; "Writing a registry adapter"
- [[web-research]] (`@owlmeans/web-research`) — `research:packages` and `research:skill` read npm facts through the inspector; `repositoryLocator.docsPages` is its `repositoryDocs` port
- [[package-advisories-osv]], [[package-insights-depsdev]] — the other two sources of the install policy
