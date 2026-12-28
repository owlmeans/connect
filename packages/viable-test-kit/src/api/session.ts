import { AUTH_HEADER } from '@owlmeans/auth-common'
import { EnvelopeKind, makeEnvelopeModel } from '@owlmeans/basic-envelope'
import { createService } from '@owlmeans/context'
import { oidcProtocols } from '@owlmeans/oidc'
import type { TestIdentity, TestStackApp } from '@owlmeans/viable-common'
import { TestKitMisconfigured, TestKitUnavailable } from '../errors.js'
import { TEST_SIGN_IN_ERROR_CODE, TEST_SIGN_IN_REDACTED } from './consts.local.js'
import { TEST_SIGN_IN_ENTITY, TEST_SIGN_IN_HOPS } from './session/consts.js'
import type { TestSession, TestSessionGuard, TestSessionHelper } from './session/types.js'

export const createTestSessionHelper = (): TestSessionHelper => {
  const originOf = (value: string | undefined): string | null => {
    if (value == null || value === '') return null
    try {
      return new URL(value).origin
    } catch {
      return null
    }
  }

  /** The address without its query: where a redirect lands, compared without what it carries. */
  const placeOf = (url: URL): string => `${url.origin}${url.pathname}`

  /** One sign-in's failures: the step and what the other side answered — every secret it saw blanked out. */
  const failuresOf = (identity: TestIdentity, app: TestStackApp) => {
    const secrets: string[] = []
    const where = `signing persona "${identity.persona}" in on app ${app.name}`
    const clean = (text: string): string => secrets.filter(secret => secret.length > 3)
      .reduce((result, secret) => result.split(secret).join(TEST_SIGN_IN_REDACTED), text)

    return {
      hide: (...values: (string | null | undefined)[]): void => {
        values.forEach(value => { if (value != null && value !== '') secrets.push(value) })
      },
      failed: (step: string, what: string): TestKitMisconfigured => new TestKitMisconfigured(clean(`${where}: ${step} ${what}`)),
      unavailable: (what: string): TestKitUnavailable => new TestKitUnavailable(clean(`${where}: ${what}`)),
      /** A call that may fail on the network: its error names the address it tried — state, nonce, interaction — so it is never passed on. */
      reach: async <T>(step: string, call: () => Promise<T>): Promise<T> => {
        try {
          return await call()
        } catch {
          throw new TestKitMisconfigured(`${where}: ${step} could not be reached`)
        }
      },
      /** A refusal's typed code, when its body has one — never the body itself. */
      codeOf: async (response: Response): Promise<string> => {
        const code = (await response.text().catch(() => '')).match(TEST_SIGN_IN_ERROR_CODE)?.[0]

        return code != null ? ` (${clean(code)})` : ''
      },
    }
  }

  /** The sign-in service's cookies, by name: sent only to its own origin, the only one the sign-in visits. */
  const jarOf = (identity: TestIdentity) => {
    const jar = new Map<string, string>()
    if (identity.cookie != null) jar.set(identity.cookie.name, identity.cookie.value)

    return {
      headers: (): Record<string, string> => jar.size > 0
        ? { cookie: [...jar].map(([name, value]) => `${name}=${value}`).join('; ') }
        : {},
      remember: (response: Response): void => {
        for (const line of response.headers.getSetCookie()) {
          const [pair = '', ...attributes] = line.split(';')
          const at = pair.indexOf('=')
          if (at < 1) continue
          const name = pair.slice(0, at).trim()
          const value = pair.slice(at + 1).trim()
          const expired = attributes.some(attribute => {
            const [key = '', raw = ''] = attribute.split('=')

            return key.trim().toLowerCase() === 'expires' && new Date(raw).getTime() <= Date.now()
          })
          if (expired || value === '') jar.delete(name)
          else jar.set(name, value)
        }
      },
      values: (): string[] => [...jar.values()],
    }
  }

  const post = async (url: string, body: unknown): Promise<Response> => await fetch(url, {
    method: 'POST', redirect: 'manual', body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', accept: 'application/json' },
  })

  /** The address `init` answers — a JSON string, or the string itself. */
  const addressOf = (text: string): string | null => {
    let value: unknown = text.trim()
    if (typeof value === 'string' && value.startsWith('"')) {
      try {
        value = JSON.parse(value)
      } catch {
        return null
      }
    }

    return typeof value === 'string' && originOf(value) != null ? value : null
  }

  /** The organization a token names — read, never verified (the app does); null when it names none or cannot be read. */
  const slugOf = (token: string | null): string | null => {
    if (token == null) return null
    try {
      const auth = makeEnvelopeModel<object>(token.split(' ')[1] ?? '', EnvelopeKind.Token).message() as { entitySlug?: unknown }

      return typeof auth.entitySlug === 'string' && auth.entitySlug !== '' ? auth.entitySlug : null
    } catch {
      return null
    }
  }

  const open: TestSessionHelper['open'] = async (app, identity) => {
    const fail = failuresOf(identity, app)
    const issuer = originOf(identity.issuer)
    if (issuer == null) {
      throw fail.unavailable('the sign-in identity names no sign-in service (issuer), so nothing tells the stack\'s own from the real one')
    }
    const api = app.apiUrl.replace(/\/+$/, '')

    // 1. The app's own `init`, with the entity its web sends: the address of the sign-in service's authorize.
    const init = await fail.reach('the app\'s sign-in init', async () => await post(`${api}${oidcProtocols.init.route.route.path}`, { entity: TEST_SIGN_IN_ENTITY }))
    if (!init.ok) throw fail.failed('the app\'s sign-in init', `answered ${init.status}${await fail.codeOf(init)}`)
    const authUrl = addressOf(await init.text())
    if (authUrl == null) throw fail.failed('the app\'s sign-in init', 'answered no sign-in address')
    const authorize = new URL(authUrl)
    if (authorize.origin !== issuer) {
      throw fail.unavailable(`the app signs in at ${authorize.origin}, not at the test stack's sign-in service (${issuer})`)
    }
    const redirect = authorize.searchParams.get('redirect_uri')
    const landing = originOf(redirect ?? undefined) != null ? placeOf(new URL(redirect!)) : null
    if (landing == null) throw fail.failed('the app\'s sign-in init', 'answered a sign-in address with no callback')
    fail.hide(authorize.searchParams.get('code_challenge'), authorize.searchParams.get('state'), authorize.searchParams.get('nonce'))

    // 2. The sign-in service: authorize and interaction, the persona chosen by its hint and cookie — never a page.
    const jar = jarOf(identity)
    fail.hide(...jar.values())
    const start = new URL(authorize)
    if (identity.loginHint != null) start.searchParams.set('login_hint', identity.loginHint)
    let url = start
    let callback: URL | null = null
    for (let hop = 0; hop < TEST_SIGN_IN_HOPS && callback == null; hop++) {
      if (placeOf(url) === landing) {
        callback = url
        break
      }
      if (url.origin !== issuer) throw fail.unavailable(`the sign-in service sent the sign-in on to ${url.origin}`)
      const response = await fail.reach('the sign-in service', async () => await fetch(url, { redirect: 'manual', headers: jar.headers() }))
      jar.remember(response)
      fail.hide(...jar.values())
      const location = response.headers.get('location')
      if (response.status < 300 || response.status >= 400 || location == null) {
        await response.body?.cancel().catch(() => undefined)
        throw fail.failed('the sign-in service', `answered ${response.status} without signing the persona in (its login hint or cookie was not taken)`)
      }
      url = new URL(location, url)
    }
    if (callback == null) throw fail.failed('the sign-in service', `redirected more than ${TEST_SIGN_IN_HOPS} times`)
    const params = Object.fromEntries(callback.searchParams)
    // The code and whatever else the callback carries is secret; only the refusal's code and the issuer are not.
    fail.hide(...Object.entries(params).filter(([name]) => name !== 'error' && name !== 'iss').map(([, value]) => value))
    const refused = callback.searchParams.get('error')
    if (refused != null) throw fail.failed('the sign-in service', `refused the sign-in: ${refused.replace(/[^\w.-]/g, '')}`)

    // 3. The app's own `process`: the callback's parameters and the address it started from, as its web sends them.
    const processed = await fail.reach('the app\'s sign-in process', async () => await post(`${api}${oidcProtocols.authenticate.route.route.path}`, { ...params, authUrl }))
    if (!processed.ok) throw fail.failed('the app\'s sign-in process', `answered ${processed.status}${await fail.codeOf(processed)}`)
    const answer = await processed.json().catch(() => null) as { token?: unknown } | null
    let token = typeof answer?.token === 'string' && answer.token !== '' ? answer.token : null
    if (token == null) throw fail.failed('the app\'s sign-in process', 'answered no token')
    fail.hide(token, ...token.split(' '))

    // The app's token: `<scheme> <envelope>`, its message the session's auth — read, never verified (the app does).
    let auth: { profileId?: unknown, userId?: unknown, entitySlug?: unknown }
    try {
      auth = makeEnvelopeModel<object>(token.split(' ')[1] ?? '', EnvelopeKind.Token).message() as typeof auth
    } catch {
      throw fail.failed('the app\'s sign-in process', 'answered a token it cannot read')
    }
    const profileId = typeof auth.profileId === 'string' && auth.profileId !== ''
      ? auth.profileId
      : typeof auth.userId === 'string' && auth.userId !== '' ? auth.userId : null
    if (profileId == null) throw fail.failed('the app\'s sign-in process', 'answered a token naming nobody')

    const organization = typeof auth.entitySlug === 'string' && auth.entitySlug !== '' ? auth.entitySlug : null

    return {
      persona: identity.persona,
      app: app.name,
      profileId,
      organization,
      // The token is the authority: an app's update of it (a switch, a refresh) may name another organization.
      acting: () => slugOf(token) ?? organization,
      token: () => token,
      adopt: next => { token = next == null || next === '' ? null : next },
    } satisfies TestSession
  }

  const move: TestSessionHelper['move'] = async (app, session, entitySlug) => {
    const where = `moving persona "${session.persona}" on app ${app.name} into organization "${entitySlug}"`
    const held = session.token()
    if (held == null) throw new TestKitMisconfigured(`${where}: the app has ended this session — sign in again`)
    const api = app.apiUrl.replace(/\/+$/, '')
    let response: Response
    try {
      response = await fetch(`${api}${oidcProtocols.organization.route.route.path}`, {
        method: 'POST', redirect: 'manual', body: JSON.stringify({ entitySlug }),
        headers: { 'content-type': 'application/json', accept: 'application/json', [AUTH_HEADER]: held },
      })
    } catch {
      throw new TestKitMisconfigured(`${where}: the app's organization switch could not be reached`)
    }
    if (!response.ok) {
      const code = (await response.text().catch(() => '')).match(TEST_SIGN_IN_ERROR_CODE)?.[0]
      throw new TestKitMisconfigured(`${where}: the app answered ${response.status}${code != null ? ` (${code.split(held).join(TEST_SIGN_IN_REDACTED)})` : ''}`
        + ' — the person belongs to no organization of that slug (name it by the `entitySlug` a call answered), or the app keeps no organizations')
    }
    const answer = await response.json().catch(() => null) as { token?: unknown } | null
    const token = typeof answer?.token === 'string' && answer.token !== '' ? answer.token : null
    if (token == null) throw new TestKitMisconfigured(`${where}: the app's organization switch answered no token`)
    session.adopt(token)
    if (session.acting() !== entitySlug) {
      throw new TestKitMisconfigured(`${where}: the app answered a session that does not act there`)
    }
  }

  const guard: TestSessionHelper['guard'] = (alias, session) =>
    createService<TestSessionGuard>(alias, {
      match: async () => session.token() != null,
      handle: async <T>() => undefined as T,
      authenticated: async () => session.token(),
      update: async token => { session.adopt(token) },
    }, service => async () => { service.initialized = true })

  return { open, move, guard }
}

export const testSessionHelper = createTestSessionHelper()
