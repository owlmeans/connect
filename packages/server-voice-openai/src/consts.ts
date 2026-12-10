/** The provider's default id in the voice host. */
export const OPENAI_VOICE_PROVIDER = 'openai'

/** The model used when neither the call nor the settings name one. */
export const OPENAI_VOICE_DEFAULT_MODEL = 'gpt-transcribe'

/** OpenAI's API root. */
export const OPENAI_VOICE_BASE_URL = 'https://api.openai.com/v1'

/** Words recognition favours when neither the call nor the settings give any. */
export const OPENAI_VOICE_KEYWORDS: readonly string[] = Object.freeze(['OwlMeans', 'Viable'])

/** How long one call may take, in milliseconds. */
export const OPENAI_VOICE_TIMEOUT_MS = 60_000

/** The pause before the one retry, in milliseconds. */
export const OPENAI_VOICE_RETRY_DELAY_MS = 400

/** The statuses retried once — rate limiting and transient server failures. */
export const OPENAI_VOICE_RETRY_STATUSES: readonly number[] = Object.freeze([429, 500, 502, 503])

/**
 * The model family that takes `keywords[]` and `languages[]`; every other model (`gpt-4o-*`,
 * `whisper-1`) takes a `prompt` and a `language`.
 */
export const OPENAI_VOICE_KEYWORD_MODEL_PREFIX = 'gpt-transcribe'

/** The live model used when neither the call nor the settings name one. */
export const OPENAI_VOICE_LIVE_DEFAULT_MODEL = 'gpt-live-transcribe'

/** The Realtime endpoint of a transcription session (no `model` parameter: the session names it). */
export const OPENAI_VOICE_REALTIME_URL = 'wss://api.openai.com/v1/realtime?intent=transcription'

/** How long opening a live session may take — the socket, `session.created`, `session.updated` — in milliseconds. */
export const OPENAI_VOICE_LIVE_HANDSHAKE_MS = 15_000

/** How long a committed live session may take to answer its transcript, in milliseconds. */
export const OPENAI_VOICE_LIVE_COMPLETED_MS = 15_000

/** The noise reduction of a live session — a microphone near the speaker's mouth. */
export const OPENAI_VOICE_LIVE_NOISE_REDUCTION = 'near_field'
