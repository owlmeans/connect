import { describe, expect, test } from 'bun:test'

import { ApiCredentialKind } from '../src/index.js'
import { createApiCredentials } from '../src/secret.js'
import { readTokenRequest } from '../src/service/request.js'

const request = (body: unknown, authorization?: string) =>
  ({ alias: 'token', params: {}, query: {}, headers: authorization != null ? { authorization } : {}, body, path: '/token' }) as never

describe('what the application generates', () => {
  const credentials = createApiCredentials('kiln_')

  test('a value tells its kind, and nothing of it can be read back from what is stored', () => {
    for (const kind of Object.values(ApiCredentialKind)) {
      const minted = credentials.mint(kind)
      expect(minted.value.startsWith(`kiln_${kind}_`)).toBe(true)
      expect(credentials.kindOf(minted.value)).toBe(kind)
      expect(minted.hash).toMatch(/^[0-9a-f]{64}$/)
      expect(minted.value.startsWith(minted.display)).toBe(true)
      expect(minted.value.length - minted.display.length).toBeGreaterThan(20)
      expect(credentials.matches(minted.value, minted.hash)).toBe(true)
      expect(credentials.matches(`${minted.value}x`, minted.hash)).toBe(false)
      expect(credentials.matches(minted.value, '')).toBe(false)
    }
    expect(credentials.mint(ApiCredentialKind.Secret).value).not.toBe(credentials.mint(ApiCredentialKind.Secret).value)
  })

  test('only a secret or a token of this application is a credential a header carries', () => {
    const secret = credentials.mint(ApiCredentialKind.Secret).value
    const token = credentials.mint(ApiCredentialKind.Token).value
    expect(credentials.presented(`Bearer ${secret}`)).toEqual({ value: secret })
    expect(credentials.presented(`AUTH-TOKEN ${token}`)).toEqual({ value: token })
    expect(credentials.presented(`Bearer ${credentials.mint(ApiCredentialKind.Client).value}`)).toBeNull()
    expect(credentials.presented(`Bearer ${createApiCredentials('loan_').mint(ApiCredentialKind.Token).value}`)).toBeNull()
    expect(credentials.presented(`Basic ${secret}`)).toBeNull()
    expect(credentials.presented('OIDC-WRAPPED-TOKEN abc')).toBeNull()
    expect(credentials.presented(undefined)).toBeNull()
  })

  test('a Basic header carries the client and its secret, and nothing but a secret of this application', () => {
    const basic = (id: string, value: string): string => `Basic ${Buffer.from(`${id}:${value}`).toString('base64')}`
    const client = credentials.mint(ApiCredentialKind.Client).value
    const secret = credentials.mint(ApiCredentialKind.Secret).value
    expect(credentials.presented(basic(client, secret))).toEqual({ value: secret, clientId: client })
    expect(credentials.presented(basic(client, credentials.mint(ApiCredentialKind.Token).value))).toBeNull()
    expect(credentials.presented(basic(client, createApiCredentials('loan_').mint(ApiCredentialKind.Secret).value))).toBeNull()
    expect(credentials.presented(basic('', secret))).toBeNull()
    expect(credentials.presented(basic('person', 'a password'))).toBeNull()
  })

  test('a prefix that could not be told from its value is refused', () => {
    expect(() => createApiCredentials('kiln')).toThrow()
    expect(() => createApiCredentials('ki ln_')).toThrow()
  })
})

describe('the token request', () => {
  const grant = { grant_type: 'client_credentials' }

  test('the pair comes in the body or in a Basic header, and the header wins', () => {
    expect(readTokenRequest(request({ ...grant, client_id: 'a', client_secret: 'b' }))).toEqual({ clientId: 'a', secret: 'b' })
    const basic = `Basic ${Buffer.from('c%3A1:d%2F2').toString('base64')}`
    expect(readTokenRequest(request({ ...grant, client_id: 'a', client_secret: 'b' }, basic))).toEqual({ clientId: 'c:1', secret: 'd/2' })
  })

  test('another grant, half a pair or a broken header is no request', () => {
    expect(readTokenRequest(request({ grant_type: 'password', client_id: 'a', client_secret: 'b' }))).toBeNull()
    expect(readTokenRequest(request({ ...grant, client_id: 'a' }))).toBeNull()
    expect(readTokenRequest(request(undefined))).toBeNull()
    expect(readTokenRequest(request(grant, `Basic ${Buffer.from('%zz:b').toString('base64')}`))).toBeNull()
  })
})
