import { afterAll, beforeEach, describe, expect, test } from 'bun:test'
import { VoiceProviderError } from '@owlmeans/common-voice'
import { AppType, makeBasicContext } from '@owlmeans/context'
import type { BasicContext } from '@owlmeans/context'
import type { ServerConfig } from '@owlmeans/server-context'
import { voiceServiceOf } from '@owlmeans/server-voice'
import type { VoiceAudio } from '@owlmeans/server-voice'
import { appendOpenAiVoiceProvider, makeOpenAiVoiceProvider, OPENAI_VOICE_PROVIDER } from '../src/index.js'
import type { OpenAiVoiceSettings } from '../src/index.js'

interface Received {
  path: string
  method: string
  authorization: string | null
  organization: string | null
  fields: Array<[string, string]>
  file: { filename: string, type: string, size: number } | null
}

const KEY = 'sk-test-secret-0123456789'

/**
 * A local stand-in for the transcriptions API: it records what arrives and answers what the test
 * queues (status + body, optionally delayed); with nothing queued, a duration-billed transcript.
 * `baseUrl` is the settings' own override, so the provider code runs unchanged.
 */
const received: Received[] = []
const answers: Array<{ status: number, body: unknown, delayMs?: number }> = []
const api = Bun.serve({
  port: 0,
  fetch: async request => {
    const fields: Array<[string, string]> = []
    let file: Received['file'] = null
    const contentType = request.headers.get('content-type') ?? ''
    if (contentType.startsWith('multipart/form-data')) {
      const raw = await request.arrayBuffer()
      // Bun's form parser guesses a part's type from its file name: the declared one is read from the wire.
      const declared = /filename="[^"]*"\r\nContent-Type: ([^\r\n]+)/.exec(new TextDecoder('latin1').decode(raw))?.[1] ?? ''
      for (const [name, value] of await new Response(raw, { headers: { 'content-type': contentType } }).formData()) {
        if (typeof value === 'string') {
          fields.push([name, value])
        } else {
          file = { filename: value.name, type: declared, size: value.size }
        }
      }
    }
    received.push({
      path: new URL(request.url).pathname, method: request.method, authorization: request.headers.get('authorization'),
      organization: request.headers.get('openai-organization'), fields, file,
    })
    const answer = answers.shift() ?? { status: 200, body: { text: ' Hello there ', usage: { type: 'duration', seconds: 3 } } }
    if (answer.delayMs != null) await new Promise(resolve => setTimeout(resolve, answer.delayMs))

    return Response.json(answer.body, { status: answer.status })
  },
})

afterAll(() => { api.stop(true) })
beforeEach(() => { received.length = 0; answers.length = 0 })

const settings = (patch: Partial<OpenAiVoiceSettings> = {}): OpenAiVoiceSettings => ({
  apiKey: KEY, baseUrl: `http://127.0.0.1:${api.port}/v1/`, ...patch,
})

const context = (openaiVoice?: Partial<OpenAiVoiceSettings>): BasicContext<ServerConfig> => makeBasicContext({
  ready: false, service: 'voice-openai-tests', type: AppType.Backend, services: {},
  ...(openaiVoice != null ? { openaiVoice } : {}),
} as ServerConfig)

const audio: VoiceAudio = {
  bytes: new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, ...new Array(600).fill(7)]), type: 'audio/webm', filename: 'voice.webm', seconds: 3,
}

const failureOf = async (run: () => Promise<unknown>): Promise<VoiceProviderError> => {
  try {
    await run()
  } catch (error) {
    return error as VoiceProviderError
  }
  throw new Error('expected a failure')
}

describe('@owlmeans/server-voice-openai — the request', () => {
  test('gpt-transcribe: the file with its extension, model, json, keywords[] cleaned and languages[]', async () => {
    const provider = makeOpenAiVoiceProvider(context(settings({ organization: 'org-1' })))
    const result = await provider.transcribe(audio, {
      language: 'pl-PL', keywords: ['OwlMeans', '<Viable>\r\n', 'OwlMeans', '  '],
    })

    expect(result).toEqual({ text: ' Hello there ', model: 'gpt-transcribe', usage: { seconds: 3 } })
    const [request] = received
    expect(request.path).toBe('/v1/audio/transcriptions')
    expect(request.method).toBe('POST')
    expect(request.authorization).toBe(`Bearer ${KEY}`)
    expect(request.organization).toBe('org-1')
    expect(request.file).toEqual({ filename: 'voice.webm', type: 'audio/webm', size: audio.bytes.byteLength })
    expect(request.fields).toEqual([
      ['model', 'gpt-transcribe'], ['response_format', 'json'],
      ['keywords[]', 'OwlMeans'], ['keywords[]', 'Viable'], ['languages[]', 'pl'],
    ])
  })

  test('other models: prompt (keywords joined after the call\'s prompt) and language; default keywords from the settings', async () => {
    const provider = makeOpenAiVoiceProvider(context(settings({ keywords: ['Board', 'Sprint'] })))
    await provider.transcribe(audio, { model: 'whisper-1', language: 'de', prompt: 'A planning note.' })
    await provider.transcribe(audio, { model: 'gpt-4o-mini-transcribe' })

    expect(received[0].fields).toEqual([
      ['model', 'whisper-1'], ['response_format', 'json'], ['prompt', 'A planning note. Board, Sprint'], ['language', 'de'],
    ])
    expect(received[1].fields).toEqual([
      ['model', 'gpt-4o-mini-transcribe'], ['response_format', 'json'], ['prompt', 'Board, Sprint'],
    ])
    expect(received[1].organization).toBeNull()
  })

  test('without keywords anywhere the package defaults go; a settings model replaces the default one', async () => {
    const provider = makeOpenAiVoiceProvider(context(), { settings: () => settings({ model: 'gpt-transcribe-mini' }) })
    await provider.transcribe(audio, {})

    expect(received[0].fields).toEqual([
      ['model', 'gpt-transcribe-mini'], ['response_format', 'json'], ['keywords[]', 'OwlMeans'], ['keywords[]', 'Viable'],
    ])
  })
})

describe('@owlmeans/server-voice-openai — the answer', () => {
  test('token usage and a reported language are normalized', async () => {
    answers.push({
      status: 200,
      body: {
        text: 'Cześć', languages: [{ code: 'pl' }],
        usage: { type: 'tokens', input_tokens: 120, output_tokens: 8, input_token_details: { audio_tokens: 110 } },
      },
    })
    answers.push({ status: 200, body: { text: 'Hallo', language: 'german' } })
    const provider = makeOpenAiVoiceProvider(context(settings()))

    expect(await provider.transcribe(audio, {})).toEqual({
      text: 'Cześć', model: 'gpt-transcribe', language: 'pl', usage: { inputTokens: 120, outputTokens: 8, audioTokens: 110 },
    })
    expect(await provider.transcribe(audio, { model: 'whisper-1' })).toEqual({
      text: 'Hallo', model: 'whisper-1', language: 'german', usage: {},
    })
  })

  test('a 503 is retried once and then answered; a second 503 fails with its status', async () => {
    const provider = makeOpenAiVoiceProvider(context(settings()))
    answers.push({ status: 503, body: { error: { code: 'overloaded' } } })
    expect((await provider.transcribe(audio, {})).text).toBe(' Hello there ')
    expect(received).toHaveLength(2)

    received.length = 0
    answers.push({ status: 503, body: {} }, { status: 503, body: { error: { type: 'server_error' } } })
    const failure = await failureOf(() => provider.transcribe(audio, {}))
    expect(failure).toBeInstanceOf(VoiceProviderError)
    expect(failure.message).toContain(`${OPENAI_VOICE_PROVIDER}:503:server_error`)
    expect(received).toHaveLength(2)
  })

  test('a 400 is not retried; no failure ever carries the key, even when OpenAI quotes it', async () => {
    const provider = makeOpenAiVoiceProvider(context(settings()))
    answers.push({ status: 401, body: { error: { code: 'invalid_api_key', message: `Incorrect API key provided: ${KEY}` } } })
    const failure = await failureOf(() => provider.transcribe(audio, {}))

    expect(received).toHaveLength(1)
    expect(failure).toBeInstanceOf(VoiceProviderError)
    expect(failure.message).toContain('openai:401:invalid_api_key')
    expect(JSON.stringify({ message: failure.message, stack: failure.stack })).not.toContain(KEY)

    answers.push({ status: 200, body: { nothing: true } })
    expect((await failureOf(() => provider.transcribe(audio, {}))).message).toContain('openai:malformed')
  })

  test('a call past the deadline is aborted as a timeout; a network failure is retried once', async () => {
    const slow = makeOpenAiVoiceProvider(context(settings({ timeoutMs: 150 })))
    answers.push({ status: 200, body: { text: 'late' }, delayMs: 1500 })
    const started = Date.now()
    const timeout = await failureOf(() => slow.transcribe(audio, {}))
    expect(timeout.message).toContain('openai:timeout')
    expect(Date.now() - started).toBeLessThan(1200)

    const calls: string[] = []
    const flaky = makeOpenAiVoiceProvider(context(settings()), {
      fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
        calls.push(String(input))
        if (calls.length === 1) throw new TypeError('fetch failed')
        return await fetch(input, init)
      }) as typeof fetch,
    })
    expect((await flaky.transcribe(audio, {})).text).toBe(' Hello there ')
    expect(calls).toHaveLength(2)

    const down = makeOpenAiVoiceProvider(context(settings()), {
      fetch: (async () => { throw new TypeError(`unreachable ${KEY}`) }) as unknown as typeof fetch,
    })
    const network = await failureOf(() => down.transcribe(audio, {}))
    expect(network.message).toContain('openai:network')
    expect(network.message).not.toContain(KEY)
  })
})

describe('@owlmeans/server-voice-openai — readiness and registration', () => {
  test('ready only with a key; without one a call refuses before any request', async () => {
    expect(makeOpenAiVoiceProvider(context(settings())).ready?.()).toBe(true)
    expect(makeOpenAiVoiceProvider(context({ apiKey: '  ' })).ready?.()).toBe(false)
    expect(makeOpenAiVoiceProvider(context()).ready?.()).toBe(false)

    const failure = await failureOf(() => makeOpenAiVoiceProvider(context()).transcribe(audio, {}))
    expect(failure.message).toContain('openai:not-configured')
    expect(received).toHaveLength(0)
  })

  test('verify reads the model without spending; appendOpenAiVoiceProvider makes it the active provider', async () => {
    const ctx = context(settings())
    const provider = appendOpenAiVoiceProvider(ctx)
    answers.push({ status: 200, body: { id: 'gpt-transcribe' } })

    expect(await provider.verify?.()).toBe(true)
    expect(received[0]).toMatchObject({ path: '/v1/models/gpt-transcribe', method: 'GET' })
    const host = voiceServiceOf(ctx)
    expect(host.active()?.id).toBe(OPENAI_VOICE_PROVIDER)
    expect(host.available()).toBe(true)
  })
})
