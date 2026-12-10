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
