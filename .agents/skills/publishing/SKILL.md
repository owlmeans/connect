---
name: publishing
description: "Publish public connect packages using the library-manager release harness. Use when adding packages or preparing a release."
---

# Publishing — connect

Packages use MIT, public npm access, source-inclusive TypeScript builds and semver dependencies. `_tpl` is private and excluded from releases. From the sibling library-manager, use `bun run scripts/publish.ts --project connect --dry-run` for a preview, and `bun run scripts/sync-agent-meta.ts --project connect --canonical-repo https://github.com/owlmeans/connect` to generate package guidance. Classify canonical skills in the manager routing table. Follow `owlmeans-publishing` for release sequencing.

A package that narrows what it publishes with `files` lists `agent-meta` there: a generated project reads a package's
skill from its installed copy, so a skill left out of the tarball reaches no project (viable-test-kit's
`tests/package.spec.ts` pins it, the library's `guide-delivery` test checks every guide a package owns).

npm takes stable releases only, each on the operator's explicit instruction: the harness stages them (`publish.ts --project connect --all --stable`) and the operator approves with 2FA (`approve-staged.ts` or npmjs.com's batch). Development prereleases never go to npm — every dev deploy that links connect under `libraries/` publishes them into that environment's own registry (`dev-registry` in the manager). That deploy is a release: before it, the manager's environment release (`owlmeans-publishing` → "Environment release") steps the prerelease of the changed connect packages and their dependents and sweeps their consumers (`bump-deps.ts --consumers-of connect`), judged against that registry instead of npm.
