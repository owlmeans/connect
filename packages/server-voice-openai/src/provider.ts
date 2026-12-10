import { VoiceError, VoiceProviderError } from '@owlmeans/common-voice'
import type { VoiceUsage } from '@owlmeans/common-voice'
import type { BasicContext } from '@owlmeans/context'
import { logger } from '@owlmeans/log'
import type { ServerConfig } from '@owlmeans/server-context'
import { appendVoiceService } from '@owlmeans/server-voice'
import type { VoiceAudio, VoiceProvider, VoiceProviderOptions } from '@owlmeans/server-voice'
import {
  OPENAI_VOICE_BASE_URL, OPENAI_VOICE_DEFAULT_MODEL, OPENAI_VOICE_KEYWORD_MODEL_PREFIX, OPENAI_VOICE_KEYWORDS,
  OPENAI_VOICE_PROVIDER, OPENAI_VOICE_RETRY_DELAY_MS, OPENAI_VOICE_RETRY_STATUSES, OPENAI_VOICE_TIMEOUT_MS,
} from './consts.js'
import type { OpenAiVoiceAppendOptions, OpenAiVoiceProviderOptions, OpenAiVoiceSettings } from './types.js'
import type { OpenAiErrorAnswer, OpenAiTranscriptionAnswer, OpenAiTranscriptionUsage } from './types.local.js'

/**
 * The OpenAI transcription provider: one multipart `POST <baseUrl>/audio/transcriptions` per
 * recording with the global `fetch` — no SDK. `gpt-transcribe` models get `keywords[]` and
 * `languages[]`, every other model (`gpt-4o-*`, `whisper-1`) a `prompt` and a `language`. Usage is
 * normalized from either the duration or the token shape. A network failure, 429, 500, 502 or 503 is
 * retried once; a call past `timeoutMs` is aborted. Every failure is a `VoiceProviderError` holding
 * the status and OpenAI's error code — never the key, never OpenAI's message (it may quote the key).
 * It reads its settings on every call, so a key mounted after start is the one used.
 */
export const makeOpenAiVoiceProvider = <C extends ServerConfig>(
  ctx: BasicContext<C>, opts: OpenAiVoiceProviderOptions = {},
): VoiceProvider => {
  const id = opts.id ?? OPENAI_VOICE_PROVIDER
  const log = logger('voice-openai')

  const settings = (): OpenAiVoiceSettings | undefined => opts.settings != null ? opts.settings() : ctx.cfg.openaiVoice

  const keyOf = (current: OpenAiVoiceSettings | undefined): string => typeof current?.apiKey === 'string' ? current.apiKey.trim() : ''

  const configured = (): OpenAiVoiceSettings & { apiKey: string } => {
    const current = settings()
    const apiKey = keyOf(current)
    if (current == null || apiKey === '') {
      throw new VoiceProviderError(`${id}:not-configured`)
    }

    return { ...current, apiKey }
  }

  const headersOf = (current: OpenAiVoiceSettings & { apiKey: string }): Record<string, string> => ({
    Authorization: `Bearer ${current.apiKey}`,
    ...(current.organization != null && current.organization !== '' ? { 'OpenAI-Organization': current.organization } : {}),
  })

  const rootOf = (current: OpenAiVoiceSettings): string => (current.baseUrl ?? OPENAI_VOICE_BASE_URL).replace(/\/+$/, '')

  const keywordsOf = (options: VoiceProviderOptions, current: OpenAiVoiceSettings): string[] => [...new Set(
    (options.keywords ?? current.keywords ?? OPENAI_VOICE_KEYWORDS)
      .map(keyword => String(keyword).replace(/[<>\r\n]/g, ' ').replace(/\s+/g, ' ').trim())
      .filter(keyword => keyword !== ''),
  )]

  /** `en-US` → `en`: the language parameter takes the primary subtag. */
  const languageOf = (language: string | undefined): string | undefined => {
    const primary = language?.split(/[-_]/)[0]?.trim().toLowerCase()

    return primary != null && primary !== '' ? primary : undefined
  }

  const formOf = (audio: VoiceAudio, options: VoiceProviderOptions, current: OpenAiVoiceSettings, model: string): FormData => {
    const form = new FormData()
    form.append('file', new Blob([audio.bytes as Uint8Array<ArrayBuffer>], { type: audio.type }), audio.filename)
    form.append('model', model)
    form.append('response_format', 'json')
    const keywords = keywordsOf(options, current)
    const language = languageOf(options.language)
    if (model.startsWith(OPENAI_VOICE_KEYWORD_MODEL_PREFIX)) {
      for (const keyword of keywords) form.append('keywords[]', keyword)
      if (language != null) form.append('languages[]', language)
    } else {
      const prompt = [options.prompt?.trim(), keywords.join(', ')].filter(part => part != null && part !== '').join(' ')
      if (prompt !== '') form.append('prompt', prompt)
      if (language != null) form.append('language', language)
    }

    return form
  }

  const usageOf = (usage: OpenAiTranscriptionUsage | undefined): VoiceUsage => {
    if (usage?.type === 'duration' && Number.isFinite(usage.seconds)) {
      return { seconds: usage.seconds }
    }
    if (usage?.type === 'tokens') {
      const audioTokens = usage.input_token_details?.audio_tokens

      return {
        ...(Number.isFinite(usage.input_tokens) ? { inputTokens: usage.input_tokens } : {}),
        ...(Number.isFinite(usage.output_tokens) ? { outputTokens: usage.output_tokens } : {}),
        ...(Number.isFinite(audioTokens) ? { audioTokens } : {}),
      }
    }

    return {}
  }

  const failureOf = async (response: Response): Promise<VoiceProviderError> => {
    const answer = await response.json().catch(() => null) as OpenAiErrorAnswer | null
    const code = answer?.error?.code ?? answer?.error?.type
    const safe = typeof code === 'string' ? code.replace(/[^\w.-]/g, '').slice(0, 64) : ''

    return new VoiceProviderError(`${id}:${response.status}${safe !== '' ? `:${safe}` : ''}`)
  }

  /** One call with the deadline and the caller's signal; a transient failure is retried once. */
  const call = async (url: string, init: () => RequestInit, timeoutMs: number, signal?: AbortSignal): Promise<Response> => {
    const send = opts.fetch ?? fetch
    for (let attempt = 0; ; attempt++) {
      const deadline = AbortSignal.timeout(timeoutMs)
      const combined = signal != null ? AbortSignal.any([deadline, signal]) : deadline
      let response: Response
      try {
        response = await send(url, { ...init(), signal: combined })
      } catch (error) {
        if (signal?.aborted === true) {
          throw new VoiceProviderError(`${id}:aborted`)
        }
        if (deadline.aborted) {
          throw new VoiceProviderError(`${id}:timeout`)
        }
        if (attempt === 0) {
          log.warn('OpenAI transcription unreachable, retrying', { provider: id, error: error instanceof Error ? error.name : 'error' })
          await new Promise(resolve => setTimeout(resolve, OPENAI_VOICE_RETRY_DELAY_MS))
          continue
        }
        throw new VoiceProviderError(`${id}:network`)
      }
      if (!response.ok && attempt === 0 && OPENAI_VOICE_RETRY_STATUSES.includes(response.status)) {
        log.warn('OpenAI transcription failed, retrying', { provider: id, status: response.status })
        await response.body?.cancel().catch(() => undefined)
        await new Promise(resolve => setTimeout(resolve, OPENAI_VOICE_RETRY_DELAY_MS))
        continue
      }

      return response
    }
  }

  const transcribe: VoiceProvider['transcribe'] = async (audio, options) => {
    const current = configured()
    const model = options.model ?? current.model ?? OPENAI_VOICE_DEFAULT_MODEL
    try {
      const response = await call(
        `${rootOf(current)}/audio/transcriptions`,
        () => ({ method: 'POST', headers: headersOf(current), body: formOf(audio, options, current, model) }),
        current.timeoutMs ?? OPENAI_VOICE_TIMEOUT_MS, options.signal,
      )
      if (!response.ok) {
        throw await failureOf(response)
      }
      const answer = await response.json().catch(() => null) as OpenAiTranscriptionAnswer | null
      if (answer == null || typeof answer.text !== 'string') {
        throw new VoiceProviderError(`${id}:malformed`)
      }
      const reported = answer.languages?.[0]?.code ?? answer.language
      log.debug('OpenAI transcription answered', { provider: id, model, usage: answer.usage?.type ?? 'none' })

      return {
        text: answer.text,
        model,
        ...(typeof reported === 'string' && reported !== '' ? { language: reported } : {}),
        usage: usageOf(answer.usage),
      }
    } catch (error) {
      if (error instanceof VoiceError) {
        throw error
      }
      // Anything else (a body that failed mid-read) is named, never quoted.
      throw new VoiceProviderError(`${id}:${error instanceof Error ? error.name : 'error'}`)
    }
  }

  const ready: NonNullable<VoiceProvider['ready']> = () => {
    try {
      return keyOf(settings()) !== ''
    } catch {
      return false
    }
  }

  const verify: NonNullable<VoiceProvider['verify']> = async () => {
    const current = configured()
    const model = current.model ?? OPENAI_VOICE_DEFAULT_MODEL
    const response = await call(
      `${rootOf(current)}/models/${encodeURIComponent(model)}`, () => ({ method: 'GET', headers: headersOf(current) }),
      current.timeoutMs ?? OPENAI_VOICE_TIMEOUT_MS,
    )
    if (!response.ok) {
      throw await failureOf(response)
    }
    await response.body?.cancel().catch(() => undefined)

    return true
  }

  return { id, transcribe, ready, verify }
}

/**
 * Register the OpenAI provider in the context's voice host (creating the host when absent) and make
 * it the active one. Answers the provider.
 */
export const appendOpenAiVoiceProvider = <C extends ServerConfig>(
  ctx: BasicContext<C>, opts: OpenAiVoiceAppendOptions = {},
): VoiceProvider => {
  const { alias, ...options } = opts
  const provider = makeOpenAiVoiceProvider(ctx, options)
  appendVoiceService(ctx, alias).register(provider)

  return provider
}
