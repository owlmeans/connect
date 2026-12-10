---
name: server-voice-openai
description: "How to use @owlmeans/server-voice-openai — the OpenAI transcription providers for the @owlmeans/server-voice host (makeOpenAiVoiceProvider / appendOpenAiVoiceProvider, makeOpenAiVoiceLiveProvider / appendOpenAiVoiceLiveProvider, cfg.openaiVoice): multipart POST /audio/transcriptions over fetch, keywords[] / languages[] for gpt-transcribe vs prompt / language for gpt-4o-* and whisper-1, duration and token usage normalized, one retry on network / 429 / 500 / 502 / 503, a timeout; live: a Realtime transcription session (wss …/v1/realtime?intent=transcription, session.update with gpt-live-transcribe, no turn detection, PCM 24 kHz, deltas, commit → completed); VoiceProviderError without the key. Use when configuring voice or live transcription through OpenAI, registering the providers in a context, or debugging a transcription failure. Applies to files matching **/context.ts, **/config.ts."
metadata:
  applyTo: "**/context.ts, **/config.ts"
---
<!-- AUTO-GENERATED — do not edit. Regenerate via sync-agent-meta. -->

# Using `@owlmeans/server-voice-openai`

**Install:** `"@owlmeans/server-voice-openai": "^0.2.8-rc.0"` in `dependencies`

A `VoiceProvider` for `@owlmeans/server-voice`'s host that posts each recording to OpenAI's audio
transcriptions API with `fetch`, and a `VoiceLiveProvider` that runs one Realtime transcription
session per live session over a WebSocket — no SDK. The common voice packages stay provider-agnostic; every
OpenAI wire value lives here.

## Public API surface

| Symbol | Kind | Purpose |
|--------|------|---------|
| `makeOpenAiVoiceProvider(ctx, opts?)` | function | `VoiceProvider` `{ id, transcribe, ready, verify }` |
| `appendOpenAiVoiceProvider(ctx, opts?)` | function | build + `appendVoiceService(ctx, opts.alias).register(provider)`; answers it |
| `OpenAiVoiceProviderOptions` | type | `id?` (`openai`), `settings?: () => OpenAiVoiceSettings \| undefined`, `fetch?` |
| `OpenAiVoiceAppendOptions` | type | + `alias?` |
| `makeOpenAiVoiceLiveProvider(ctx, opts?)` | function | `VoiceLiveProvider` `{ id, open, ready }` |
| `appendOpenAiVoiceLiveProvider(ctx, opts?)` | function | build + `appendVoiceService(ctx, opts.alias).registerLive(provider)`; answers it |
| `OpenAiVoiceLiveProviderOptions` · `OpenAiVoiceLiveAppendOptions` | type | `id?`, `settings?`, `webSocket?: OpenAiRealtimeSocketFactory` · + `alias?` |
| `OpenAiRealtimeSocketFactory` · `OpenAiRealtimeSocket` | type | `(url, { headers }) => socket` · `readyState`, `send`, `close`, `addEventListener` |
| `OpenAiVoiceSettings` | type | `apiKey`, `baseUrl?`, `organization?`, `timeoutMs?` (60 000), `keywords?`, `model?`, `liveModel?`, `realtimeUrl?` |
| `OPENAI_VOICE_PROVIDER`, `OPENAI_VOICE_DEFAULT_MODEL`, `OPENAI_VOICE_BASE_URL` | consts | `openai`, `gpt-transcribe`, `https://api.openai.com/v1` |
| `OPENAI_VOICE_KEYWORDS`, `OPENAI_VOICE_TIMEOUT_MS`, `OPENAI_VOICE_RETRY_DELAY_MS`, `OPENAI_VOICE_RETRY_STATUSES`, `OPENAI_VOICE_KEYWORD_MODEL_PREFIX` | consts | `['OwlMeans','Viable']`, 60 000, 400, `[429,500,502,503]`, `gpt-transcribe` |
| `OPENAI_VOICE_LIVE_DEFAULT_MODEL`, `OPENAI_VOICE_REALTIME_URL` | consts | `gpt-live-transcribe`, `wss://api.openai.com/v1/realtime?intent=transcription` |
| `OPENAI_VOICE_LIVE_HANDSHAKE_MS`, `OPENAI_VOICE_LIVE_COMPLETED_MS`, `OPENAI_VOICE_LIVE_NOISE_REDUCTION` | consts | 15 000, 15 000, `near_field` |

## Config shape

`cfg.openaiVoice` (a `ServerConfig` augmentation), read on every call — a key mounted after start
is used; an empty key makes `ready()` false and the host reports dictation off.

## Registration

```typescript
import { appendOpenAiVoiceProvider } from '@owlmeans/server-voice-openai'

appendOpenAiVoiceProvider(context)                                   // cfg.openaiVoice
appendOpenAiVoiceProvider(context, { settings: () => secrets.openaiVoice() })   // a mounted secret
appendOpenAiVoiceLiveProvider(context, { settings: () => secrets.openaiVoice() }) // live, same key
```

The live provider's default socket is Bun's `new WebSocket(url, { headers })`; on a runtime whose
WebSocket takes no headers (Node), pass `webSocket` (the `ws` package's constructor).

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

## Live session on the wire (verified by a live probe, 2026-12-10, `gpt-live-transcribe`)

- Connect `realtimeUrl` (`wss://api.openai.com/v1/realtime?intent=transcription` — no `model`
  parameter) with `Authorization: Bearer <key>` (+ `OpenAI-Organization`); no `OpenAI-Beta` header.
- Wait `session.created` → send exactly
  `{"type":"session.update","session":{"type":"transcription","audio":{"input":{"format":{"type":"audio/pcm","rate":24000},"transcription":{"model":…,"keywords":[…],"languages":["en"]},"turn_detection":null,"noise_reduction":{"type":"near_field"}}}}}`
  → wait `session.updated` (it echoes the configuration). `keywords` omitted when empty; `languages`
  = the primary subtag, omitted without a language; never `language`. Model = call → `liveModel` →
  `gpt-live-transcribe`.
- Audio: mono PCM16 LE at 24 000 Hz only, base64, an even byte count, as
  `{"type":"input_audio_buffer.append","audio":"<b64>"}` (100 ms = 4 800 bytes per frame).
- `conversation.item.input_audio_transcription.delta {item_id, delta}` arrives while audio flows
  (first word about 2 s after the audio starts) → each delta goes to `onDelta`.
- `finish`: no audio → close 1000 and empty text, no commit (a commit on an empty buffer is an
  error); else `{"type":"input_audio_buffer.commit"}` → `input_audio_buffer.committed {item_id}` →
  `…transcription.completed {item_id, transcript, usage:{type:"duration",seconds}}` (about 0.6 s
  later; matched by item id) → close 1000. Usage normalized like file mode.
- `turn_detection` must be `null` (no server VAD: the client decides when speech ends).
- Failures: `…transcription.failed {error}` and top-level `{"type":"error","error":{message,type,code?}}`
  → `VoiceProviderError` `openai:<code or type>`; also `openai:handshake` (closed before
  `session.updated`), `openai:closed`, `openai:timeout` (15 s for the handshake and for `completed`),
  `openai:aborted` (the handler's signal), `openai:not-configured`. A failure while audio flows is
  reported once through `onFailure`, and `finish` rejects with it. Never the key, never the message.
- Price: `gpt-live-transcribe` $0.017 per audio minute (Realtime transcription only). OpenAI
  documents no session length or idle timeout: server-voice's own caps (`maxSeconds`, `idleMs`) apply.
- Logs: debug on open (model, keyword count, language) and answer (bytes, usage type); warn on a
  failure with its code and phase; debug on an abort. Never audio, deltas, transcripts or headers.

## Maintaining this package

- **Tests** — `tests/transcribe.spec.ts` against a local `Bun.serve` fake (the declared part type is
  read from the raw body: Bun's form parser guesses it from the file name): fields per model family,
  keyword cleaning, both usage shapes, retry on 503, no retry on 401, key never in a failure,
  malformed answer, timeout, network retry, readiness, `verify`, registration. `tests/live.spec.ts`
  against a local `Bun.serve` WebSocket fake of the Realtime endpoint (through the default Bun socket):
  the exact `session.update`, headers and URL, append bytes, deltas, commit → completed, close 1000,
  model precedence, no commit without audio, refused handshake without key or message, failure while
  streaming, failed transcription, dropped connection, abort, keyless, live registration.
- **Invariants** — no SDK; no OpenAI value in the common voice packages; failures never carry the key;
  keyword cleaning, language subtags, usage and error codes are shared by both providers
  (`src/utils/wire`).

## External docs

- OpenAI audio transcriptions API — https://platform.openai.com/docs/api-reference/audio/createTranscription
  (multipart `file`, `model`, `response_format`, `prompt`, `language`; usage reported per model).
- OpenAI Realtime transcription — https://developers.openai.com/api/docs/guides/realtime-transcription
  (a transcription-only Realtime session: `session.update` with `type: transcription`, PCM input,
  manual commit without turn detection, delta and completed events; the probe facts above are what
  the provider relies on).

## Related

- [[server-voice]] — the host, the provider seams, the handlers and the live socket
- [[common-voice]] — `VoiceProviderError`, `VoiceUsage`
- [[mailer-mailgun]] — the same fetch-only provider pattern
