---
name: server-voice-openai
description: "How to use @owlmeans/server-voice-openai — the OpenAI transcription provider for the @owlmeans/server-voice host (makeOpenAiVoiceProvider, appendOpenAiVoiceProvider, cfg.openaiVoice): multipart POST /audio/transcriptions over fetch, keywords[] / languages[] for gpt-transcribe vs prompt / language for gpt-4o-* and whisper-1, duration and token usage normalized, one retry on network / 429 / 500 / 502 / 503, a timeout, VoiceProviderError without the key. Use when configuring voice transcription through OpenAI, registering the provider in a context, or debugging a transcription failure. Applies to files matching **/context.ts, **/config.ts."
metadata:
  applyTo: "**/context.ts, **/config.ts"
---
<!-- AUTO-GENERATED — do not edit. Regenerate via sync-agent-meta. -->

# Using `@owlmeans/server-voice-openai`

**Install:** `"@owlmeans/server-voice-openai": "^0.2.8-rc.0"` in `dependencies`

A `VoiceProvider` for `@owlmeans/server-voice`'s host that posts each recording to OpenAI's audio
transcriptions API with `fetch` — no SDK. The common voice packages stay provider-agnostic; every
OpenAI wire value lives here.

## Public API surface

| Symbol | Kind | Purpose |
|--------|------|---------|
| `makeOpenAiVoiceProvider(ctx, opts?)` | function | `VoiceProvider` `{ id, transcribe, ready, verify }` |
| `appendOpenAiVoiceProvider(ctx, opts?)` | function | build + `appendVoiceService(ctx, opts.alias).register(provider)`; answers it |
| `OpenAiVoiceProviderOptions` | type | `id?` (`openai`), `settings?: () => OpenAiVoiceSettings \| undefined`, `fetch?` |
| `OpenAiVoiceAppendOptions` | type | + `alias?` |
| `OpenAiVoiceSettings` | type | `apiKey`, `baseUrl?`, `organization?`, `timeoutMs?` (60 000), `keywords?`, `model?` |
| `OPENAI_VOICE_PROVIDER`, `OPENAI_VOICE_DEFAULT_MODEL`, `OPENAI_VOICE_BASE_URL` | consts | `openai`, `gpt-transcribe`, `https://api.openai.com/v1` |
| `OPENAI_VOICE_KEYWORDS`, `OPENAI_VOICE_TIMEOUT_MS`, `OPENAI_VOICE_RETRY_DELAY_MS`, `OPENAI_VOICE_RETRY_STATUSES`, `OPENAI_VOICE_KEYWORD_MODEL_PREFIX` | consts | `['OwlMeans','Viable']`, 60 000, 400, `[429,500,502,503]`, `gpt-transcribe` |

## Config shape

`cfg.openaiVoice` (a `ServerConfig` augmentation), read on every call — a key mounted after start
is used; an empty key makes `ready()` false and the host reports dictation off.

## Registration

```typescript
import { appendOpenAiVoiceProvider } from '@owlmeans/server-voice-openai'

appendOpenAiVoiceProvider(context)                                   // cfg.openaiVoice
appendOpenAiVoiceProvider(context, { settings: () => secrets.openaiVoice() })   // a mounted secret
```

## Request on the wire

| Field | gpt-transcribe* | other models |
|---|---|---|
| `file` | Blob of `audio.type`, filename `audio.filename` (`voice.webm`) | same |
| `model`, `response_format=json` | yes | yes |
| keywords | `keywords[]` once per keyword (`<>\r\n` → space, deduped) | `prompt` = call prompt + keywords joined `, ` |
| language | `languages[]` = primary subtag | `language` = primary subtag |

Headers: `Authorization: Bearer <key>`, `OpenAI-Organization` when set. Model = call → settings →
`gpt-transcribe`; keywords = call → settings → defaults.

## Rules

- **Usage**: `{type:'duration', seconds}` → `{ seconds }`; `{type:'tokens', input_tokens,
  output_tokens, input_token_details.audio_tokens}` → `{ inputTokens, outputTokens, audioTokens }`;
  absent → `{}`. Language from `languages[0].code`, else `language`.
- **Retry once** on a fetch throw (not an abort or timeout) or 429 / 500 / 502 / 503, after 400 ms.
- **Timeout** = `AbortSignal.timeout(timeoutMs)` combined with the caller's signal.
- **Failures** are `VoiceProviderError` messages `openai:<status>[:<code>]`, `openai:timeout`,
  `openai:aborted`, `openai:network`, `openai:malformed`, `openai:not-configured` — the key and
  OpenAI's message (which may quote the key) never enter them.
- **Logs**: debug `provider`, `model`, usage type; warn on a retry with status or error name. Never
  audio, text or headers.
- `verify()` = `GET <baseUrl>/models/<model>` — spends nothing.

## Maintaining this package

- **Tests** — `tests/transcribe.spec.ts` against a local `Bun.serve` fake (the declared part type is
  read from the raw body: Bun's form parser guesses it from the file name): fields per model family,
  keyword cleaning, both usage shapes, retry on 503, no retry on 401, key never in a failure,
  malformed answer, timeout, network retry, readiness, `verify`, registration.
- **Invariants** — no SDK; no OpenAI value in the common voice packages; failures never carry the key.

## External references

- OpenAI audio transcriptions API — https://platform.openai.com/docs/api-reference/audio/createTranscription
  (multipart `file`, `model`, `response_format`, `prompt`, `language`; usage reported per model).

## Related

- [[server-voice]] — the host, the provider seam and the handlers
- [[common-voice]] — `VoiceProviderError`, `VoiceUsage`
- [[mailer-mailgun]] — the same fetch-only provider pattern
