import { VOICE_LIVE_FORMAT, VoiceProviderError } from '@owlmeans/common-voice'
import type { BasicContext } from '@owlmeans/context'
import { logger } from '@owlmeans/log'
import type { ServerConfig } from '@owlmeans/server-context'
import { appendVoiceService } from '@owlmeans/server-voice'
import type { VoiceLiveProvider, VoiceLiveSession, VoiceProviderResult } from '@owlmeans/server-voice'
import {
  OPENAI_VOICE_LIVE_COMPLETED_MS, OPENAI_VOICE_LIVE_DEFAULT_MODEL, OPENAI_VOICE_LIVE_HANDSHAKE_MS,
  OPENAI_VOICE_LIVE_NOISE_REDUCTION, OPENAI_VOICE_PROVIDER, OPENAI_VOICE_REALTIME_URL,
} from './consts.js'
import type {
  OpenAiRealtimeSocket, OpenAiRealtimeSocketFactory, OpenAiVoiceLiveAppendOptions, OpenAiVoiceLiveProviderOptions,
  OpenAiVoiceSettings,
} from './types.js'
import type { OpenAiRealtimeEvent } from './types.local.js'
import { openAiVoiceWireUtils as wire } from './utils/wire.js'

const log = logger('voice-openai')

/** Bun's WebSocket takes request headers; the DOM typing of the global does not say so. */
const bunWebSocket: OpenAiRealtimeSocketFactory = (url, init) =>
  new (WebSocket as unknown as new (url: string, init: { headers: Record<string, string> }) => OpenAiRealtimeSocket)(url, init)

/**
 * The OpenAI live transcription provider: one Realtime transcription session per live session —
 * `wss://…/v1/realtime?intent=transcription` with the key as `Authorization` (never in the URL), then
 * `session.created` → `session.update` (the model, `keywords[]`, `languages[]` with the primary
 * subtag, no turn detection, near-field noise reduction, PCM at 24 kHz) → `session.updated`. Audio
 * goes as `input_audio_buffer.append`; every `…transcription.delta` is a delta; `finish` commits
 * (never an empty buffer), awaits `…transcription.completed` and closes with 1000. Every failure is a
 * `VoiceProviderError` holding OpenAI's error code at most — never the key, never OpenAI's message.
 * It reads its settings on every session, so a key mounted after start is the one used.
 */
export const makeOpenAiVoiceLiveProvider = <C extends ServerConfig>(
  ctx: BasicContext<C>, opts: OpenAiVoiceLiveProviderOptions = {},
): VoiceLiveProvider => {
  const id = opts.id ?? OPENAI_VOICE_PROVIDER
  const factory = opts.webSocket ?? bunWebSocket

  const settings = (): OpenAiVoiceSettings | undefined => opts.settings != null ? opts.settings() : ctx.cfg.openaiVoice

  const configured = (): OpenAiVoiceSettings & { apiKey: string } => {
    const current = settings()
    const apiKey = wire.keyOf(current)
    if (current == null || apiKey === '') {
      throw new VoiceProviderError(`${id}:not-configured`)
    }

    return { ...current, apiKey }
  }

  const ready: NonNullable<VoiceLiveProvider['ready']> = () => {
    try {
      return wire.keyOf(settings()) !== ''
    } catch {
      return false
    }
  }

  const open: VoiceLiveProvider['open'] = async options => {
    const current = configured()
    const model = options.model ?? current.liveModel ?? OPENAI_VOICE_LIVE_DEFAULT_MODEL
    if (options.signal?.aborted === true) {
      throw new VoiceProviderError(`${id}:aborted`)
    }
    const keywords = wire.keywordsOf(options.keywords, current)
    const language = wire.languageOf(options.language)
    const socket = factory(current.realtimeUrl ?? OPENAI_VOICE_REALTIME_URL, { headers: wire.headersOf(current) })

    // connecting → streaming (after `session.updated`) → committing (after `finish`) → closed
    let phase: 'connecting' | 'streaming' | 'committing' | 'closed' = 'connecting'
    let appended = 0
    let failure: VoiceProviderError | null = null
    let committed: string | null = null
    const completed = new Map<string, { transcript: string, event: OpenAiRealtimeEvent }>()
    const deltaListeners: Array<(text: string) => void> = []
    const failureListeners: Array<(error: Error) => void> = []
    let timer: ReturnType<typeof setTimeout> | null = null
    // The one pending wait — the handshake, then the transcript — settled by events, a timeout or a close.
    let waiting: { resolve: () => void, reject: (error: VoiceProviderError) => void } | null = null

    const clear = (): void => {
      if (timer != null) clearTimeout(timer)
      timer = null
    }

    const close = (): void => {
      if (phase === 'closed') return
      phase = 'closed'
      clear()
      try {
        socket.close(1000)
      } catch {
        // Already closing.
      }
    }

    const wait = async (ms: number): Promise<void> => await new Promise<void>((resolve, reject) => {
      waiting = { resolve, reject }
      timer = setTimeout(() => { fail(new VoiceProviderError(`${id}:timeout`)) }, ms)
    })

    const release = (): void => {
      const pending = waiting
      waiting = null
      clear()
      pending?.resolve()
    }

    /** The session broke: the pending wait rejects, a streaming session reports it once. */
    const fail = (error: VoiceProviderError, aborted: boolean = false): void => {
      if (failure != null || phase === 'closed') return
      failure = error
      const streaming = phase === 'streaming'
      const pending = waiting
      waiting = null
      const details = { provider: id, model, phase, code: error.message, bytes: appended }
      if (aborted) log.debug('OpenAI live transcription aborted', details)
      else log.warn('OpenAI live transcription failed', details)
      close()
      pending?.reject(error)
      if (streaming && pending == null) {
        failureListeners.forEach(listener => { listener(error) })
      }
    }

    const settleCompleted = (): void => {
      if (phase !== 'committing' || waiting == null) return
      const answer = committed != null ? completed.get(committed) : completed.values().next().value
      if (answer != null) release()
    }

    const handle = (event: OpenAiRealtimeEvent): void => {
      switch (event.type) {
        case 'session.created':
          socket.send(JSON.stringify({
            type: 'session.update',
            session: {
              type: 'transcription',
              audio: {
                input: {
                  format: { type: VOICE_LIVE_FORMAT.type, rate: VOICE_LIVE_FORMAT.rate },
                  transcription: {
                    model,
                    ...(keywords.length > 0 ? { keywords } : {}),
                    ...(language != null ? { languages: [language] } : {}),
                  },
                  turn_detection: null,
                  noise_reduction: { type: OPENAI_VOICE_LIVE_NOISE_REDUCTION },
                },
              },
            },
          }))
          return
        case 'session.updated':
          if (phase === 'connecting') {
            phase = 'streaming'
            release()
          }
          return
        case 'conversation.item.input_audio_transcription.delta':
          if ((phase === 'streaming' || phase === 'committing') && typeof event.delta === 'string' && event.delta !== '') {
            const delta = event.delta
            deltaListeners.forEach(listener => { listener(delta) })
          }
          return
        case 'input_audio_buffer.committed':
          if (typeof event.item_id === 'string') committed = event.item_id
          settleCompleted()
          return
        case 'conversation.item.input_audio_transcription.completed':
          completed.set(typeof event.item_id === 'string' ? event.item_id : '', {
            transcript: typeof event.transcript === 'string' ? event.transcript : '', event,
          })
          settleCompleted()
          return
        case 'conversation.item.input_audio_transcription.failed':
        case 'error': {
          const code = wire.codeOf(event.error)
          fail(new VoiceProviderError(`${id}:${code !== '' ? code : 'failed'}`))
          return
        }
        default:
      }
    }

    socket.addEventListener('message', message => {
      if (typeof message.data !== 'string') return
      let event: OpenAiRealtimeEvent
      try {
        event = JSON.parse(message.data) as OpenAiRealtimeEvent
      } catch {
        return
      }
      if (typeof event === 'object' && event != null) handle(event)
    })
    socket.addEventListener('close', () => {
      fail(new VoiceProviderError(`${id}:${phase === 'connecting' ? 'handshake' : 'closed'}`))
    })
    socket.addEventListener('error', () => {
      // The close that follows carries the outcome.
    })
    const abort = (): void => { fail(new VoiceProviderError(`${id}:aborted`), true) }
    options.signal?.addEventListener('abort', abort, { once: true })

    try {
      await wait(OPENAI_VOICE_LIVE_HANDSHAKE_MS)
    } finally {
      options.signal?.removeEventListener('abort', abort)
    }
    log.debug('OpenAI live transcription opened', { provider: id, model, keywords: keywords.length, language: language ?? 'auto' })

    const append: VoiceLiveSession['append'] = pcm => {
      if (phase !== 'streaming' || pcm.byteLength === 0) return
      appended += pcm.byteLength
      socket.send(JSON.stringify({
        type: 'input_audio_buffer.append', audio: Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength).toString('base64'),
      }))
    }

    const finish: VoiceLiveSession['finish'] = async () => {
      if (failure != null) throw failure
      const result = (transcript: string, event?: OpenAiRealtimeEvent): VoiceProviderResult => ({
        text: transcript, model, usage: wire.usageOf(event?.usage),
      })
      if (phase !== 'streaming') {
        throw new VoiceProviderError(`${id}:closed`)
      }
      if (appended === 0) {
        // Committing an empty buffer is an error on OpenAI's side: nothing was said, nothing is asked.
        close()
        return result('')
      }
      phase = 'committing'
      socket.send(JSON.stringify({ type: 'input_audio_buffer.commit' }))
      await wait(OPENAI_VOICE_LIVE_COMPLETED_MS)
      const answer = committed != null ? completed.get(committed) : completed.values().next().value
      close()
      log.debug('OpenAI live transcription answered', { provider: id, model, bytes: appended, usage: answer?.event.usage?.type ?? 'none' })

      return result(answer?.transcript ?? '', answer?.event)
    }

    return {
      model,
      append,
      onDelta: listener => { deltaListeners.push(listener) },
      onFailure: listener => { failureListeners.push(listener) },
      finish,
      cancel: close,
    }
  }

  return { id, open, ready }
}

/**
 * Register the OpenAI live provider in the context's voice host (creating the host when absent) and
 * make it the active live one. Answers the provider.
 */
export const appendOpenAiVoiceLiveProvider = <C extends ServerConfig>(
  ctx: BasicContext<C>, opts: OpenAiVoiceLiveAppendOptions = {},
): VoiceLiveProvider => {
  const { alias, ...options } = opts
  const provider = makeOpenAiVoiceLiveProvider(ctx, options)
  appendVoiceService(ctx, alias).registerLive(provider)

  return provider
}
