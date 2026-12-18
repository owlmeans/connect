---
name: versions
description: "Versioning and dependency ranges for connect packages. Use when editing versions or dependency pins."
---

# Versions — connect

Each package has its own version. Use caret semver for every `@owlmeans/*` dependency, including `@owlmeans/dep-config`; read the upstream version before pinning. The manager release harness bumps changed packages and their dependents.

A README, skill or doc names each `@owlmeans/*` package's latest stable on npm (`^0.2.8`), never the worktree's rc and never an older release; only manifests follow the rc line. Rules: common `versions`.
