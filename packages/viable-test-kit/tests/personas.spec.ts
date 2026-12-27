import { afterAll, describe, expect, test } from 'bun:test'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  ADMIN_PERMISSION, appMapHelper, OPERATOR_PERMISSION, ProjectArea, projectStructureHelper, TEST_IAM_PERSONA_COOKIE, TestLevel,
} from '@owlmeans/viable-common'
import type { AppMap } from '@owlmeans/viable-common'
import { testIdentitiesHelper } from '../src/browser/identities.js'
import { TestKitMisconfigured } from '../src/errors.js'
import { makeTestKit } from '../src/kit.js'
import { personaHelper } from '../src/personas.js'
import { PERSONA_SOURCE_DIR, PERSONA_SOURCE_FILE, PERSONA_TENANCY_ENV } from '../src/personas/consts.js'
import type { PersonaSource } from '../src/personas/types.js'
import { createRelayModel } from '../src/model/relay.js'
import { probeHelper } from '../src/probe.js'

/** Personas derived from the app map, areas, tenancy and audiences, and the sign-in identities file. Offline. */

const dir = mkdtempSync(join(tmpdir(), 'viable-test-kit-personas-'))
afterAll(() => { rmSync(dir, { recursive: true, force: true }) })

/** The default split plus a custom, tenanted operator area in the back-office app. */
const splitMap = (): AppMap => {
  const map = appMapHelper.defaultFor(['guest', 'user', 'admin', 'operator'])
  map.areas.push({ key: 'dispatch', kind: ProjectArea.Operator, segment: 'dispatch', marker: appMapHelper.markerOf('dispatch'), tenanted: true })
  map.apps.find(app => app.name === 'admin')!.areas.push('dispatch')

  return map
}

describe('viable-test-kit — personas', () => {
  test('the legacy map: the owner, one persona per signed-in area, a second ordinary person, the guest', () => {
    const personas = personaHelper.derive()

    expect(personas.map(persona => persona.key)).toEqual(['owner', 'user', 'admin', 'operator', 'user-2', 'guest'])
    expect(personas.map(persona => persona.path)).toEqual(['/admin', '/frontoffice', '/admin', '/backoffice', '/frontoffice', '/'])
    expect(personaHelper.find(personas, 'owner').permissions).toEqual([ADMIN_PERMISSION])
    expect(personaHelper.find(personas, 'user').permissions).toEqual([])
    expect(personaHelper.find(personas, 'operator').permissions).toEqual([OPERATOR_PERMISSION])
    expect(personaHelper.find(personas, 'guest')).toMatchObject({ signedIn: false, kind: ProjectArea.Guest, organization: 'probe' })
    // The non-throwing lookup the browser and API parts share: by key, or the persona itself.
    expect(personaHelper.lookup(personas, 'user')).toBe(personaHelper.find(personas, 'user'))
    expect(personaHelper.lookup(personas, 'nobody')).toBeNull()
    expect(personaHelper.lookup(personas, personas[0]!)).toBe(personas[0]!)
    expect(personas.every(persona => persona.app === 'main' && !persona.tenanted)).toBe(true)
  })

  test('a split map: each area\'s home app, a custom area\'s marker, the other organization\'s member', () => {
    const map = splitMap()
    expect(appMapHelper.validate(map)).toEqual([])
    const personas = personaHelper.derive({ apps: map, tenancy: { operators: true, users: false } })

    expect(personas.map(persona => persona.key)).toEqual(['owner', 'user', 'admin', 'operator', 'dispatch', 'other-org-member', 'user-2', 'guest'])
    expect(personaHelper.find(personas, 'admin')).toMatchObject({ app: 'admin', path: '/admin' })
    expect(personaHelper.find(personas, 'dispatch')).toMatchObject({
      app: 'admin', kind: ProjectArea.Operator, permissions: ['project--dispatch'], tenanted: true,
      path: appMapHelper.areaUrlOf(map, 'dispatch'),
    })
    expect(personaHelper.find(personas, 'dispatch').label).toContain('(admin)')
    expect(personaHelper.find(personas, 'user').tenanted).toBe(false)
    expect(personaHelper.find(personas, 'other-org-member')).toMatchObject({
      organization: 'probe-other', area: 'operator', permissions: [OPERATOR_PERMISSION], signedIn: true,
    })
    // Each persona carries its organization's key, as the test api derives it.
    expect(personaHelper.find(personas, 'other-org-member').organizationKey).toBe('probekeyca6ad79aa8999c54')
    expect(personas.filter(persona => persona.key !== 'other-org-member').every(persona => persona.organizationKey === 'probekeyba9c736f19e7f60b'))
      .toBe(true)
  })

  test('audiences give one persona each, with the extra permissions of the area and of the audience', () => {
    const personas = personaHelper.derive({
      audiences: { user: ['Customers', 'Store managers'] },
      permissions: { user: ['order--list'], 'user/Store managers': ['store--edit'] },
    })

    expect(personas.map(persona => persona.key)).toEqual([
      'owner', 'user-customers', 'user-store-managers', 'admin', 'operator', 'user-customers-2', 'user-store-managers-2', 'guest',
    ])
    expect(personaHelper.find(personas, 'user-customers')).toMatchObject({ audience: 'Customers', permissions: ['order--list'] })
    expect(personaHelper.find(personas, 'user-store-managers').permissions).toEqual(['order--list', 'store--edit'])
  })

  test('a second person of every area of ordinary people: everything of the first one, another identity', () => {
    const map = splitMap()
    const personas = personaHelper.derive({
      apps: map, tenancy: { operators: true, users: true },
      audiences: { user: ['Buyers', 'Sellers'], dispatch: ['Drivers'] }, permissions: { user: ['order--list'], 'user/Sellers': ['store--edit'] },
    })
    const peers = personas.filter(persona => persona.peerOf != null)

    // Areas of kind `user` alone, one per kind of user: no second administrator, operator, owner, guest or outsider.
    expect(peers.map(persona => [persona.key, persona.peerOf])).toEqual([['user-buyers-2', 'user-buyers'], ['user-sellers-2', 'user-sellers']])
    for (const peer of peers) {
      const first = personaHelper.find(personas, peer.peerOf!)
      expect(peer).toEqual({ ...first, key: `${first.key}-2`, label: `${first.label} — a second person`, peerOf: first.key })
      expect(first).toMatchObject({ kind: ProjectArea.User, tenanted: true, organization: 'probe', signedIn: true })
      expect(first.peerOf).toBeUndefined()
      expect(probeHelper.profileIdOf(peer.key)).not.toBe(probeHelper.profileIdOf(first.key))
    }
    expect(personaHelper.find(personas, 'user-sellers-2').permissions).toEqual(['order--list', 'store--edit'])
    // The other organization's member is taken from a first person, and is nobody's second.
    expect(personaHelper.find(personas, 'other-org-member')).toMatchObject({ area: 'user', audience: 'Buyers' })
    expect(personaHelper.find(personas, 'other-org-member').peerOf).toBeUndefined()
  })

  test('a second person never takes the key an area of the project has by itself', () => {
    const map = appMapHelper.legacy()
    const user = map.areas.find(area => area.key === ProjectArea.User)!
    map.areas.push({ ...user, key: 'user-2', segment: 'user-2' })
    map.apps[0]!.areas.push('user-2')
    const personas = personaHelper.derive({ apps: map })

    expect(personaHelper.find(personas, 'user-2')).toMatchObject({ area: 'user-2' })
    expect(personaHelper.find(personas, 'user-2').peerOf).toBeUndefined()
    expect(personas.filter(persona => persona.peerOf != null).map(persona => [persona.key, persona.peerOf, persona.area]))
      .toEqual([['user-2-2', 'user', 'user'], ['user-2-2-2', 'user-2', 'user-2']])
  })

  test('a structure: its pairs only — the static site part gets no persona', () => {
    const structure = projectStructureHelper.withSite(projectStructureHelper.defaultFor(['guest', 'user', 'admin']), true)
    expect(projectStructureHelper.siteOf(structure)).not.toBeNull()
    const personas = personaHelper.derive({ structure })

    expect(new Set(personas.map(persona => persona.app))).toEqual(new Set(['main', 'admin']))
    expect(personas.map(persona => persona.key)).toEqual(['owner', 'user', 'admin', 'user-2', 'guest'])
    expect(personaHelper.find(personas, 'guest').path).toBe(appMapHelper.areaUrlOf(projectStructureHelper.appMapOf(structure), 'guest'))
  })

  test('a persona source read from JSON', () => {
    const source = personaHelper.parse(JSON.stringify({
      apps: splitMap(), tenancy: { users: true }, audiences: { user: ['Buyers'] },
    }))

    expect(source.tenancy).toEqual({ operators: false, users: true })
    expect(personaHelper.derive(source).map(persona => persona.key)).toContain('user-buyers')
    expect(() => personaHelper.parse('[]')).toThrow(TestKitMisconfigured)
    expect(() => personaHelper.parse('{"audiences":{"user":"Buyers"}}')).toThrow(/list of strings/)
    expect(() => personaHelper.find([], 'nobody')).toThrow(TestKitMisconfigured)
  })
})

describe('viable-test-kit — sign-in identities', () => {
  test('reads a list or { identities }, tolerating key and login_hint, skipping what is no identity', () => {
    const path = join(dir, 'identities.json')
    writeFileSync(path, JSON.stringify({
      identities: [
        { key: 'owner', label: 'Owner', login_hint: 'owner', issuer: 'http://127.0.0.1:4100' },
        { persona: 'user', cookie: { name: TEST_IAM_PERSONA_COOKIE, value: 'user', url: 'http://127.0.0.1:4100' } },
        { nope: true },
      ],
    }))

    expect(testIdentitiesHelper.read(path)).toEqual([
      { persona: 'owner', label: 'Owner', issuer: 'http://127.0.0.1:4100', loginHint: 'owner' },
      { persona: 'user', cookie: { name: TEST_IAM_PERSONA_COOKIE, value: 'user', url: 'http://127.0.0.1:4100' } },
    ])
    writeFileSync(join(dir, 'list.json'), JSON.stringify([{ persona: 'admin' }]))
    expect(testIdentitiesHelper.read(join(dir, 'list.json'))).toEqual([{ persona: 'admin' }])
    writeFileSync(join(dir, 'bad.json'), '{')
    expect(() => testIdentitiesHelper.read(join(dir, 'bad.json'))).toThrow(TestKitMisconfigured)

    // An IAM mock's older file: no singular cookie, the browser library's list — the issuer host's entry is taken.
    const cookie = (domain: string) => ({ name: TEST_IAM_PERSONA_COOKIE, value: 'bob', domain, path: '/', expires: -1, httpOnly: false, secure: false, sameSite: 'Lax' })
    writeFileSync(join(dir, 'older.json'), JSON.stringify([
      { persona: 'bob', issuer: 'http://localhost:4200/oidc', loginHint: 'bob', cookies: [cookie('127.0.0.1'), cookie('localhost')] },
      { persona: 'eve', cookies: [cookie('127.0.0.1')] },
    ]))
    expect(testIdentitiesHelper.read(join(dir, 'older.json'))).toEqual([
      { persona: 'bob', issuer: 'http://localhost:4200/oidc', loginHint: 'bob', cookie: { name: TEST_IAM_PERSONA_COOKIE, value: 'bob', domain: 'localhost', path: '/' } },
      { persona: 'eve', cookie: { name: TEST_IAM_PERSONA_COOKIE, value: 'bob', domain: '127.0.0.1', path: '/' } },
    ])
  })

  test('the kit reads the identities file its environment names', () => {
    const path = join(dir, 'kit-identities.json')
    writeFileSync(path, JSON.stringify([{ persona: 'owner', loginHint: 'owner' }]))
    const kit = makeTestKit({
      level: TestLevel.E2e,
      env: { level: TestLevel.E2e, apps: [], identities: path, chromiumArgs: [], missing: [] },
      model: createRelayModel('', 'not used'),
    })

    expect(kit.browser.identities()).toEqual([{ persona: 'owner', loginHint: 'owner' }])
    expect(kit.persona('owner').permissions).toEqual([ADMIN_PERMISSION])
    expect(kit.usePersonas({ tenancy: { operators: false, users: true } }).map(persona => persona.key)).toContain('other-org-member')
  })
})

/**
 * The reader the template's `tests/kit/personas.ts` carries inline (`viable-agent/packages/template`), with its file
 * and environment made parameters — what `personaHelper.read` must answer the same as, `viable--*` names aside.
 */
const templateReader = (file: string, env: Record<string, string | undefined>): PersonaSource => {
  const source = existsSync(file) ? personaHelper.parse(readFileSync(file, 'utf8')) : {}
  if (source.tenancy != null) return source
  const flags = (env[PERSONA_TENANCY_ENV] ?? '').split(/[\s,]+/)
  const tenancy = { users: flags.includes('users'), operators: flags.includes('operators') }
  return tenancy.users || tenancy.operators ? { ...source, tenancy } : source
}

describe('viable-test-kit — the tree\'s persona source', () => {
  const treeOf = (source?: object): string => {
    const tree = mkdtempSync(join(dir, 'tree-'))
    mkdirSync(join(tree, PERSONA_SOURCE_DIR), { recursive: true })
    if (source != null) writeFileSync(join(tree, PERSONA_SOURCE_DIR, PERSONA_SOURCE_FILE), JSON.stringify(source))

    return tree
  }

  test('reads personas.json and IAM_TENANCY as the template\'s reader does', () => {
    const tree = treeOf({ apps: splitMap(), audiences: { user: ['Buyers'] }, permissions: { user: ['order--list'] } })
    const env = { [PERSONA_TENANCY_ENV]: 'users, operators' }
    const read = personaHelper.read(join(tree, PERSONA_SOURCE_DIR), env)

    expect(read).toEqual(templateReader(join(tree, PERSONA_SOURCE_DIR, PERSONA_SOURCE_FILE), env))
    expect(read.tenancy).toEqual({ users: true, operators: true })
    expect(personaHelper.derive(read)).toEqual(personaHelper.derive(templateReader(join(tree, PERSONA_SOURCE_DIR, PERSONA_SOURCE_FILE), env)))
    expect(personaHelper.derive(read).map(persona => persona.key)).toContain('other-org-member')
    // The file's own tenancy wins over the variable.
    const own = treeOf({ tenancy: { users: false, operators: true } })
    expect(personaHelper.read(join(own, PERSONA_SOURCE_DIR), env).tenancy).toEqual({ users: false, operators: true })
  })

  test('no file reads as {} plus the tenancy of the variable; relative to the cwd by default', () => {
    const tree = treeOf()
    expect(personaHelper.read(join(tree, PERSONA_SOURCE_DIR), {})).toEqual({})
    expect(personaHelper.read(join(tree, PERSONA_SOURCE_DIR), { [PERSONA_TENANCY_ENV]: 'users' }))
      .toEqual({ tenancy: { users: true, operators: false } })

    const filled = treeOf({ audiences: { user: ['Buyers'] } })
    const cwd = process.cwd()
    process.chdir(filled)
    try {
      expect(personaHelper.read(undefined, {})).toEqual({ audiences: { user: ['Buyers'] } })
    } finally {
      process.chdir(cwd)
    }
  })

  test('drops every viable--* permission name — the platform\'s own', () => {
    const source = {
      permissions: { user: ['order--list', 'viable--admin'], 'user/Store managers': ['viable--operator', 'store--edit'], admin: ['viable--operator-destructive-action'] },
    }
    const tree = treeOf(source)
    const read = personaHelper.read(join(tree, PERSONA_SOURCE_DIR), {})

    expect(read.permissions).toEqual({ user: ['order--list'], 'user/Store managers': ['store--edit'], admin: [] })
    const template = templateReader(join(tree, PERSONA_SOURCE_DIR, PERSONA_SOURCE_FILE), {})
    expect(template.permissions?.user).toContain('viable--admin')
    expect(personaHelper.derive(read).every(persona => persona.permissions.every(name => !name.startsWith('viable--')))).toBe(true)
  })

  test('a malformed file is refused naming what is wrong', () => {
    const tree = treeOf()
    writeFileSync(join(tree, PERSONA_SOURCE_DIR, PERSONA_SOURCE_FILE), '{ not json')
    expect(() => personaHelper.read(join(tree, PERSONA_SOURCE_DIR), {})).toThrow(TestKitMisconfigured)
  })
})
