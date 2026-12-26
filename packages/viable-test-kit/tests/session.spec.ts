import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DEFAULT_GUARD, TOKEN_UPDATE } from '@owlmeans/auth-common'
import { EnvelopeKind, makeEnvelopeModel } from '@owlmeans/basic-envelope'
import { contract, openProtocol, protocol, typed } from '@owlmeans/entrypoint'
import { configureLog, logConfig } from '@owlmeans/log'
import { route } from '@owlmeans/route'
import { ProjectArea, TestLevel } from '@owlmeans/viable-common'
import type { TestKitEnv } from '../src/env/types.js'
import { TEST_SIGN_IN_ENTITY } from '../src/api/session/consts.js'
import { TestKitMisconfigured, TestKitUnavailable } from '../src/errors.js'
import { makeTestKit } from '../src/kit.js'
import type { TestKit } from '../src/kit/types.js'
import { createRelayModel } from '../src/model/relay.js'
import { probeHelper } from '../src/probe.js'
import type { TestPersona } from '../src/personas/types.js'

/**
 * `kit.api.signedIn` on a loopback harness: an app api with the OIDC relying party's `init` and `process`, and a sign-in
 * service on another origin that takes a persona by `login_hint` or its cookie and answers the app's callback with a
 * code. Offline.
 */

const dir = mkdtempSync(join(tmpdir(), 'viable-test-kit-session-'))
const CHALLENGE = 'challenge-0123456789abcdef'
const CALLBACK = 'http://127.0.0.1:1/dispatcher'
const PERSONA_COOKIE = 'test-iam-persona'
const codes = new Map<string, string>()
const seen = { entities: [] as unknown[], hints: [] as string[], cookieToApi: false, authUrls: [] as string[] }
const mode = { foreign: false, wander: false, refuse: false }
let iam: Server
let app: Server
let iamOrigin = ''
let apiUrl = ''
let level: ReturnType<typeof logConfig>['level']

const tokenOf = (persona: string, round: number, slug?: string): string => `OIDC-WRAPPED-TOKEN ${makeEnvelopeModel<object>('oidc-wrapped-token')
  .send({ userId: `sub-${persona}`, profileId: `sub-${persona}`, entitySlug: slug ?? (persona === 'stranger' ? 'test-other-org' : 'test-org'), round }, null)
  .tokenize()}`

/** The organizations a person belongs to beside the one they signed in to — what the app's switch accepts. */
const OWNED = new Map<string, string[]>([['user', ['north-workshop']]])

const cookiesOf = (req: IncomingMessage): Map<string, string> => new Map((req.headers.cookie ?? '').split(';')
  .map(part => part.trim().split('=') as [string, string]).filter(([name]) => name !== ''))

const bodyOf = async (req: IncomingMessage): Promise<Record<string, unknown>> => {
  let text = ''
  for await (const chunk of req) text += String(chunk)

  return text === '' ? {} : JSON.parse(text) as Record<string, unknown>
}

const json = (res: ServerResponse, status: number, value: unknown, headers: Record<string, string> = {}): void => {
  res.writeHead(status, { 'content-type': 'application/json', ...headers }).end(JSON.stringify(value))
}

interface Echo { auth: string | null }
const base = openProtocol(route('api:session-spec', '/spec'))
const tree = {
  base,
  whoami: protocol(route('api:session-spec:whoami', '/whoami', { parent: base }), contract(typed<Echo>()), { guards: DEFAULT_GUARD }),
  refresh: protocol(route('api:session-spec:refresh', '/refresh', { parent: base }), contract(typed<Echo>()), { guards: DEFAULT_GUARD }),
  ended: protocol(route('api:session-spec:ended', '/ended', { parent: base }), contract(typed<Echo>()), { guards: DEFAULT_GUARD }),
}

const persona = (key: string, extra: Partial<TestPersona> = {}): TestPersona => ({
  key, label: key, app: 'main', area: 'user', kind: ProjectArea.User, organization: 'probe', tenanted: true,
  permissions: [], signedIn: true, path: '/user', ...extra,
})
const PERSONAS = [persona('user'), persona('owner'), persona('stranger', { organization: 'probe-other' }),
  persona('guest', { signedIn: false, kind: ProjectArea.Guest }), persona('wanderer'), persona('nobody')]

const kitOf = (env: Partial<TestKitEnv>): TestKit => makeTestKit({
  level: TestLevel.Integration,
  env: { level: TestLevel.Integration, apps: [{ name: 'main', webUrl: 'http://127.0.0.1:1', apiUrl }], chromiumArgs: [], missing: [], ...env },
  model: createRelayModel('', 'not used'),
  personas: PERSONAS,
  protocols: tree,
})

beforeAll(async () => {
  level = logConfig().level
  configureLog({ level: 'silent' })
  iam = createServer((req, res) => {
    const url = new URL(req.url ?? '/', iamOrigin)
    const cookies = cookiesOf(req)
    if (url.pathname === '/oidc/auth') {
      const chosen = url.searchParams.get('login_hint') ?? cookies.get(PERSONA_COOKIE)
      if (url.searchParams.get('login_hint') != null) seen.hints.push(url.searchParams.get('login_hint')!)
      if (chosen == null) { res.writeHead(200, { 'content-type': 'text/html' }).end('<button>pick a persona</button>'); return }
      const uid = `uid-${chosen}`
      res.writeHead(303, { location: `/interaction/${uid}?redirect=${encodeURIComponent(url.searchParams.get('redirect_uri')!)}`, 'set-cookie': `_interaction=${uid}; path=/interaction; httponly` }).end()
      return
    }
    if (url.pathname.startsWith('/interaction/')) {
      const uid = url.pathname.slice('/interaction/'.length)
      if (cookies.get('_interaction') !== uid) { res.writeHead(400).end('no interaction'); return }
      const who = uid.slice('uid-'.length)
      if (who === 'wanderer') { res.writeHead(303, { location: 'http://127.0.0.1:9/elsewhere' }).end(); return }
      if (mode.refuse) { res.writeHead(303, { location: `${url.searchParams.get('redirect')}?error=access_denied` }).end(); return }
      const code = `code-${who}-${Math.random().toString(36).slice(2)}`
      codes.set(code, who)
      res.writeHead(303, { location: `${url.searchParams.get('redirect')}?code=${code}&iss=${encodeURIComponent(`${iamOrigin}/oidc`)}` }).end()
      return
    }
    res.writeHead(404).end()
  })
  await new Promise<void>(resolve => { iam.listen(0, '127.0.0.1', resolve) })
  iamOrigin = `http://127.0.0.1:${(iam.address() as AddressInfo).port}`

  app = createServer((req, res) => {
    if (req.headers.cookie != null) seen.cookieToApi = true
    const path = new URL(req.url ?? '/', 'http://127.0.0.1').pathname
    void (async () => {
      if (path === '/api/authenticate/oidc/init') {
        seen.entities.push((await bodyOf(req)).entity)
        const authorize = new URL(`${mode.foreign ? 'http://127.0.0.1:9' : iamOrigin}/oidc/auth`)
        authorize.searchParams.set('client_id', 'viable-test')
        authorize.searchParams.set('redirect_uri', CALLBACK)
        authorize.searchParams.set('code_challenge', CHALLENGE)
        authorize.searchParams.set('response_type', 'code')
        seen.authUrls.push(authorize.toString())
        json(res, 200, authorize.toString())
        return
      }
      if (path === '/api/authenticate/oidc/process') {
        const body = await bodyOf(req)
        const who = codes.get(String(body.code))
        // A refusal that echoes what it was sent, as a careless server might: the kit must not print it.
        if (who == null || body.authUrl !== seen.authUrls.at(-1) || body.iss !== `${iamOrigin}/oidc`) {
          json(res, 401, { type: 'AuthenFailed', message: `auth:code:${String(body.code)}` })
          return
        }
        codes.delete(String(body.code))
        json(res, 200, { token: tokenOf(who, 1) })
        return
      }
      const auth = req.headers.authorization ?? null
      if (path === '/api/authenticate/oidc/organization') {
        // The app's own switch: the session's person must belong to the organization named; the token is re-signed.
        const who = auth == null ? null : String((makeEnvelopeModel<object>(auth.split(' ')[1]!, EnvelopeKind.Token).message() as { userId: string }).userId).slice(4)
        const slug = String((await bodyOf(req)).entitySlug)
        if (who == null) { json(res, 401, { type: 'AuthenFailed', message: 'auth:authen:failed' }); return }
        if (slug !== 'test-org' && !(OWNED.get(who) ?? []).includes(slug)) { json(res, 403, { type: 'AuthForbidden', message: 'auth:organization' }); return }
        json(res, 200, { token: tokenOf(who, 3, slug) })
        return
      }
      if (path === '/api/spec/whoami') { json(res, 200, { auth } satisfies Echo); return }
      if (path === '/api/spec/refresh') {
        const who = auth == null ? 'nobody' : String((makeEnvelopeModel<object>(auth.split(' ')[1]!, EnvelopeKind.Token).message() as { userId: string }).userId).slice(4)
        json(res, 200, { auth } satisfies Echo, { [TOKEN_UPDATE]: tokenOf(who, 2) })
        return
      }
      if (path === '/api/spec/ended') { json(res, 401, { type: 'AuthenFailed', message: 'auth:session:ended' }); return }
      res.writeHead(404).end()
    })().catch(() => { res.writeHead(500).end() })
  })
  await new Promise<void>(resolve => { app.listen(0, '127.0.0.1', resolve) })
  apiUrl = `http://127.0.0.1:${(app.address() as AddressInfo).port}/api`
})

afterAll(async () => {
  configureLog({ level })
  await new Promise<void>(resolve => { iam.close(() => { resolve() }) })
  await new Promise<void>(resolve => { app.close(() => { resolve() }) })
  rmSync(dir, { recursive: true, force: true })
})

const identitiesFile = (entries: unknown[]): string => {
  const path = join(dir, `identities-${Math.random().toString(36).slice(2)}.json`)
  writeFileSync(path, JSON.stringify(entries))

  return path
}
const identityOf = (key: string, extra: Record<string, unknown> = {}) => ({ persona: key, issuer: `${iamOrigin}/oidc`, loginHint: key, ...extra })

describe('viable-test-kit — kit.api.signedIn', () => {
  test('a session on the persona\'s own app refuses an endpoint only another app serves, naming the sign-in that reaches it', async () => {
    const deskBase = openProtocol(route('api:session-spec:desk', '/desk'))
    const desk = { deskBase, queue: protocol(route('api:session-spec:desk:queue', '/queue', { parent: deskBase }), contract(typed<Echo>()), { guards: DEFAULT_GUARD }) }
    const kit = makeTestKit({
      level: TestLevel.Integration,
      env: {
        level: TestLevel.Integration, chromiumArgs: [], missing: [], identities: identitiesFile([identityOf('user')]),
        apps: [{ name: 'main', webUrl: 'http://127.0.0.1:1', apiUrl }, { name: 'desk', webUrl: 'http://127.0.0.1:1/desk', apiUrl }],
      },
      model: createRelayModel('', 'not used'),
      personas: PERSONAS,
    })
    kit.api.use(tree, 'main')
    kit.api.use(desk, 'desk')

    const user = await kit.api.signedIn('user')
    expect(user.app).toBe('main')
    // Its own app's endpoint is answered; the other app's is refused before any request leaves.
    expect((await user.call(tree.whoami)).auth).toStartWith('OIDC-WRAPPED-TOKEN ')
    const refused = await user.call(desk.queue).then(() => null, (error: Error) => error)
    expect(refused).toBeInstanceOf(TestKitMisconfigured)
    expect(refused?.message).toBe('viable-test-kit: persona "user" is signed in to app main — its own, kit.api.signedIn was given no app — and'
      + ' api:session-spec:desk:queue is served by app desk: sign in there, kit.api.signedIn(\'user\', { app: \'desk\' })')

    // Named by the test, the app is the test's own choice: the call is the app's own to answer, as before.
    const pinned = await kit.api.signedIn('user', { app: 'main' })
    await expect(pinned.call(desk.queue)).rejects.toThrow(
      'entrypoint api:session-spec:desk:queue is not in the protocols the kit was given for app main (kit.api.use(...)); registered for app desk',
    )
  })

  test('signs a persona in through the app\'s own init and process: its calls carry the app\'s token', async () => {
    const kit = kitOf({ identities: identitiesFile([identityOf('user'), identityOf('stranger')]) })
    const user = await kit.api.signedIn('user')

    expect(seen.entities.at(-1)).toBe(TEST_SIGN_IN_ENTITY)
    expect(seen.hints.at(-1)).toBe('user')
    expect(user).toMatchObject({ persona: 'user', app: 'main', profileId: 'sub-user', organization: 'test-org', visitKey: null })
    // The stack's sign-in service holds the persona's organization under the probe's key for it.
    expect(user.organizationKey).toBe(probeHelper.organizationKeyOf('probe'))
    const echo = await user.call(tree.whoami)
    expect(echo.auth).toStartWith('OIDC-WRAPPED-TOKEN ')
    expect((makeEnvelopeModel<object>(echo.auth!.split(' ')[1]!, EnvelopeKind.Token).message() as { profileId: string }).profileId).toBe('sub-user')

    const stranger = await kit.api.signedIn('stranger')
    expect(stranger).toMatchObject({ profileId: 'sub-stranger', organization: 'test-other-org', organizationKey: probeHelper.organizationKeyOf('probe-other') })
    // The sign-in service's cookies never reach the app's api.
    expect(seen.cookieToApi).toBe(false)
  })

  /**
   * SPEC-F5RZU F1.C3: "creates an organization, signs in to act in it, creates a project there" had no test a kit
   * client could write — a session acted only where it signed in. The switch is the app's own endpoint, the one the
   * header's organization switch calls in a browser.
   */
  test('moves the session into another organization of the person through the app\'s own switch', async () => {
    const kit = kitOf({ identities: identitiesFile([identityOf('user'), identityOf('owner')]) })
    const user = await kit.api.signedIn('user')
    expect(user.organization).toBe('test-org')

    const moved = await user.actIn('north-workshop')
    expect(moved).toMatchObject({ persona: 'user', app: 'main', profileId: 'sub-user', organization: 'north-workshop', organizationKey: null })
    // One session: the token every client of this sign-in presents names the organization it acts in now.
    for (const client of [moved, user]) {
      const sent = (await client.call(tree.whoami)).auth!
      expect((makeEnvelopeModel<object>(sent.split(' ')[1]!, EnvelopeKind.Token).message() as { entitySlug: string }).entitySlug).toBe('north-workshop')
    }

    // Back where it signed in, the organization has the key the stack's sign-in service holds it under again.
    const back = await moved.actIn('test-org')
    expect(back).toMatchObject({ organization: 'test-org', organizationKey: probeHelper.organizationKeyOf('probe') })
  })

  test('a switch the app refuses names the organization and the app\'s code, never the token', async () => {
    const kit = kitOf({ identities: identitiesFile([identityOf('owner')]) })
    const owner = await kit.api.signedIn('owner')
    const held = (await owner.call(tree.whoami)).auth!

    const refused = await owner.actIn('north-workshop').then(() => null, (error: Error) => error)
    expect(refused).toBeInstanceOf(TestKitMisconfigured)
    expect(refused?.message).toContain('moving persona "owner" on app main into organization "north-workshop": the app answered 403 (auth:organization)')
    expect(refused?.message).toContain('belongs to no organization of that slug')
    expect(refused?.message).not.toContain(held.split(' ')[1]!)
    // A refused switch leaves the session where it was.
    expect((await owner.call(tree.whoami)).auth).toBe(held)
    expect(owner.organization).toBe('test-org')
  })

  test('takes the persona by its cookie alone, and adopts the app\'s token updates', async () => {
    const kit = kitOf({ identities: identitiesFile([{ persona: 'owner', issuer: `${iamOrigin}/oidc`, cookie: { name: PERSONA_COOKIE, value: 'owner' } }]) })
    const hints = seen.hints.length
    const owner = await kit.api.signedIn('owner')
    expect(seen.hints.length).toBe(hints)

    const first = await owner.call(tree.refresh)
    const second = await owner.call(tree.whoami)
    expect(second.auth).not.toBe(first.auth)
    expect((makeEnvelopeModel<object>(second.auth!.split(' ')[1]!, EnvelopeKind.Token).message() as { round: number }).round).toBe(2)

    // A token the app refuses ends the session, as in a browser: the next call goes signed out.
    await expect(owner.call(tree.ended)).rejects.toThrow()
    expect((await owner.call(tree.whoami)).auth).toBeNull()
  })

  test('unavailable where the run hands out no identities, or the app signs in elsewhere than the stack\'s service', async () => {
    const saved = process.env.VIABLE_TEST_IDENTITIES
    delete process.env.VIABLE_TEST_IDENTITIES
    try {
      const none = kitOf({})
      await expect(none.api.signedIn('user')).rejects.toBeInstanceOf(TestKitUnavailable)
      await expect(none.api.signedIn('user')).rejects.toThrow(/VIABLE_TEST_IDENTITIES/)
    } finally {
      if (saved != null) process.env.VIABLE_TEST_IDENTITIES = saved
    }

    const kit = kitOf({ identities: identitiesFile([identityOf('user'), identityOf('wanderer'), { persona: 'nobody', loginHint: 'nobody' }]) })
    // An identity naming no issuer: nothing tells the stack's service from a real one.
    await expect(kit.api.signedIn('nobody')).rejects.toBeInstanceOf(TestKitUnavailable)
    // A sign-in service that sends the sign-in to another origin is left there.
    await expect(kit.api.signedIn('wanderer')).rejects.toBeInstanceOf(TestKitUnavailable)

    mode.foreign = true
    try {
      const hints = seen.hints.length
      const refused = await kit.api.signedIn('user').catch((error: unknown) => error)
      expect(refused).toBeInstanceOf(TestKitUnavailable)
      expect(String((refused as Error).message)).toContain('http://127.0.0.1:9')
      // The foreign address is never visited.
      expect(seen.hints.length).toBe(hints)
    } finally {
      mode.foreign = false
    }
  })

  test('misconfigured for a guest persona or one with no identity; a failed step never prints a code, a token or a cookie', async () => {
    const kit = kitOf({ identities: identitiesFile([identityOf('user', { cookie: { name: PERSONA_COOKIE, value: 'cookie-value-secret' } })]) })
    await expect(kit.api.signedIn('guest')).rejects.toBeInstanceOf(TestKitMisconfigured)
    await expect(kit.api.signedIn('owner')).rejects.toBeInstanceOf(TestKitMisconfigured)

    mode.refuse = true
    try {
      const refused = await kit.api.signedIn('user').catch((error: unknown) => error) as Error
      expect(refused).toBeInstanceOf(TestKitMisconfigured)
      expect(refused.message).toContain('access_denied')
      expect(refused.message).not.toContain('cookie-value-secret')
      expect(refused.message).not.toContain(CHALLENGE)
    } finally {
      mode.refuse = false
    }

    // The app refuses the code and echoes it back: the message names the step and the status, the code blanked out.
    const original = codes.set.bind(codes)
    const sent: string[] = []
    codes.set = (code: string, who: string) => { sent.push(code); return original(`${code}-other`, who) }
    try {
      const failed = await kit.api.signedIn('user').catch((error: unknown) => error) as Error
      expect(failed).toBeInstanceOf(TestKitMisconfigured)
      expect(failed.message).toContain('process')
      expect(failed.message).toContain('401')
      expect(failed.message).toContain('auth:code:[redacted]')
      for (const code of sent) expect(failed.message).not.toContain(code)
      expect(failed.message).not.toContain('cookie-value-secret')
      expect(failed.cause).toBeUndefined()
    } finally {
      codes.set = original
    }
  })

  test('a step it cannot reach names the step, never the address it tried', async () => {
    const down = makeTestKit({
      level: TestLevel.Integration,
      env: { level: TestLevel.Integration, apps: [{ name: 'main', webUrl: 'http://127.0.0.1:1', apiUrl: 'http://127.0.0.1:1/api' }], chromiumArgs: [], missing: [],
        identities: identitiesFile([identityOf('user')]) },
      model: createRelayModel('', 'not used'), personas: PERSONAS, protocols: tree,
    })
    const failed = await down.api.signedIn('user').catch((error: unknown) => error) as Error
    expect(failed).toBeInstanceOf(TestKitMisconfigured)
    expect(failed.message).toContain('could not be reached')
    expect(failed.message).not.toContain('127.0.0.1:1')
    expect(failed.cause).toBeUndefined()
  })
})
