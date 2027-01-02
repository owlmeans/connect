import { AUTH_TOKEN_SCHEME, AUTH_TOKEN_SECRET_BYTES, BEARER_SCHEME, tokenFormatHelper } from '@owlmeans/auth-token'
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex, randomBytes, utf8ToBytes } from '@noble/hashes/utils.js'
import { base58 } from '@scure/base'

import { API_CLIENT_DEFAULT_PREFIX, ApiCredentialKind } from './consts.js'
import { basicPairOf } from './secret/basic.js'
import type { ApiCredentials } from './secret/types.js'

/**
 * See {@link ApiCredentials}. SHA-256 and not a password hash on purpose: the value is 192 random bits, so there is no
 * dictionary to slow down, and the hash is computed on every request.
 */
export const createApiCredentials = (prefix: string = API_CLIENT_DEFAULT_PREFIX): ApiCredentials => {
  if (!/^[a-z0-9_]*_$/i.test(prefix)) throw new SyntaxError(`api-clients: a prefix is letters, digits and "_", ending with "_" — not "${prefix}"`)
  const lead = (kind: ApiCredentialKind): string => `${prefix}${kind}_`

  const hashOf: ApiCredentials['hashOf'] = value => bytesToHex(sha256(utf8ToBytes(value)))

  const mint: ApiCredentials['mint'] = kind => {
    const value = `${lead(kind)}${base58.encode(randomBytes(AUTH_TOKEN_SECRET_BYTES))}`

    return { value, hash: hashOf(value), display: tokenFormatHelper.displayOf(value, lead(kind)) }
  }

  const kindOf: ApiCredentials['kindOf'] = value =>
    Object.values(ApiCredentialKind).find(kind => tokenFormatHelper.isAccessToken(value, lead(kind))) ?? null

  const matches: ApiCredentials['matches'] = (value, hash) => {
    const given = hashOf(value)
    let different = given.length ^ hash.length
    for (let at = 0; at < given.length; at++) different |= given.charCodeAt(at) ^ hash.charCodeAt(at % Math.max(hash.length, 1))

    return different === 0
  }

  const presented: ApiCredentials['presented'] = header => {
    const pair = basicPairOf(header)
    if (pair != null) return kindOf(pair.secret) === ApiCredentialKind.Secret ? { value: pair.secret, clientId: pair.clientId } : null
    const parsed = tokenFormatHelper.parseAuthorizationHeader(header)
    if (parsed == null || ![BEARER_SCHEME, AUTH_TOKEN_SCHEME].includes(parsed.scheme)) return null
    const kind = kindOf(parsed.value)

    return kind === ApiCredentialKind.Secret || kind === ApiCredentialKind.Token ? { value: parsed.value } : null
  }

  return { mint, hashOf, kindOf, matches, presented }
}
