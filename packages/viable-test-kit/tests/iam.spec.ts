import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DEFAULT_GUARD } from '@owlmeans/auth-common'
import { EnvelopeKind, makeEnvelopeModel } from '@owlmeans/basic-envelope'
import { contract, openProtocol, protocol, typed } from '@owlmeans/entrypoint'
import { configureLog, logConfig } from '@owlmeans/log'
import { route, RouteMethod } from '@owlmeans/route'
import { ProjectArea, TestLevel, appMapHelper } from '@owlmeans/viable-common'
import type { AppMap } from '@owlmeans/viable-common'
import type { TestKitEnv } from '../src/env/types.js'
import { TestKitMisconfigured, TestKitUnavailable } from '../src/errors.js'
import { TEST_IAM_ACCESS_ENV, TEST_IAM_KEEP } from '../src/iam/consts.js'
import type { TestIamGrant, TestIamMember, TestIamOrganization, TestIamOrganizationList } from '../src/iam/types.js'
import { makeTestKit } from '../src/kit.js'
import type { TestKit } from '../src/kit/types.js'
import { createRelayModel } from '../src/model/relay.js'
import type { PersonaSource, TestPersona } from '../src/personas/types.js'

/**
 * `kit.iam.through(owner)` on a loopback harness: an app api with the OIDC relying party's `init` and `process` and the
 * seed's people-and-access routes (`api.iam.*`, the template's declarations restated) over an in-memory organization,
 * and a sign-in service on another origin answering by `login_hint`. The kit calls only the app's routes, as the owner
 * signed in for real. Offline.
 */

const dir = mkdtempSync(join(tmpdir(), 'viable-test-kit-iam-'))
const CALLBACK = 'http://127.0.0.1:1/dispatcher'
const ORG = 'test-org'
const codes = new Map<string, string>()
const mode = { tenanted: true }
const calls: string[] = []
let iam: Server
let app: Server
let iamOrigin = ''
let apiUrl = ''
let level: ReturnType<typeof logConfig>['level']

/** The organization the app keeps for the test: its members by profile id, their grants. */
const state = {
  members: new Map<string, TestIamMember>(),
  grants: [] as TestIamGrant[],
  created: [] as string[],
}
const reset = (): void => {
  state.members = new Map([
    ['sub-owner', { profileId: 'sub-owner', email: 'owner@personas.test', owner: true }],
    ['sub-user', { profileId: 'sub-user', email: 'User@Personas.Test', owner: false }],
  ])
  state.grants = []
  state.created = []
}

// The seed's declarations (template `sources/common/src/iam.ts`), restated: the kit finds them by alias.
const base = openProtocol(route('api:iam', '/iam'), { guards: DEFAULT_GUARD })
interface OrganizationParams { entitySlug: string }
interface AccessChange { profileId: string, permission: string, resources?: string[] }
const iamTree = {
  base,
  mine: protocol(route('api:iam:mine', '/organizations', { parent: 'api:iam', method: RouteMethod.GET }), contract(typed<TestIamOrganizationList>())),
  members: protocol(
    route('api:iam:members', '/organizations/:entitySlug/members', { parent: 'api:iam', method: RouteMethod.GET }),
    contract.request({ params: typed<OrganizationParams>() }, typed<{ items: TestIamMember[], total: number }>()),
  ),
  invite: protocol(
    route('api:iam:invite', '/organizations/:entitySlug/members', { parent: 'api:iam', method: RouteMethod.POST }),
    contract.request({ params: typed<OrganizationParams>(), body: typed<{ email: string, name?: string, owner?: boolean }>() }, typed<TestIamMember>()),
  ),
  grant: protocol(
    route('api:iam:grant', '/organizations/:entitySlug/grants', { parent: 'api:iam', method: RouteMethod.POST }),
    contract.request({ params: typed<OrganizationParams>(), body: typed<AccessChange>() }, typed<TestIamGrant>()),
  ),
  revoke: protocol(
    route('api:iam:revoke', '/organizations/:entitySlug/grants/revoke', { parent: 'api:iam', method: RouteMethod.POST }),
    contract.request({ params: typed<OrganizationParams>(), body: typed<AccessChange>() }, typed<{ ok: boolean }>()),
  ),
  create: protocol(
    route('api:iam:create', '/organizations', { parent: 'api:iam', method: RouteMethod.POST }),
    contract.request({ body: typed<{ title: string }>() }, typed<TestIamOrganization>()),
  ),
}

const persona = (key: string): TestPersona => ({
  key, label: key, app: 'main', area: 'user', kind: ProjectArea.User, organization: 'probe', tenanted: true,
  permissions: [], signedIn: true, path: '/user',
})

const tokenOf = (who: string): string => `OIDC-WRAPPED-TOKEN ${makeEnvelopeModel<object>('oidc-wrapped-token')
  .send({ userId: `sub-${who}`, profileId: `sub-${who}`, entitySlug: ORG }, null).tokenize()}`
const whoOf = (req: IncomingMessage): string | null => {
  const auth = req.headers.authorization
  if (auth == null || !auth.startsWith('OIDC-WRAPPED-TOKEN ')) return null

  return (makeEnvelopeModel<object>(auth.split(' ')[1]!, EnvelopeKind.Token).message() as { profileId: string }).profileId
}

const bodyOf = async (req: IncomingMessage): Promise<Record<string, unknown>> => {
  let text = ''
  for await (const chunk of req) text += String(chunk)

  return text === '' ? {} : JSON.parse(text) as Record<string, unknown>
}
const json = (res: ServerResponse, status: number, value: unknown): void => {
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(value))
}

/** The seed's handlers, in miniature: the signed-in person's own organization, changed only by its owner. */
const iamRoute = async (req: IncomingMessage, res: ServerResponse, path: string): Promise<void> => {
  const who = whoOf(req)
  if (who == null) { json(res, 401, { type: 'AuthenFailed', message: 'auth:required' }); return }
  calls.push(`${req.method} ${path}`)
  const owner = state.members.get(who)?.owner === true
  const orgPath = `/api/iam/organizations/${ORG}`
  if (req.method === 'GET' && path === '/api/iam/organizations') {
    json(res, 200, { items: [{ entitySlug: ORG, owner, acting: true }], total: 1, tenanted: mode.tenanted } satisfies TestIamOrganizationList)
    return
  }
  if (req.method === 'POST' && path === '/api/iam/organizations') {
    const title = String((await bodyOf(req)).title)
    state.created.push(title)
    json(res, 201, { entitySlug: `org-${state.created.length}`, title, owner: true, acting: false } satisfies TestIamOrganization)
    return
  }
  if (!path.startsWith(orgPath)) { json(res, 404, { type: 'ResourceError', message: 'organization:not-found' }); return }
  if (req.method === 'GET' && path === `${orgPath}/members`) {
    json(res, 200, { items: [...state.members.values()], total: state.members.size })
    return
  }
  if (!owner) { json(res, 403, { type: 'AuthForbidden', message: 'iam:owner-only' }); return }
  const body = await bodyOf(req)
  if (req.method === 'POST' && path === `${orgPath}/members`) {
    const email = String(body.email)
    const known = [...state.members.values()].find(member => member.email?.toLowerCase() === email.toLowerCase())
    const member = known ?? { profileId: `sub-${email.split('@')[0]}`, email, owner: body.owner === true }
    state.members.set(member.profileId, member)
    json(res, 200, member)
    return
  }
  if (req.method === 'POST' && path === `${orgPath}/grants`) {
    const grant: TestIamGrant = {
      profileId: String(body.profileId), permission: String(body.permission),
      ...(Array.isArray(body.resources) ? { resources: body.resources as string[] } : {}), origin: 'direct',
    }
    state.grants.push(grant)
    json(res, 200, grant)
    return
  }
  if (req.method === 'POST' && path === `${orgPath}/grants/revoke`) {
    state.grants = state.grants.filter(grant => !(grant.profileId === body.profileId && grant.permission === body.permission))
    json(res, 200, { ok: true })
    return
  }
  json(res, 404, { type: 'ResourceError', message: 'route:not-found' })
}

const kitOf = (env: Partial<TestKitEnv>, personas: TestPersona[] = ['owner', 'user', 'newbie', 'ghost'].map(persona)): TestKit => makeTestKit({
  level: TestLevel.Integration,
  env: { level: TestLevel.Integration, apps: [{ name: 'main', webUrl: 'http://127.0.0.1:1', apiUrl }], chromiumArgs: [], missing: [], ...env },
  model: createRelayModel('', 'not used'),
  personas,
  protocols: iamTree,
})

const identitiesFile = (): string => {
  const path = join(dir, `identities-${Math.random().toString(36).slice(2)}.json`)
  writeFileSync(path, JSON.stringify(['owner', 'user', 'newbie'].map(key => ({
    persona: key, issuer: `${iamOrigin}/oidc`, loginHint: key, email: `${key}@personas.test`,
  }))))

  return path
}

beforeAll(async () => {
  level = logConfig().level
  configureLog({ level: 'silent' })
  iam = createServer((req, res) => {
    const url = new URL(req.url ?? '/', iamOrigin)
    const hint = url.searchParams.get('login_hint')
    if (url.pathname !== '/oidc/auth' || hint == null) { res.writeHead(404).end(); return }
    const code = `code-${hint}-${Math.random().toString(36).slice(2)}`
    codes.set(code, hint)
    res.writeHead(303, { location: `${url.searchParams.get('redirect_uri')}?code=${code}` }).end()
  })
  await new Promise<void>(resolve => { iam.listen(0, '127.0.0.1', resolve) })
  iamOrigin = `http://127.0.0.1:${(iam.address() as AddressInfo).port}`

  app = createServer((req, res) => {
    const path = new URL(req.url ?? '/', 'http://127.0.0.1').pathname
    void (async () => {
      if (path === '/api/authenticate/oidc/init') {
        await bodyOf(req)
        const authorize = new URL(`${iamOrigin}/oidc/auth`)
        authorize.searchParams.set('client_id', 'viable-test')
        authorize.searchParams.set('redirect_uri', CALLBACK)
        authorize.searchParams.set('response_type', 'code')
        json(res, 200, authorize.toString())
        return
      }
      if (path === '/api/authenticate/oidc/process') {
        const who = codes.get(String((await bodyOf(req)).code))
        if (who == null) { json(res, 401, { type: 'AuthenFailed', message: 'auth:code' }); return }
        json(res, 200, { token: tokenOf(who) })
        return
      }
      if (path.startsWith('/api/iam/')) { await iamRoute(req, res, path); return }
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

describe('viable-test-kit — kit.iam.through(owner)', () => {
  test('members, a persona by its e-mail (any case), grant and revoke through the seed\'s own routes', async () => {
    reset()
    const kit = kitOf({ identities: identitiesFile() })
    const people = kit.iam.through(await kit.api.signedIn('owner'))

    expect((await people.members()).map(member => member.profileId)).toEqual(['sub-owner', 'sub-user'])
    expect(await people.memberOf('user')).toMatchObject({ profileId: 'sub-user', owner: false })
    expect(await people.memberOf('newbie')).toBeNull()

    expect(await people.grant('user', 'order--edit', ['order-1'])).toEqual({
      profileId: 'sub-user', permission: 'order--edit', resources: ['order-1'], origin: 'direct',
    })
    expect(state.grants).toHaveLength(1)
    await people.revoke(kit.persona('user'), 'order--edit')
    expect(state.grants).toHaveLength(0)
    // Only the app's own routes were called — nothing past them.
    expect(calls.every(call => call.includes('/api/iam/'))).toBe(true)
  })

  test('add makes a persona a member by its identity\'s e-mail; twice answers the same member', async () => {
    reset()
    const kit = kitOf({ identities: identitiesFile() })
    const people = kit.iam.through(await kit.api.signedIn('owner'), iamTree)

    const added = await people.add('newbie', { owner: false })
    expect(added).toMatchObject({ email: 'newbie@personas.test', owner: false })
    expect(await people.add('newbie')).toEqual(added)
    expect((await people.memberOf('newbie'))?.profileId).toBe(added.profileId)
    expect((await people.grant('newbie', 'report--read')).profileId).toBe(added.profileId)
  })

  test('organization creates one where people work inside organizations, else TestKitUnavailable', async () => {
    reset()
    const kit = kitOf({ identities: identitiesFile() })
    const people = kit.iam.through(await kit.api.signedIn('owner'))
    expect(await people.organization('Second shop')).toMatchObject({ title: 'Second shop', owner: true })

    mode.tenanted = false
    try {
      await expect(people.organization('Third shop')).rejects.toBeInstanceOf(TestKitUnavailable)
      expect(state.created).toEqual(['Second shop'])
    } finally {
      mode.tenanted = true
    }
  })

  test('where nobody works in organizations the rights are the owner console\'s: the stack\'s sign-in service is asked, never the app', async () => {
    reset()
    const asked: unknown[] = []
    let answers: [number, unknown] = [200, { access: true }]
    const control = createServer((req, res) => {
      void bodyOf(req).then(body => { asked.push(body); json(res, ...answers) })
    })
    await new Promise<void>(resolve => { control.listen(0, '127.0.0.1', resolve) })
    const before = process.env[TEST_IAM_ACCESS_ENV]
    mode.tenanted = false
    try {
      const kit = kitOf({ identities: identitiesFile() })
      const owner = await kit.api.signedIn('owner')
      delete process.env[TEST_IAM_ACCESS_ENV]
      await expect(kit.iam.through(owner).revoke('user', 'order--create')).rejects.toBeInstanceOf(TestKitUnavailable)
      process.env[TEST_IAM_ACCESS_ENV] = `http://127.0.0.1:${(control.address() as AddressInfo).port}/access`

      await kit.iam.through(owner).revoke('user', 'order--create')
      answers = [200, { access: true, grant: { profileId: 'sub-user', permission: 'order--edit', resources: ['order-1'] } }]
      expect(await kit.iam.through(owner).grant('user', 'order--edit', ['order-1'])).toMatchObject({ permission: 'order--edit' })
      expect(asked).toEqual([
        { action: 'revoke', permission: 'order--create', email: 'user@personas.test' },
        { action: 'grant', permission: 'order--edit', resources: ['order-1'], email: 'user@personas.test' },
      ])
      expect(state.grants).toHaveLength(0)

      // Its refusal is the test's, by name; an answer that is no such change is none; only the owner is served.
      answers = [409, { error: 'permission:unknown:order--fly' }]
      await expect(kit.iam.through(owner).grant('user', 'order--fly')).rejects.toThrow(/did not grant "order--fly".*permission:unknown/)
      answers = [200, { reset: 3 }]
      await expect(kit.iam.through(owner).revoke('user', 'order--edit')).rejects.toBeInstanceOf(TestKitMisconfigured)
      const count = asked.length
      await expect(kit.iam.through(await kit.api.signedIn('user')).grant('user', 'order--edit')).rejects.toThrow(/does not own the product/)
      await expect(kit.iam.through(owner).grant('user', 'project--operator')).rejects.toBeInstanceOf(TestKitMisconfigured)
      expect(asked).toHaveLength(count)
    } finally {
      mode.tenanted = true
      if (before == null) delete process.env[TEST_IAM_ACCESS_ENV]
      else process.env[TEST_IAM_ACCESS_ENV] = before
      await new Promise<void>(resolve => { control.close(() => { resolve() }) })
    }
  })

  test('refusals: a platform permission, a non-member, a persona with no identity, a probe client, the app\'s own refusal', async () => {
    reset()
    const kit = kitOf({ identities: identitiesFile() })
    const people = kit.iam.through(await kit.api.signedIn('owner'))

    await expect(people.grant('user', 'viable--admin')).rejects.toThrow(/platform's own permission/)
    await expect(people.revoke('user', 'viable--operator')).rejects.toBeInstanceOf(TestKitMisconfigured)
    // The administrator's and the operators' markers are the platform's to give: refused before the app is asked.
    await expect(people.revoke('owner', 'project--admin')).rejects.toThrow(/no test grants or revokes it/)
    await expect(people.grant('user', 'project--operator')).rejects.toBeInstanceOf(TestKitMisconfigured)
    await expect(people.grant('newbie', 'order--edit')).rejects.toThrow(/is not a member/)
    await expect(people.memberOf('ghost')).rejects.toThrow(/no sign-in identity for persona "ghost"/)
    expect(() => kit.iam.through(kit.api.as('owner') as never)).toThrow(TestKitMisconfigured)
    expect(state.grants).toHaveLength(0)

    // The app decides what a person may change: a member who is no owner is refused by it.
    const asUser = kit.iam.through(await kit.api.signedIn('user'))
    await expect(asUser.grant('user', 'order--edit')).rejects.toThrow()
    expect(state.grants).toHaveLength(0)
  })

  test('the refusal of a marker names the personas this project declares, and nobody else (SPEC-ACDFW admin.C3)', async () => {
    reset()
    const kit = kitOf({ identities: identitiesFile() })
    const refusalOf = async (source: PersonaSource, permission = 'project--admin'): Promise<string> => {
      kit.usePersonas(source)
      const people = kit.iam.through(await kit.api.signedIn('owner'))

      return await people.revoke('owner', permission).then(() => 'taken', (error: Error) => error.message)
    }

    // Organizations: the owner of the other one is the person who owns an organization and administers nothing.
    expect(await refusalOf({ tenancy: { operators: false, users: true } }))
      .toEndWith('a person WITHOUT it is another persona: `user`, `other-org-member` (the owner of the other organization, who is not an administrator), `user-2`')
    // None: that person does not exist, and no author is sent to sign one in — whichever marker the test moves.
    for (const permission of ['project--admin', 'project--operator']) {
      expect(await refusalOf({}, permission)).toEndWith('a person WITHOUT it is another persona: `user`, `user-2`')
    }
    // Kinds of users of an area are named as they are declared.
    expect(await refusalOf({ audiences: { user: ['Reader', 'Editor'] } })).toEndWith('is another persona: `user-reader`, `user-editor`, `user-reader-2`, `user-editor-2`')
    // A project of administrators alone has nobody to name.
    const legacy = appMapHelper.legacy()
    const staff: AppMap = {
      areas: legacy.areas.filter(area => area.kind !== ProjectArea.User),
      apps: legacy.apps.map(each => ({ ...each, areas: each.areas.filter(area => area !== ProjectArea.User) })),
    }
    const alone = await refusalOf({ apps: staff })
    expect(alone).toContain('and this project declares none')
    expect(alone).not.toMatch(/`user`|other-org-member/)
    expect(state.grants).toHaveLength(0)
  })

  test('a tree the kit was not given is refused naming the alias', async () => {
    reset()
    const kit = makeTestKit({
      level: TestLevel.Integration,
      env: { level: TestLevel.Integration, apps: [{ name: 'main', webUrl: 'http://127.0.0.1:1', apiUrl }], chromiumArgs: [], missing: [], identities: identitiesFile() },
      model: createRelayModel('', 'not used'),
      personas: [persona('owner')],
    })
    // Signed in by a tree that lacks the seed's people routes: the surface names the alias it could not find.
    kit.api.use({ base })
    const owner = await kit.api.signedIn('owner')
    await expect(kit.iam.through(owner).members()).rejects.toThrow(/entrypoint api:iam:members is not in the protocols/)
  })

  test('without sign-in identities every member is TestKitUnavailable', async () => {
    reset()
    const kit = kitOf({})
    const fake = { persona: 'owner', profileId: 'sub-owner', app: 'main', organization: ORG } as never
    const people = kit.iam.through(fake)
    const calls = [
      async () => await people.members(), async () => await people.memberOf('user'), async () => await people.grant('user', 'x--y'),
      async () => { await people.revoke('user', 'x--y') }, async () => await people.add('user'), async () => await people.organization('X'),
    ]
    for (const call of calls) await expect(call()).rejects.toBeInstanceOf(TestKitUnavailable)
  })

  test('`keep` marks the process, so the stack\'s preload leaves the sign-in service as it is before each test', () => {
    const slot = globalThis as Record<symbol, unknown>
    const before = slot[TEST_IAM_KEEP]
    try {
      delete slot[TEST_IAM_KEEP]
      const kit = kitOf({})
      expect(slot[TEST_IAM_KEEP]).toBeUndefined()
      kit.iam.keep()
      expect(slot[TEST_IAM_KEEP]).toBe(true)
      // The name is the contract: the preload is another package's text and imports nothing of the kit's but itself.
      expect(TEST_IAM_KEEP).toBe(Symbol.for('@owlmeans/viable-test-kit:iam-keep'))
    } finally {
      if (before === undefined) delete slot[TEST_IAM_KEEP]
      else slot[TEST_IAM_KEEP] = before
    }
  })
})
