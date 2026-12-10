import { afterAll, beforeEach, describe, expect, test } from 'bun:test'
import type { ServerWebSocket } from 'bun'
import { VoiceProviderError } from '@owlmeans/common-voice'
import { AppType, makeBasicContext } from '@owlmeans/context'
import type { BasicContext } from '@owlmeans/context'
import type { ServerConfig } from '@owlmeans/server-context'
import { voiceServiceOf } from '@owlmeans/server-voice'
import {
  appendOpenAiVoiceLiveProvider, makeOpenAiVoiceLiveProvider, OPENAI_VOICE_LIVE_DEFAULT_MODEL, OPENAI_VOICE_PROVIDER,
} from '../src/index.js'
import type { OpenAiVoiceSettings } from '../src/index.js'

const KEY = 'sk-live-secret-0123456789'

interface Upgrade {
  url: string
  authorization: string | null
  organization: string | null
}

/** What the test scripts the fake Realtime endpoint to do. */
interface Script {
  /** `ok` answers `session.created`; `refuse` answers an error quoting the key; `silent` never answers. */
  handshake: 'ok' | 'refuse' | 'silent'
  /** Called on every `input_audio_buffer.append`, with how many arrived so far. */
  onAppend: (ws: ServerWebSocket<unknown>, count: number) => void
  /** Called on `input_audio_buffer.commit`. */
  onCommit: (ws: ServerWebSocket<unknown>) => void
}

const send = (ws: ServerWebSocket<unknown>, event: unknown): void => { ws.send(JSON.stringify(event)) }

const defaults = (): Script => ({
  handshake: 'ok',
  onAppend: (ws, count) => {
    send(ws, { type: 'conversation.item.input_audio_transcription.delta', item_id: 'item-1', delta: count === 1 ? 'Hello' : ' there' })
  },
  onCommit: ws => {
    send(ws, { type: 'input_audio_buffer.committed', item_id: 'item-1' })
    send(ws, {
      type: 'conversation.item.input_audio_transcription.completed', item_id: 'item-1', transcript: 'Hello there',
      usage: { type: 'duration', seconds: 2 },
    })
  },
})

/**
 * A local stand-in for the Realtime endpoint (`Bun.serve` with a WebSocket upgrade): it records the
 * upgrade, every client event and the close code, and answers as the probe of the real one did.
 * `realtimeUrl` is the settings' own override, so the provider (and its default socket) run unchanged.
 */
const upgrades: Upgrade[] = []
const events: Array<Record<string, any>> = []
const closes: number[] = []
let script: Script = defaults()
let appends = 0
const realtime = Bun.serve({
  port: 0,
  fetch: (request, server) => {
    upgrades.push({
      url: request.url, authorization: request.headers.get('authorization'), organization: request.headers.get('openai-organization'),
    })
    if (server.upgrade(request)) return undefined

    return new Response('upgrade required', { status: 426 })
  },
  websocket: {
    open: ws => {
      if (script.handshake === 'ok') send(ws, { type: 'session.created', session: { id: 'sess-1' } })
      if (script.handshake === 'refuse') {
        send(ws, { type: 'error', error: { type: 'invalid_request_error', code: 'invalid_api_key', message: `Incorrect API key ${KEY}` } })
      }
    },
    message: (ws, raw) => {
      const event = JSON.parse(String(raw)) as Record<string, any>
      events.push(event)
      if (event.type === 'session.update') send(ws, { type: 'session.updated', session: event.session })
      if (event.type === 'input_audio_buffer.append') script.onAppend(ws, ++appends)
      if (event.type === 'input_audio_buffer.commit') script.onCommit(ws)
    },
    close: (_ws, code) => { closes.push(code) },
  },
})

afterAll(() => { realtime.stop(true) })
beforeEach(() => {
  upgrades.length = 0
  events.length = 0
  closes.length = 0
  appends = 0
  script = defaults()
})

const settingsOf = (overrides: Partial<OpenAiVoiceSettings> = {}): OpenAiVoiceSettings => ({
  apiKey: KEY, realtimeUrl: `ws://127.0.0.1:${realtime.port}/v1/realtime?intent=transcription`, ...overrides,
})

const contextOf = (settings: OpenAiVoiceSettings | undefined): BasicContext<ServerConfig> => makeBasicContext({
  service: 'voice-openai-live-test', type: AppType.Backend, layer: undefined, ready: false, services: {},
  ...(settings != null ? { openaiVoice: settings } : {}),
} as unknown as ServerConfig) as BasicContext<ServerConfig>

const until = async (check: () => boolean, ms: number = 2000): Promise<void> => {
  const deadline = Date.now() + ms
  while (!check()) {
    if (Date.now() > deadline) throw new Error('condition not reached')
    await new Promise(resolve => setTimeout(resolve, 5))
  }
}

const failureOf = async (work: Promise<unknown>): Promise<Error> => {
  try {
    await work
  } catch (error) {
    return error as Error
  }
  throw new Error('expected a failure')
}

describe('@owlmeans/server-voice-openai — live provider', () => {
  test('opens a transcription session with the exact configuration, streams, and answers the committed transcript', async () => {
    const provider = makeOpenAiVoiceLiveProvider(contextOf(settingsOf({ organization: 'org-1' })))
    const session = await provider.open({ language: 'pl-PL', keywords: ['Owl<Means>', 'Vi\r\nable', 'OwlMeans', ' '] })
    const deltas: string[] = []
    session.onDelta(text => { deltas.push(text) })

    const first = new Uint8Array([1, 2, 3, 4])
    session.append(first)
    session.append(new Uint8Array(4800))
    await until(() => deltas.length === 2)
    const result = await session.finish()

    expect(upgrades[0]).toEqual({
      url: `http://127.0.0.1:${realtime.port}/v1/realtime?intent=transcription`, authorization: `Bearer ${KEY}`, organization: 'org-1',
    })
    expect(events[0]).toEqual({
      type: 'session.update',
      session: {
        type: 'transcription',
        audio: {
          input: {
            format: { type: 'audio/pcm', rate: 24_000 },
            transcription: { model: OPENAI_VOICE_LIVE_DEFAULT_MODEL, keywords: ['Owl Means', 'Vi able', 'OwlMeans'], languages: ['pl'] },
            turn_detection: null,
            noise_reduction: { type: 'near_field' },
          },
        },
      },
    })
    expect(events[1]).toEqual({ type: 'input_audio_buffer.append', audio: Buffer.from(first).toString('base64') })
    expect(events.map(event => event.type)).toEqual([
      'session.update', 'input_audio_buffer.append', 'input_audio_buffer.append', 'input_audio_buffer.commit',
    ])
    expect(deltas).toEqual(['Hello', ' there'])
    expect(session.model).toBe(OPENAI_VOICE_LIVE_DEFAULT_MODEL)
    expect(result).toEqual({ text: 'Hello there', model: OPENAI_VOICE_LIVE_DEFAULT_MODEL, usage: { seconds: 2 } })
    await until(() => closes.length === 1)
    expect(closes).toEqual([1000])
  })

  test('the asked model wins over the settings\' live model; without a language none is sent', async () => {
    const provider = makeOpenAiVoiceLiveProvider(contextOf(settingsOf({ liveModel: 'settings-live', keywords: [] })))
    const session = await provider.open({ model: 'asked-live' })
    session.cancel()

    expect(events[0].session.audio.input.transcription).toEqual({ model: 'asked-live' })
    expect(session.model).toBe('asked-live')
    await until(() => closes.length === 1)
  })

  test('finish without audio closes without a commit and answers empty text', async () => {
    const provider = makeOpenAiVoiceLiveProvider(contextOf(settingsOf()))
    const session = await provider.open({})
    const result = await session.finish()

    expect(result).toEqual({ text: '', model: OPENAI_VOICE_LIVE_DEFAULT_MODEL, usage: {} })
    await until(() => closes.length === 1)
    expect(events.map(event => event.type)).toEqual(['session.update'])
    expect(closes).toEqual([1000])
  })

  test('a refused handshake is a VoiceProviderError with OpenAI\'s code — never its message, never the key', async () => {
    script.handshake = 'refuse'
    const provider = makeOpenAiVoiceLiveProvider(contextOf(settingsOf()))
    const error = await failureOf(provider.open({}))

    expect(error).toBeInstanceOf(VoiceProviderError)
    expect(error.message).toBe(`voice:provider-failed:${OPENAI_VOICE_PROVIDER}:invalid_api_key`)
    expect(error.message).not.toContain(KEY)
    expect(error.message).not.toContain('Incorrect')
  })

  test('a failure while audio flows is reported once through onFailure, and finish rejects with it', async () => {
    script.onAppend = ws => { send(ws, { type: 'error', error: { type: 'server_error', message: 'boom' } }) }
    const provider = makeOpenAiVoiceLiveProvider(contextOf(settingsOf()))
    const session = await provider.open({})
    const failures: Error[] = []
    session.onFailure?.(error => { failures.push(error) })
    session.append(new Uint8Array(4800))
    await until(() => failures.length === 1)

    expect(failures[0].message).toBe(`voice:provider-failed:${OPENAI_VOICE_PROVIDER}:server_error`)
    expect((await failureOf(session.finish())).message).toBe(failures[0].message)
    await new Promise(resolve => setTimeout(resolve, 30))
    expect(failures).toHaveLength(1)
  })

  test('a failed transcription after the commit rejects finish; a dropped connection is reported as closed', async () => {
    script.onCommit = ws => {
      send(ws, { type: 'input_audio_buffer.committed', item_id: 'item-1' })
      send(ws, { type: 'conversation.item.input_audio_transcription.failed', item_id: 'item-1', error: { code: 'audio_unintelligible' } })
    }
    const provider = makeOpenAiVoiceLiveProvider(contextOf(settingsOf()))
    const failed = await provider.open({})
    failed.append(new Uint8Array(4800))
    expect((await failureOf(failed.finish())).message).toBe(`voice:provider-failed:${OPENAI_VOICE_PROVIDER}:audio_unintelligible`)

    script.onAppend = ws => { ws.close(1011, 'gone') }
    const dropped = await provider.open({})
    const failures: Error[] = []
    dropped.onFailure?.(error => { failures.push(error) })
    dropped.append(new Uint8Array(4800))
    await until(() => failures.length === 1)
    expect(failures[0].message).toBe(`voice:provider-failed:${OPENAI_VOICE_PROVIDER}:closed`)
  })

  test('an opening aborted by the caller rejects at once and closes the socket', async () => {
    script.handshake = 'silent'
    const provider = makeOpenAiVoiceLiveProvider(contextOf(settingsOf()))
    const abort = new AbortController()
    const opening = provider.open({ signal: abort.signal })
    await until(() => upgrades.length === 1)
    abort.abort()

    expect((await failureOf(opening)).message).toBe(`voice:provider-failed:${OPENAI_VOICE_PROVIDER}:aborted`)
    await until(() => closes.length === 1)
  })

  test('without a key it is not ready and refuses to open; append registers it as the active live provider', async () => {
    const keyless = makeOpenAiVoiceLiveProvider(contextOf(settingsOf({ apiKey: '  ' })))
    expect(keyless.ready?.()).toBe(false)
    expect((await failureOf(keyless.open({}))).message).toBe(`voice:provider-failed:${OPENAI_VOICE_PROVIDER}:not-configured`)
    expect(upgrades).toHaveLength(0)

    const ctx = contextOf(settingsOf())
    const provider = appendOpenAiVoiceLiveProvider(ctx)
    const host = voiceServiceOf(ctx)
    expect(host.activeLive()).toBe(provider)
    expect(host.liveAvailable()).toBe(true)
    expect(host.active()).toBeNull()
  })
})
