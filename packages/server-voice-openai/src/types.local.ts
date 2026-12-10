/** The usage block of a transcription answer — billed by duration or by tokens. */
export interface OpenAiTranscriptionUsage {
  type?: string
  seconds?: number
  input_tokens?: number
  output_tokens?: number
  input_token_details?: { audio_tokens?: number }
}

/** A `response_format=json` transcription answer, as far as the provider reads it. */
export interface OpenAiTranscriptionAnswer {
  text?: unknown
  language?: unknown
  languages?: Array<{ code?: unknown }>
  usage?: OpenAiTranscriptionUsage
}

/** An error answer, as far as the provider reads it — never its message, which may quote the key. */
export interface OpenAiErrorAnswer {
  error?: { code?: unknown, type?: unknown }
}

/** A Realtime server event, as far as the live provider reads it — never an error's message. */
export interface OpenAiRealtimeEvent {
  type?: unknown
  item_id?: unknown
  delta?: unknown
  transcript?: unknown
  usage?: OpenAiTranscriptionUsage
  error?: { code?: unknown, type?: unknown }
}
