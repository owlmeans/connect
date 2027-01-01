# OwlMeans Connect

The provider tier of OwlMeans: public provider plugins for the
[OwlMeans Common](https://github.com/owlmeans/common) framework. Every provider package here integrates
exactly one external provider and plugs into a provider-agnostic contract package of common. That
provider is a chat platform, reCAPTCHA, Stripe, Mailgun, the Google tag, Google Drive, the npm
registry, OSV.dev or deps.dev. The packages are published to npm as `@owlmeans/*`. Like common's
packages, they are MIT-licensed, ESM and strict TypeScript.

## The split rule

- Common names no provider. It holds the provider-agnostic contracts, hosts, UI and test helpers,
  with no provider name in code, wire values, i18n or dependencies.
- Each Connect package names one provider and holds that provider's API calls, SDK, config records,
  declaration helpers and config type augmentation.
- Connect depends on common only; common never depends on connect.
- Registration is explicit. The contract package declares the provider interface and a host in the
  context. A package here implements that interface and registers through `appendXxx(ctx)` or the
  host's options; importing a package registers nothing.
- Protocols and infrastructure stay in common. The SMTP transport (`mailer-smtp`) and the database,
  queue, storage and LLM drivers are not providers.
- One exception names no provider: `viable-test-kit`, the public test kit every application generated
  on the OwlMeans Viable rails installs. It lives here because common's general test packages stay
  free of Viable; it depends on common only.

## Packages

Each package has its own README and a canonical skill under [`.agents/skills`](.agents/skills).

| Package | Provider | Plugs into (common) | Purpose |
|---|---|---|---|
| [`bot-telegram`](packages/bot-telegram) | Telegram Bot API | `server-bot` (`platforms`, `appendTelegramBotPlatform`) | The Telegram chat-bot platform: descriptor, Bot API calls, webhook and long polling, mock |
| [`bot-whatsapp`](packages/bot-whatsapp) | WhatsApp Cloud API | `server-bot` (`platforms`, `appendWhatsAppBotPlatform`) | The WhatsApp chat-bot platform: descriptor, signed webhook, messaging calls, mock |
| [`bot-discord`](packages/bot-discord) | Discord REST API and gateway | `server-bot` (`platforms`, `appendDiscordBotPlatform`) | The Discord chat-bot platform: descriptor, gateway receiver, REST actions, invite link, mock |
| [`bot-slack`](packages/bot-slack) | Slack Events API and Web API | `server-bot` (`platforms`, `appendSlackBotPlatform`) | The Slack chat-bot platform: descriptor, signed Events API hook, Web API actions, mock |
| [`captcha-recaptcha`](packages/captcha-recaptcha) | Google reCAPTCHA | `captcha` host (`appendRecaptcha`) | The server captcha provider: siteverify mapped onto the neutral verdict, its config records |
| [`web-captcha-recaptcha`](packages/web-captcha-recaptcha) | Google reCAPTCHA | `web-captcha` client registry (`appendRecaptchaClient`) | The browser captcha client: the v3 loader, Google's notice in eight languages, the v2 checkbox widget (`./react`) |
| [`server-payment-stripe`](packages/server-payment-stripe) | Stripe | `server-payment` payment providers (`appendStripeProvider`) | Checkout, subscriptions, refunds and credit notes, webhooks, catalogue sync, customer portal, Stripe Tax and FX quotes |
| [`mailer-mailgun`](packages/mailer-mailgun) | Mailgun HTTP API | `mailer` host (`appendMailgunMailer`) | A mail transport over Mailgun's HTTP API, attachments included |
| [`web-gtm`](packages/web-gtm) | Google tag (Tag Manager, GA4, Google Ads) | `consent` signal host (`appendGoogleConsentMode`); `log` sink over `web-log` (`gtmAnalyticsPlugin`) | Consent Mode, the head snippet with its defaults before the loader, the tag-manager analytics sink, CSP hosts and cookie-policy disclosure |
| [`llm-reader-google-drive`](packages/llm-reader-google-drive) | Google Drive | `llm-reader` sources (`createGoogleDriveSource` in `LlmReaderOptions.sources`) | Public folder, file and Docs links collected as files: keyless folder listing or Drive API v3, editor files exported |
| [`package-registry-npm`](packages/package-registry-npm) | npm registry | `package-inspector` registry port (`createNpmRegistry`, `appendNpmRegistry`) | Packuments and readmes, bulk weekly downloads of a name's neighbours, the repository's own manifest name, search, dated versions, bulk advisories, verified tarballs |
| [`package-advisories-osv`](packages/package-advisories-osv) | OSV.dev | `package-inspector` advisories port (`createOsvAdvisories`) | GHSA advisories and OpenSSF malicious-package reports per package and release |
| [`package-insights-depsdev`](packages/package-insights-depsdev) | deps.dev | `package-inspector` insights port (`createDepsDevInsights`) | Release publish dates, source repository, stars and OpenSSF Scorecard |
| [`server-auth-token-postgres`](packages/server-auth-token-postgres) | PostgreSQL | `server-api` guards and gates, `postgres-resource` (`appendApiClients`) | API clients an application issues itself: generated ids and secrets per organization, short-lived tokens, rotation and revocation |
| [`server-voice-openai`](packages/server-voice-openai) | OpenAI | `server-voice` host (`appendOpenAiVoiceProvider`, `appendOpenAiVoiceLiveProvider`) | Speech transcription: recorded audio through the transcriptions API, live dictation through a Realtime session |

**Test support** — a dev dependency of a generated application, never a provider plugin:

| Package | Purpose |
|---|---|
| [`viable-test-kit`](packages/viable-test-kit) | The test kit of an application on the OwlMeans Viable rails: level preloads, the scripted fake model, api, probe, data, jobs, personas, browser and bot kits, criteria-tagged test names |

## Installation

Install a provider package together with the common contract package it plugs into:

```sh
bun add @owlmeans/mailer-mailgun@^0.2.8 @owlmeans/mailer@^0.2.8
# or
npm install @owlmeans/mailer-mailgun@^0.2.8 @owlmeans/mailer@^0.2.8
```

Connect and common ship on one synchronized stable line, `0.2.3`, under npm's `latest` dist-tag;
prereleases publish under `next`. Pin a caret range, never a tag.

## Registration

A provider is wired with one explicit call in the context factory. For example, the Mailgun
transport from [`mailer-mailgun`](packages/mailer-mailgun):

```typescript
import type { MailgunSettings } from '@owlmeans/mailer-mailgun'

export const mailgun: MailgunSettings = {
  apiKey: process.env.MAILGUN_API_KEY!,
  domain: process.env.MAILGUN_DOMAIN!,            // e.g. 'mg.example.com'
  from: process.env.MAILGUN_FROM!,                // e.g. 'OwlMeans <no-reply@mg.example.com>'
  baseUrl: 'https://api.eu.mailgun.net/v3',       // optional; EU region
}
// cfg.mailgun = mailgun
```

```typescript
import { appendMailgunMailer } from '@owlmeans/mailer-mailgun'

// in makeContext
appendMailgunMailer(context)
```

Code that sends mail keeps resolving the provider-agnostic host and never names the transport:

```typescript
import { MAILER_SERVICE } from '@owlmeans/mailer'
import type { MailerService } from '@owlmeans/mailer'

await context.service<MailerService>(MAILER_SERVICE).send({
  to: 'person@example.com',
  subject: 'Invoice',
  html: '<p>Your invoice is attached.</p>',
})
```

The other packages follow the same shape: a bot platform goes into `makeBotService({ platforms })`
or `appendTelegramBotPlatform(context)`, Stripe into `appendStripeProvider(context)`, reCAPTCHA into
`appendRecaptcha(context)` and `appendRecaptchaClient()`. Where a host takes a source as an option,
pass the source to that host: Google Drive in `LlmReaderOptions.sources`, and OSV.dev and
deps.dev as the `advisories` and `insights` of
`appendNpmRegistry(context, { policy: 'install', advisories, insights })`.

## Agent guidance

Every package ships version-matched agent skills in `agent-meta/`. After installing your
`@owlmeans/*` packages, place their skills in your project's skill store (`.agents/skills/`):

```sh
npx @owlmeans/agent-skills@^0.2.8
```

The embedded copies are regenerated from the canonical skills in [`.agents/skills`](.agents/skills)
on each release; edit only the canonical files.

## Development

Bun only, with [OwlMeans Common](https://github.com/owlmeans/common) cloned beside this repository
(`setup.sh` links it as `libraries/common`):

```bash
./setup.sh         # libraries/common -> ../../common
bun install
bun run build
bun run test
```

The root workspaces list every upstream common package explicitly. `packages/_tpl` is a private
starter, excluded from the root commands and from releases.

## Issues and license

Report issues at https://github.com/owlmeans/connect/issues. Every package is MIT-licensed (see
[LICENSE](LICENSE)).
