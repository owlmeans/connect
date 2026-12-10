# @owlmeans/server-voice-openai

The OpenAI transcription provider for `@owlmeans/server-voice`. It posts each recording to OpenAI's
audio transcriptions API with the global `fetch` — no SDK — and hands the voice host the text, the
model, the reported language and the usage, normalized from either the duration or the token shape.

## Installation

```bash
bun add @owlmeans/server-voice-openai@^0.2.8-rc.0 @owlmeans/server-voice@^0.2.8-rc.0
```

## Concepts

- **Settings on every call.** The provider reads `cfg.openaiVoice` (or the `settings` function you
  pass) on each call, so a key mounted after start is the one used. Without a key `ready()` is false
  and the voice host reports dictation off.
- **Two model families.** `gpt-transcribe*` models receive `keywords[]` (one field per keyword) and
  `languages[]`; every other model (`gpt-4o-transcribe`, `gpt-4o-mini-transcribe`, `whisper-1`)
  receives a `prompt` (the call's prompt, then the keywords joined) and a `language`. The language
  goes as its primary subtag (`pl-PL` → `pl`).
- **One retry.** A network failure, 429, 500, 502 or 503 is retried once after a short pause; any
  other status is answered at once.
- **A deadline.** A call past `timeoutMs` (default 60 s) is aborted; the caller's signal aborts it too.
- **Safe failures.** Every failure is a `VoiceProviderError` (502) holding the provider id, the
  status and OpenAI's error code — never the key and never OpenAI's message, which may quote it.

## Usage

### Configure

```typescript
const config = {
  // …
  openaiVoice: {
    apiKey: process.env.OPENAI_API_KEY ?? '',
    keywords: ['Acme', 'Roadmap'],    // default ['OwlMeans', 'Viable']
    // baseUrl, organization, timeoutMs, model
  },
}
```

### Register

```typescript
import { appendOpenAiVoiceProvider } from '@owlmeans/server-voice-openai'

appendOpenAiVoiceProvider(context)    // creates the voice host when absent; the provider becomes the active one
```

The handlers of `@owlmeans/server-voice` choose the model per request through their `options` hook
(`{ model: 'gpt-transcribe', keywords, language }`); the settings' `model` is the fallback.

### Check the key without spending

```typescript
const provider = appendOpenAiVoiceProvider(context)
await provider.verify?.()             // GET <baseUrl>/models/<model>; throws VoiceProviderError when refused
```

## API

| Export | Kind | Description |
|---|---|---|
| `makeOpenAiVoiceProvider(ctx, options?)` | function | A `VoiceProvider` with `transcribe`, `ready`, `verify` |
| `appendOpenAiVoiceProvider(ctx, options?)` | function | Builds it, registers it in the voice host, answers it |
| `OpenAiVoiceProviderOptions` | type | `id?`, `settings?: () => OpenAiVoiceSettings \| undefined`, `fetch?` |
| `OpenAiVoiceAppendOptions` | type | The above plus `alias?` (the voice host's) |
| `OpenAiVoiceSettings` | type | `apiKey`, `baseUrl?`, `organization?`, `timeoutMs?`, `keywords?`, `model?` |
| `OPENAI_VOICE_PROVIDER` | const | `'openai'` |
| `OPENAI_VOICE_DEFAULT_MODEL` | const | `'gpt-transcribe'` |
| `OPENAI_VOICE_BASE_URL` | const | `'https://api.openai.com/v1'` |
| `OPENAI_VOICE_KEYWORDS`, `OPENAI_VOICE_TIMEOUT_MS`, `OPENAI_VOICE_RETRY_DELAY_MS`, `OPENAI_VOICE_RETRY_STATUSES`, `OPENAI_VOICE_KEYWORD_MODEL_PREFIX` | consts | Defaults |

### Usage on the wire

| OpenAI `usage` | `VoiceUsage` |
|---|---|
| `{ type: 'duration', seconds }` | `{ seconds }` |
| `{ type: 'tokens', input_tokens, output_tokens, input_token_details: { audio_tokens } }` | `{ inputTokens, outputTokens, audioTokens }` |
| absent | `{}` — the voice host bills the measured seconds |

## Common pitfalls

- **Keywords are cleaned.** `<`, `>` and line breaks become spaces; duplicates and empty entries are
  dropped.
- **The text is not trimmed here.** The voice host trims it before answering the client.
- **Logs.** A debug line holds the provider, the model and the usage type — never audio or text.

## Related packages

- `@owlmeans/server-voice` — the voice host and the handlers this provider serves.
- `@owlmeans/common-voice` — `VoiceProviderError` and the shapes.

## License

MIT

<!-- owlmeans:agent-guidance:start -->
## Agent guidance

This package ships embedded agent skills under `agent-meta/`. After installing your
`@owlmeans/*` packages, run the OwlMeans agent-skills installer to place them into
your project's skill store (`.agents/skills/`):

```sh
npx @owlmeans/agent-skills@^0.2.8-rc.0
```

The embedded files are version-matched to this package release. Do not edit them
directly — they are regenerated on each publish. To contribute guidance edits,
open a PR against the source monorepo.
<!-- owlmeans:agent-guidance:end -->
