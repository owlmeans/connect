# @owlmeans/server-voice-openai

The OpenAI transcription providers for `@owlmeans/server-voice`. The recording provider posts each
recording to OpenAI's audio transcriptions API with the global `fetch` — no SDK — and hands the voice
host the text, the model, the reported language and the usage, normalized from either the duration
or the token shape. The live provider runs one Realtime transcription session per live dictation
over a WebSocket: audio in, deltas out while the person speaks, the transcript at the end.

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
- **Live sessions.** `wss://api.openai.com/v1/realtime?intent=transcription` with the key in the
  `Authorization` header; a `session.update` naming `gpt-live-transcribe` (or the asked model), the
  keywords and the language, PCM at 24 kHz, no turn detection; audio appended as it arrives; the
  end commits the buffer (never an empty one) and waits for the completed transcript (15 s).

## Usage

### Configure

```typescript
const config = {
  // …
  openaiVoice: {
    apiKey: process.env.OPENAI_API_KEY ?? '',
    keywords: ['Acme', 'Roadmap'],    // default ['OwlMeans', 'Viable']
    // baseUrl, organization, timeoutMs, model, liveModel, realtimeUrl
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

### Live dictation

```typescript
import { appendOpenAiVoiceLiveProvider } from '@owlmeans/server-voice-openai'

appendOpenAiVoiceLiveProvider(context)    // the same cfg.openaiVoice; the active live provider
```

`@owlmeans/server-voice`'s live socket handler opens a session per dictation and meters it. The
default socket is Bun's `WebSocket` (it takes request headers); on Node pass
`{ webSocket: (url, init) => new WebSocket(url, init) }` with the `ws` package's constructor.
Priced by OpenAI at $0.017 per audio minute (`gpt-live-transcribe`).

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
| `makeOpenAiVoiceLiveProvider(ctx, options?)` | function | A `VoiceLiveProvider` with `open`, `ready` |
| `appendOpenAiVoiceLiveProvider(ctx, options?)` | function | Builds it, registers it as the host's live provider, answers it |
| `OpenAiVoiceLiveProviderOptions`, `OpenAiVoiceLiveAppendOptions` | types | `id?`, `settings?`, `webSocket?`; plus `alias?` |
| `OpenAiRealtimeSocketFactory`, `OpenAiRealtimeSocket` | types | How the live provider opens its socket |
| `OpenAiVoiceSettings` | type | `apiKey`, `baseUrl?`, `organization?`, `timeoutMs?`, `keywords?`, `model?`, `liveModel?`, `realtimeUrl?` |
| `OPENAI_VOICE_PROVIDER` | const | `'openai'` |
| `OPENAI_VOICE_DEFAULT_MODEL` | const | `'gpt-transcribe'` |
| `OPENAI_VOICE_BASE_URL` | const | `'https://api.openai.com/v1'` |
| `OPENAI_VOICE_KEYWORDS`, `OPENAI_VOICE_TIMEOUT_MS`, `OPENAI_VOICE_RETRY_DELAY_MS`, `OPENAI_VOICE_RETRY_STATUSES`, `OPENAI_VOICE_KEYWORD_MODEL_PREFIX` | consts | Defaults |
| `OPENAI_VOICE_LIVE_DEFAULT_MODEL`, `OPENAI_VOICE_REALTIME_URL`, `OPENAI_VOICE_LIVE_HANDSHAKE_MS`, `OPENAI_VOICE_LIVE_COMPLETED_MS`, `OPENAI_VOICE_LIVE_NOISE_REDUCTION` | consts | `'gpt-live-transcribe'`, the Realtime URL, 15 s, 15 s, `'near_field'` |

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
- **Logs.** A debug line holds the provider, the model and the usage type — never audio or text
  (live: never deltas or transcripts either).
- **A live session without audio** closes without a commit and answers empty text: OpenAI refuses a
  commit on an empty buffer.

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
