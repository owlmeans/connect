import { OPENAI_VOICE_KEYWORDS } from '../consts.js'
import type { OpenAiVoiceWireUtils } from './wire/types.js'

export const createOpenAiVoiceWireUtils = (): OpenAiVoiceWireUtils => {
  const keyOf: OpenAiVoiceWireUtils['keyOf'] = current => typeof current?.apiKey === 'string' ? current.apiKey.trim() : ''

  const headersOf: OpenAiVoiceWireUtils['headersOf'] = current => ({
    Authorization: `Bearer ${current.apiKey}`,
    ...(current.organization != null && current.organization !== '' ? { 'OpenAI-Organization': current.organization } : {}),
  })

  const keywordsOf: OpenAiVoiceWireUtils['keywordsOf'] = (asked, current) => [...new Set(
    (asked ?? current.keywords ?? OPENAI_VOICE_KEYWORDS)
      .map(keyword => String(keyword).replace(/[<>\r\n]/g, ' ').replace(/\s+/g, ' ').trim())
      .filter(keyword => keyword !== ''),
  )]

  const languageOf: OpenAiVoiceWireUtils['languageOf'] = language => {
    const primary = language?.split(/[-_]/)[0]?.trim().toLowerCase()

    return primary != null && primary !== '' ? primary : undefined
  }

  const usageOf: OpenAiVoiceWireUtils['usageOf'] = usage => {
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

  const codeOf: OpenAiVoiceWireUtils['codeOf'] = error => {
    const code = error?.code ?? error?.type

    return typeof code === 'string' ? code.replace(/[^\w.-]/g, '').slice(0, 64) : ''
  }

  return { keyOf, headersOf, keywordsOf, languageOf, usageOf, codeOf }
}

export const openAiVoiceWireUtils = createOpenAiVoiceWireUtils()
