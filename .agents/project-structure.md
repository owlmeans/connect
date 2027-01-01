# Connect project structure

`connect` is the provider tier of OwlMeans: every public provider package here integrates ONE external
provider and plugs into a provider-agnostic contract package of `common`. The one exception is the
Viable target test kit below.

| Package | Plugs into (common) | Provider |
|---|---|---|
| `bot-telegram`, `bot-whatsapp`, `bot-discord`, `bot-slack` | `server-bot` (`BotServiceOptions.platforms`), descriptors served to `web-bot` | chat platforms |
| `captcha-recaptcha` | `captcha` host (`appendRecaptcha`) | Google reCAPTCHA siteverify |
| `web-captcha-recaptcha` | `web-captcha` client host; `./react` widget for the panels | Google reCAPTCHA v3 / v2 |
| `server-payment-stripe` | `server-payment` paygate registry (`appendStripeProvider`) | Stripe |
| `mailer-mailgun` | `mailer` transport host (`appendMailgunMailer`) | Mailgun HTTP API |
| `server-voice-openai` | `server-voice` host (`appendOpenAiVoiceProvider` / `appendOpenAiVoiceLiveProvider`, the `VoiceProvider` and `VoiceLiveProvider` seams) | OpenAI audio transcriptions API, Realtime transcription sessions |
| `server-auth-token-postgres` | `server-api` guards and gates, `postgres-resource` (`appendApiClients`) | PostgreSQL: the client ids, secrets and API tokens an application issues itself |
| `web-gtm` | `consent` signal-provider host (Consent Mode); `astro` head tag slot; `web-log` analytics gate (the tag-manager sink) | Google Tag Manager / Google tag / Consent Mode |
| `package-registry-npm` | `package-inspector` `PackageRegistry` port and host (`appendNpmRegistry`) | npm registry (packuments, search, bulk advisories, tarballs), npm download counts API, GitHub / GitLab raw manifests and docs pages |
| `package-advisories-osv` | `package-inspector` `PackageAdvisories` port (`createPackageInspector({ advisories })`) | OSV.dev querybatch + vulns (GHSA, OpenSSF `MAL-*`) |
| `package-insights-depsdev` | `package-inspector` `PackageInsights` port (`createPackageInspector({ insights })`) | deps.dev v3 versions and projects (Scorecard, stars) |
| `llm-reader-google-drive` | `llm-reader` `ReaderSource` seam (passed in `LlmReaderOptions.sources`; the reader has no source host) | Google Drive embedded folder view, usercontent downloads, Docs exports, Drive API v3 |

| Test support | Stands on (common) | Installed by |
|---|---|---|
| `viable-test-kit` | `viable-common` (the test contract: env table, report bounds, the IAM-mock constants, `TestIdentity`), `test-ui` (launcher, capture, Playwright types), client/server context, `bot`, `queue`, `redis-queue` | every application generated on the Viable rails (a root dev dependency); README lists it under **Test support**, so the agent's catalogue never offers it as a provider plugin |

Rules:

- `connect` depends on `common` only; `common` never depends on `connect` (no dependency, test import
  or path read). Provider names, wire values, texts and third-party SDKs live here, never in `common`.
- A package registers explicitly through the contract's host (`appendXxx(ctx, opts?)` or the host's
  options) — never by a side-effect import. Its config records, declaration helpers and config type
  augmentation live here.
- A Viable test package lives here only when a generated application installs it (operator rule);
  the platform-only ones (`test-iam`, `viable-browser-session`) are `internal`'s and private, and
  nothing here imports them — specs included (the kit against the real IAM mock is proven by the
  viable platform's publisher specs).
- `packages/` holds the public packages plus the private `_tpl` starter. `libraries/common` links
  common; root `workspaces` list every upstream common package of the closure explicitly (no globs).
- Versions follow `common`'s line (`/versions`); consumers are `viable`, `viable-agent`'s generated
  targets (bot platforms, `web-gtm`, `viable-test-kit`) and `static` (`web-gtm`).
- Canonical skills live in `.agents/skills/<package>/`; `sync-agent-meta` embeds them into each
  package's `agent-meta/` at release time.
