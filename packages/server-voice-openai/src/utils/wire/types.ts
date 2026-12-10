import type { VoiceUsage } from '@owlmeans/common-voice'
import type { OpenAiVoiceSettings } from '../../types.js'
import type { OpenAiErrorAnswer, OpenAiTranscriptionUsage } from '../../types.local.js'

/** What both OpenAI providers send and read the same way. */
export interface OpenAiVoiceWireUtils {
  /** The trimmed API key of the settings; `''` when there is none. */
  keyOf: (current: OpenAiVoiceSettings | undefined) => string
  /** The request headers: the key as `Authorization`, the organization when set. */
  headersOf: (current: OpenAiVoiceSettings & { apiKey: string }) => Record<string, string>
  /** The asked keywords, else the settings', else `OPENAI_VOICE_KEYWORDS` — each without `<`, `>`, CR, LF, deduplicated. */
  keywordsOf: (asked: string[] | undefined, current: OpenAiVoiceSettings) => string[]
  /** `en-US` → `en`: the primary subtag, or `undefined`. */
  languageOf: (language: string | undefined) => string | undefined
  /** The usage normalized from the duration or the token shape. */
  usageOf: (usage: OpenAiTranscriptionUsage | undefined) => VoiceUsage
  /** OpenAI's error code (else its type), reduced to `[\w.-]`, at most 64 characters; `''` without one. Never the message. */
  codeOf: (error: OpenAiErrorAnswer['error'] | undefined) => string
}
