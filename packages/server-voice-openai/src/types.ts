import type { ServerConfig } from '@owlmeans/server-context'

/** The `cfg.openaiVoice` block the provider reads on every call. */
export interface OpenAiVoiceSettings {
  /** The API key; empty = the provider is not ready and dictation is reported off. */
  apiKey: string
  /** The API root; default `OPENAI_VOICE_BASE_URL`. */
  baseUrl?: string
  /** Sent as `OpenAI-Organization` when set. */
  organization?: string
  /** One call's deadline in milliseconds; default 60 000. */
  timeoutMs?: number
  /** Words recognition favours; default `OPENAI_VOICE_KEYWORDS`. */
  keywords?: string[]
  /** The model when a call names none; default `OPENAI_VOICE_DEFAULT_MODEL`. */
  model?: string
  /** The live model when a session names none; default `OPENAI_VOICE_LIVE_DEFAULT_MODEL`. */
  liveModel?: string
  /** The Realtime endpoint of live sessions; default `OPENAI_VOICE_REALTIME_URL`. */
  realtimeUrl?: string
}

declare module '@owlmeans/server-context' {
  interface ServerConfig {
    /** The OpenAI account `@owlmeans/server-voice-openai` transcribes through. */
    openaiVoice?: OpenAiVoiceSettings
  }
}

export interface OpenAiVoiceConfig extends ServerConfig {
  openaiVoice: OpenAiVoiceSettings
}

/** How the provider is built. */
export interface OpenAiVoiceProviderOptions {
  /** The provider's id in the voice host; default `OPENAI_VOICE_PROVIDER`. */
  id?: string
  /** The settings, read on every call; default `ctx.cfg.openaiVoice`. */
  settings?: () => OpenAiVoiceSettings | undefined
  /** The fetch the calls go through; default the global one. */
  fetch?: typeof fetch
}

/** How the provider is registered. */
export interface OpenAiVoiceAppendOptions extends OpenAiVoiceProviderOptions {
  /** The voice host's alias; default `VOICE_SERVICE`. */
  alias?: string
}

/** As much of a WebSocket as the live provider uses — Bun's global `WebSocket`, or a test's. */
export interface OpenAiRealtimeSocket {
  readonly readyState: number
  send: (data: string) => void
  close: (code?: number, reason?: string) => void
  addEventListener: (type: 'open' | 'message' | 'close' | 'error', listener: (event: { data?: unknown, code?: number }) => void) => void
}

/** Opens the Realtime socket with the request headers (the key travels as `Authorization`, never in the URL). */
export type OpenAiRealtimeSocketFactory = (url: string, init: { headers: Record<string, string> }) => OpenAiRealtimeSocket

/** How the live provider is built. */
export interface OpenAiVoiceLiveProviderOptions {
  /** The live provider's id in the voice host; default `OPENAI_VOICE_PROVIDER`. */
  id?: string
  /** The settings, read on every session; default `ctx.cfg.openaiVoice`. */
  settings?: () => OpenAiVoiceSettings | undefined
  /**
   * Opens the Realtime socket; default Bun's `new WebSocket(url, { headers })`. A runtime whose
   * WebSocket takes no headers (Node) passes one here (the `ws` package's).
   */
  webSocket?: OpenAiRealtimeSocketFactory
}

/** How the live provider is registered. */
export interface OpenAiVoiceLiveAppendOptions extends OpenAiVoiceLiveProviderOptions {
  /** The voice host's alias; default `VOICE_SERVICE`. */
  alias?: string
}
