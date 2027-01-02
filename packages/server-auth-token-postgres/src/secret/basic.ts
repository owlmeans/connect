import { tokenFormatHelper } from '@owlmeans/auth-token'

import type { PresentedClient } from './types.js'

/** The pair of an `Authorization: Basic` header, each half percent-decoded (RFC 6749 §2.3.1); `null` for any other header. */
export const basicPairOf = (header: string | string[] | undefined): PresentedClient | null => {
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
