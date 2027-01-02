import { AUTH_HEADER } from '@owlmeans/auth'

import { API_CLIENT_GRANT } from '../consts.js'
import { basicPairOf } from '../secret/basic.js'
import type { TokenRequestReader } from './types.js'

const textOf = (value: unknown): string => typeof value === 'string' ? value.trim() : ''

/** RFC 6749 §2.3.1: the pair in an `Authorization: Basic` header, or in the body. */
export const readTokenRequest: TokenRequestReader = request => {
  const body = request.body != null && typeof request.body === 'object' ? request.body as Record<string, unknown> : {}
  if (textOf(body.grant_type) !== API_CLIENT_GRANT) return null
  const pair = basicPairOf(request.headers?.[AUTH_HEADER]) ?? { clientId: textOf(body.client_id), secret: textOf(body.client_secret) }

  return pair.clientId === '' || pair.secret === '' ? null : pair
}
