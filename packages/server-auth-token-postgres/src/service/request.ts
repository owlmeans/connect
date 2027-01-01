import { AUTH_HEADER } from '@owlmeans/auth'
import { tokenFormatHelper } from '@owlmeans/auth-token'

import { API_CLIENT_GRANT } from '../consts.js'
import type { PresentedClient, TokenRequestReader } from './types.js'

const textOf = (value: unknown): string => typeof value === 'string' ? value.trim() : ''

const basicOf = (header: string | string[] | undefined): PresentedClient | null => {
  const parsed = tokenFormatHelper.parseAuthorizationHeader(header)
  if (parsed?.scheme !== 'basic') return null
  const text = Buffer.from(parsed.value, 'base64').toString('utf8')
  const at = text.indexOf(':')
  if (at < 1) return null
  try {
    return { clientId: decodeURIComponent(text.slice(0, at)), secret: decodeURIComponent(text.slice(at + 1)) }
  } catch {
    return null
  }
}

/** RFC 6749 §2.3.1: the pair in an `Authorization: Basic` header, or in the body. */
export const readTokenRequest: TokenRequestReader = request => {
  const body = request.body != null && typeof request.body === 'object' ? request.body as Record<string, unknown> : {}
  if (textOf(body.grant_type) !== API_CLIENT_GRANT) return null
  const pair = basicOf(request.headers?.[AUTH_HEADER]) ?? { clientId: textOf(body.client_id), secret: textOf(body.client_secret) }

  return pair.clientId === '' || pair.secret === '' ? null : pair
}
