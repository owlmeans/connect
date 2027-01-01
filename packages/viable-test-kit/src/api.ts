import { randomBytes } from 'node:crypto'
import { authMiddleware, DEFAULT_GUARD } from '@owlmeans/auth-common'
import { makeClientContext } from '@owlmeans/client-context'
import type { ClientConfig, ClientContext } from '@owlmeans/client-context'
import { bind } from '@owlmeans/client-entrypoint'
import type { ClientProtocolEntrypoint } from '@owlmeans/client-entrypoint'
import { AppType } from '@owlmeans/context'
import { protocols } from '@owlmeans/entrypoint'
import type { EntrypointProtocolDeclaration, EntrypointTree, GuardService } from '@owlmeans/entrypoint'
import { TestEnv } from '@owlmeans/viable-common'
import type { TestStackApp } from '@owlmeans/viable-common'
import { createProbeGuard } from './api/guard.js'
import { testSessionHelper } from './api/session.js'
import { TEST_API_BACKEND_SERVICE, TEST_API_CLIENT_SERVICE, TEST_API_STATUS_PREFIX, TEST_VISIT_HEADER } from './api/consts.js'
import { TEST_API_ALL_APPS, TEST_API_STATUS_OF, TEST_VISIT_KEY_BYTES } from './api/consts.local.js'
import type { TestApiClient, TestApiKit, TestApiKitOptions, TestSignedInClient } from './api/types.js'
import type { TestApiClientIdentity } from './api/types.local.js'
import { testIdentitiesHelper } from './browser/identities.js'
import { testEnvHelper } from './env.js'
import { TestKitMisconfigured, TestKitUnavailable } from './errors.js'
import { PROBE_ENTITY_PREFIX } from './probe/consts.js'
import { personaHelper } from './personas.js'
import { probeHelper } from './probe.js'
import type { ProbeClaimInput } from './probe/types.js'

/** The api part of a test kit, over the apps, probe and personas its options read. */
export const makeTestApiKit = (opts: TestApiKitOptions): TestApiKit => {
  const trees = new Map<string, EntrypointTree[]>()
  /**
   * The apps each declaration was given for — keyed by the declaration OBJECT: two apps' trees reuse alias strings
   * (`api:shift:list` in main's and in checkin's), and only the object says whose a call is.
   */
  const served = new WeakMap<EntrypointProtocolDeclaration, Set<string>>()

  const listOf = (value: EntrypointTree | readonly EntrypointTree[]): EntrypointTree[] =>
    Array.isArray(value) ? [...value as readonly EntrypointTree[]] : [value as EntrypointTree]

  const use: TestApiKit['use'] = (value, app) => {
    const key = app ?? TEST_API_ALL_APPS
    const list = listOf(value)
    trees.set(key, [...(trees.get(key) ?? []), ...list])
    // A tree given for every app records no app and erases none: a test re-`use`-ing an app's tree keeps it that app's.
    if (app == null || app === '') return
    for (const tree of list) {
      for (const declaration of protocols(tree)) served.set(declaration, (served.get(declaration) ?? new Set<string>()).add(app))
    }
  }

  /** The apps a declaration was given for, when there are any — what a misrouted call's message names. */
  const servedNote = (protocol: EntrypointProtocolDeclaration, used: string): string => {
    const apps = [...served.get(protocol) ?? []]

    return apps.length > 0 && !apps.includes(used) ? `; registered for app ${apps.join(', ')}` : ''
  }

  if (opts.protocols != null) use(opts.protocols)

  /** The backend declarations of an app's trees and every ancestor they hang under. */
  const declarationsOf = (app: string): EntrypointProtocolDeclaration[] => {
    const all = new Map<string, EntrypointProtocolDeclaration>()
    for (const tree of [...(trees.get(TEST_API_ALL_APPS) ?? []), ...(trees.get(app) ?? [])]) {
      for (const declaration of protocols(tree)) all.set(declaration.alias, declaration)
    }
    const kept = new Map<string, EntrypointProtocolDeclaration>()
    const keep = (declaration: EntrypointProtocolDeclaration): void => {
      if (kept.has(declaration.alias)) return
      kept.set(declaration.alias, declaration)
      const parent = declaration.route.route.parent
      const ancestor = parent != null ? all.get(parent) : undefined
      if (ancestor != null) keep(ancestor)
    }
    for (const declaration of all.values()) {
      if (declaration.route.route.type !== AppType.Frontend) keep(declaration)
    }

    return [...kept.values()]
  }

  const declaration: TestApiKit['declaration'] = (alias, app) => {
    const names = app != null && app !== '' ? [app] : [...trees.keys()].filter(key => key !== TEST_API_ALL_APPS)
    for (const name of names.length > 0 ? names : [TEST_API_ALL_APPS]) {
      const found = declarationsOf(name).find(entry => entry.alias === alias)
      if (found != null) return found
    }

    return null
  }

  /** A client context of `app`'s api whose guards are `guardOf` each alias — the probe's, a session's or a guest's. */
  const contextOf = async (app: TestStackApp, guardOf: (alias: string) => GuardService): Promise<ClientContext<ClientConfig>> => {
    const url = new URL(app.apiUrl)
    const declarations = declarationsOf(app.name)
    const backend = {
      type: AppType.Backend,
      host: url.hostname,
      ...(url.port !== '' ? { port: Number(url.port) } : {}),
      ...(url.pathname.replace(/^\/+|\/+$/g, '') !== '' ? { base: url.pathname.replace(/^\/+|\/+$/g, '') } : {}),
      secure: url.protocol === 'https:',
      // The route resolver speaks plain http only to a host named as the service's internal one.
      ...(url.protocol === 'http:' ? { internalHost: url.hostname } : {}),
    }
    // A route that names its service reaches the same api: every name it uses is this app's backend.
    const named = new Set(declarations.map(declaration => declaration.route.route.service)
      .filter((service): service is string => service != null && service !== '' && service !== TEST_API_CLIENT_SERVICE))
    const cfg = {
      ready: false,
      service: TEST_API_CLIENT_SERVICE,
      type: AppType.Frontend,
      layer: undefined,
      services: {
        [TEST_API_BACKEND_SERVICE]: { service: TEST_API_BACKEND_SERVICE, ...backend, default: true },
        ...Object.fromEntries([...named].map(service => [service, { service, ...backend }])),
      },
    } as unknown as ClientConfig
    const context = makeClientContext(cfg) as ClientContext<ClientConfig>
    const guards = new Set<string>([DEFAULT_GUARD, ...declarations.flatMap(declaration => declaration.guards)])
    for (const alias of guards) context.registerService(guardOf(alias))
    context.registerMiddleware(authMiddleware)
    context.registerEntrypoints(declarations.map(declaration => bind(declaration)))
    await context.configure().init()

    return context
  }

  /**
   * A call's request carrying the visitor's key, as the project's web sends it — its own when the test states one, and
   * the request untouched when it is nothing a header can join.
   */
  const visiting = (request: unknown, visitKey: string | null): unknown => {
    if (visitKey == null || (request != null && (typeof request !== 'object' || Array.isArray(request)))) return request
    const own = (request ?? {}) as { headers?: Record<string, unknown> }
    if (Object.keys(own.headers ?? {}).some(name => name.toLowerCase() === TEST_VISIT_HEADER)) return request

    return { ...own, headers: { ...own.headers, [TEST_VISIT_HEADER]: visitKey } }
  }

  /**
   * A client of `appName`'s api (the stack's first when absent). `chosen` — the test named the app itself: every call
   * goes there. Otherwise a call of a declaration given for exactly one OTHER app (`use(tree, app)`) goes to that app's
   * api, as the same persona in the same organization with the same permissions. `visit` is the visitor's key its calls
   * carry: a guest given none is a new visitor, a signed-in persona given none sends none. `identity` is how a signed-in
   * client authenticates (its guards, its organization and that organization's key); null for a guest. `home` — a session
   * opened on the persona's own app because the test named none: a call of a declaration given only for other apps is
   * refused before it is sent, naming the sign-in that reaches it.
   */
  const client = (
    persona: string | null, appName: string | TestStackApp | undefined, identity: TestApiClientIdentity | null, chosen: boolean,
    visit?: string, home = false,
  ): TestApiClient => {
    const app = typeof appName === 'object' ? appName : testEnvHelper.app(opts.apps(), appName)
    const visitKey = visit ?? (identity == null ? randomBytes(TEST_VISIT_KEY_BYTES).toString('base64url') : null)
    const guardOf = identity?.guard ?? ((alias: string) => createProbeGuard(alias, null))
    const built = new Map<string, Promise<ClientContext<ClientConfig>>>()
    const contextFor = async (target: TestStackApp): Promise<ClientContext<ClientConfig>> => {
      const held = built.get(target.name) ?? contextOf(target, guardOf)
      built.set(target.name, held)

      return await held
    }
    const targetOf = (protocol: EntrypointProtocolDeclaration): TestStackApp => {
      const apps = served.get(protocol)
      if (chosen || apps == null || apps.size !== 1 || apps.has(app.name)) return app

      return testEnvHelper.app(opts.apps(), [...apps][0])
    }
    /**
     * The app a call of a protocol goes to. A session belongs to one app: signed in to the persona's own app — the test
     * named none — it cannot reach an endpoint only another app serves. That is said here, with the sign-in that does,
     * instead of a 404 from the wrong api that reads as "not built yet" (SPEC-9BYTN F4: six tests red for that alone).
     */
    const reach = (protocol: EntrypointProtocolDeclaration): TestStackApp => {
      const serving = served.get(protocol)
      if (home && serving != null && serving.size > 0 && !serving.has(app.name)) {
        const other = [...serving]
        throw new TestKitMisconfigured(`persona "${persona}" is signed in to app ${app.name} — its own, kit.api.signedIn was given no app — and`
          + ` ${protocol.alias} is served by app ${other.join(', ')}: sign in there, kit.api.signedIn('${persona}', { app: '${other[0]}' })`)
      }

      return targetOf(protocol)
    }
    const context: TestApiClient['context'] = async protocol => await contextFor(protocol != null ? reach(protocol) : app)

    const answer: TestApiClient['answer'] = async (protocol, ...args) => {
      const target = reach(protocol)
      const ready = await contextFor(target)
      if (!ready.hasEntrypoint(protocol.alias)) {
        throw new TestKitMisconfigured(`entrypoint ${protocol.alias} is not in the protocols the kit was given for app ${target.name}`
          + ` (kit.api.use(...))${servedNote(protocol, target.name)}`)
      }

      // The auth middleware writes the persona's header INTO the request it is given: one request object a test
      // reuses for two personas would carry the first one's identity to the second. Each call sends its own copy.
      const [request, ...rest] = args as unknown[]
      const own = request != null && typeof request === 'object' && !Array.isArray(request)
        ? { ...request as Record<string, unknown>, ...((request as { headers?: unknown }).headers != null ? { headers: { ...(request as { headers: object }).headers } } : {}) }
        : request
      const sent = (request === undefined && visitKey == null ? [] : [visiting(own, visitKey), ...rest]) as typeof args

      const entrypoint = ready.entrypoint<ClientProtocolEntrypoint<typeof protocol>>(protocol.alias)
      try {
        const { value, outcome } = await entrypoint.invoke(...sent)

        return { value, status: TEST_API_STATUS_OF[outcome] }
      } catch (error) {
        // A refused call names what it sent and where: `api:client:status:404` alone left a slice coder guessing
        // between a missing route, another app's mount and a wrong path for 80 calls (4.5-P2-r5 F1.C5).
        if (error instanceof Error && error.message.startsWith(TEST_API_STATUS_PREFIX)) {
          // The entrypoint resolves the parents and the params into a path; the app's api address goes before it.
          const path = await (entrypoint.url as (...args: unknown[]) => Promise<string>)(...sent).catch(() => protocol.route.route.path)
          const url = /^https?:/.test(path) ? path : `${target.apiUrl.replace(/\/+$/, '')}${path.startsWith('/') ? '' : '/'}${path}`
          error.message = `${error.message} (${protocol.route.route.method ?? 'GET'} ${url}`
            + ` — ${protocol.alias}, as ${persona ?? 'a guest'} on app ${target.name}${servedNote(protocol, target.name)})`
        }
        throw error
      }
    }

    const call: TestApiClient['call'] = async (protocol, ...args) => (await answer(protocol, ...args)).value

    return {
      persona,
      app: app.name,
      organization: identity?.organization ?? null,
      organizationKey: identity?.organizationKey ?? null,
      visitKey,
      call,
      answer,
      context,
    }
  }

  /** The probe's identity of a claim: its header on every guard, its organization and that organization's key. */
  const probeIdentityOf = (claim: ProbeClaimInput): TestApiClientIdentity => {
    const header = (): string => {
      const probe = opts.probe()
      if (probe == null) {
        throw new TestKitMisconfigured('a signed-in persona needs the probe ticket: VIABLE_TEST_PROBE_TICKET is not set')
      }

      return probe.header(claim)
    }
    const organization = claim.organization ?? PROBE_ENTITY_PREFIX

    return {
      guard: alias => createProbeGuard(alias, header),
      organization,
      // One the probe refuses (not a probe organization) has no key; its calls are refused by the header.
      organizationKey: organization.startsWith(PROBE_ENTITY_PREFIX) ? probeHelper.organizationKeyOf(organization) : null,
    }
  }

  const as: TestApiKit['as'] = (persona, asOpts = {}) => {
    const known = personaHelper.lookup(opts.personas(), persona)
    const key = typeof persona === 'string' ? persona : persona.key
    // The persona's app and the stack's first are defaults, not a choice: only `{ app }` pins every call to one api.
    const chosen = asOpts.app != null && asOpts.app !== ''
    if (known != null && !known.signedIn) return client(null, asOpts.app ?? known.app, null, chosen, asOpts.visitKey)

    return client(key, asOpts.app ?? known?.app, probeIdentityOf({
      persona: key,
      organization: asOpts.organization ?? known?.organization ?? PROBE_ENTITY_PREFIX,
      permissions: asOpts.permissions ?? known?.permissions ?? [],
    }), chosen, asOpts.visitKey)
  }

  const signedIn: TestApiKit['signedIn'] = async (persona, signOpts = {}) => {
    const known = personaHelper.lookup(opts.personas(), persona)
    const key = typeof persona === 'string' ? persona : persona.key
    if (known != null && !known.signedIn) {
      throw new TestKitMisconfigured(`persona "${key}" does not sign in — call as it with kit.api.guest()`)
    }
    const app = testEnvHelper.app(opts.apps(), signOpts.app ?? known?.app)
    const path = opts.identities?.() ?? testEnvHelper.value(TestEnv.Identities)
    if (path == null || path === '') {
      throw new TestKitUnavailable(`this run hands out no sign-in identities (${TestEnv.Identities} is not set): no test sign-in`
        + ' service runs beside the app here (a production-mode slot or a local run)')
    }
    const identity = testIdentitiesHelper.read(path).find(entry => entry.persona === key)
    if (identity == null) throw new TestKitMisconfigured(`no sign-in identity for persona "${key}" (${TestEnv.Identities})`)
    const session = await testSessionHelper.open(app, identity)
    // The stack's sign-in service holds each organization under the key the probe derives for it: the persona's.
    const organization = known?.organization ?? PROBE_ENTITY_PREFIX
    const signed = client(key, app, {
      guard: alias => testSessionHelper.guard(alias, session),
      organization: session.organization,
      organizationKey: organization.startsWith(PROBE_ENTITY_PREFIX) ? probeHelper.organizationKeyOf(organization) : null,
    }, true, signOpts.visitKey, signOpts.app == null || signOpts.app === '')

    /** The client of the one session, named by the organization it acts in now. */
    const acting = (organizationKey: string | null): TestSignedInClient => ({
      ...signed, persona: key, profileId: session.profileId, organization: session.acting(), organizationKey,
      actIn: async slug => {
        await testSessionHelper.move(app, session, slug)

        return acting(slug === session.organization ? signed.organizationKey : null)
      },
    })

    return acting(signed.organizationKey)
  }

  const guest: TestApiKit['guest'] = (guestOpts = {}) =>
    client(null, guestOpts.app, null, guestOpts.app != null && guestOpts.app !== '', guestOpts.visitKey)

  const organizationKeyOf: TestApiKit['organizationKeyOf'] = (organization = PROBE_ENTITY_PREFIX) =>
    probeHelper.organizationKeyOf(organization)

  return { use, as, signedIn, guest, organizationKeyOf, declaration }
}
