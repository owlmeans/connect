import type { ClientConfig, ClientContext } from '@owlmeans/client-context'
import type {
  CallArguments, EntrypointProtocolDeclaration, EntrypointTree, RequestOf, ResponseOf,
} from '@owlmeans/entrypoint'
import type { TestStackApp } from '@owlmeans/viable-common'
import type { TestPersona } from '../personas/types.js'
import type { ProbeIdentity } from '../probe/types.js'

/** Who a client acts as, beyond the persona itself. */
export interface TestApiAsOptions {
  /**
   * The app whose api EVERY call goes to. Absent, the client's app is the persona's, else the stack's first (`main`),
   * and a call of a protocol given for exactly one other app (`use(trees, app)`) goes to that app's api instead — as
   * the same persona, organization and permissions.
   */
  app?: string
  /** The probe organization; the persona's, else `probe`. */
  organization?: string
  /** The permission names; the persona's, else none. */
  permissions?: readonly string[]
  /**
   * The visit the calls belong to. A guest without one is a NEW visitor; pass another client's `visitKey` to call as the
   * same visitor — or, on a signed-in client, as the person that visitor signed in as. A signed-in client sends none
   * unless it is given.
   */
  visitKey?: string
}

/** How a persona signs in over HTTP (`kit.api.signedIn`). */
export interface TestSignedInOptions {
  /** The app to sign in on — every call goes to its api; the persona's app, else the stack's first, when absent. */
  app?: string
  /** The visit the calls belong to, as `TestApiAsOptions.visitKey`; none is sent when absent. */
  visitKey?: string
}

/** What a call was answered: the body, and how the server answered it. */
export interface TestApiAnswer<Value = unknown> {
  value: Value
  /** The HTTP status — 200, 201, 202 or 204; any other is a refused call, which rejects. */
  status: number
}

/** A client of one app's api acting as one persona (or as a guest). */
export interface TestApiClient {
  /** The persona key; null for a guest. */
  readonly persona: string | null
  /**
   * The client's app — where its calls go, except, when no `app` was given, a call of a protocol given for exactly one
   * other app, which goes to that app's api.
   */
  readonly app: string
  /**
   * The organization the calls act in: the probe organization (`probe`, `probe-other`, …) of a probe client, the
   * organization slug a signed-in session names at sign-in; null for a guest.
   */
  readonly organization: string | null
  /**
   * That organization's KEY — what the organization column of a row this client's calls write holds; null for a
   * guest. The test stack's sign-in service holds each organization under the key the probe derives for it.
   */
  readonly organizationKey: string | null
  /**
   * The visitor's key every call carries, as the project's web sends it: a guest's own, the one a signed-in client was
   * given, else null. A call whose request states the header itself keeps it.
   */
  readonly visitKey: string | null
  /**
   * Call a protocol of the project — typed by its declaration. Rejects as the client entrypoint
   * does for a refused call (its message naming the method, the address, the alias, the persona and
   * the app the call went to); throws `TestKitMisconfigured` for a protocol the kit was not given.
   */
  call: <Protocol extends EntrypointProtocolDeclaration>(
    protocol: Protocol, ...args: CallArguments<RequestOf<Protocol>>
  ) => Promise<ResponseOf<Protocol>>
  /**
   * The same call with the HTTP status beside the body: for an endpoint that promises one, `202` of accepted work above all.
   * Refused as `call` is.
   */
  answer: <Protocol extends EntrypointProtocolDeclaration>(
    protocol: Protocol, ...args: CallArguments<RequestOf<Protocol>>
  ) => Promise<TestApiAnswer<ResponseOf<Protocol>>>
  /**
   * The client context behind the calls, built on first use. Given a protocol, the context a call of it goes through:
   * the app that alone serves it where the test named no app, as `call` has it.
   */
  context: (protocol?: EntrypointProtocolDeclaration) => Promise<ClientContext<ClientConfig>>
}

/** A client signed in through the app's own sign-in: its calls carry the token the app issued. */
export interface TestSignedInClient extends TestApiClient {
  readonly persona: string
  /** The id the app knows the person by (the sign-in service's pairwise subject) — what a row it owns holds. */
  readonly profileId: string
  /**
   * The same session acting in another organization of the person — what the header's organization switch does in a
   * browser: the app's own switch re-signs the session. Name the organization by the slug a call answered (the
   * `entitySlug` of the app's organization create or list). A session acts in ONE organization: after this every
   * client of this sign-in acts there, and the client answered names it (`organization`; its `organizationKey` is null
   * — the sign-in service keeps an organization a test created under a key of its own, so read its rows through the
   * api). Throws `TestKitMisconfigured` when the app refuses: the person belongs to no organization of that slug.
   */
  actIn: (organization: string) => Promise<TestSignedInClient>
}

export interface TestApiKitOptions {
  /** The test stack's apps; read when a client is built. */
  apps: () => readonly TestStackApp[]
  /** The probe identity a signed-in persona's calls carry; read when a call is made. */
  probe: () => ProbeIdentity | null
  /** The project's personas, to resolve a persona named by key. */
  personas: () => readonly TestPersona[]
  /** Protocol trees bound in every client from the start. */
  protocols?: EntrypointTree | readonly EntrypointTree[]
  /** The personas' sign-in identities file; `VIABLE_TEST_IDENTITIES` when absent. Read when a persona signs in. */
  identities?: () => string | undefined
}

/**
 * Calls the project's own api by its protocol declarations (`sources/common/src/entrypoints.ts`),
 * through the same client-entrypoint composition its web uses, authenticated as a persona by the
 * probe header (`as`) or by a session the app's own sign-in issued (`signedIn`).
 */
export interface TestApiKit {
  /**
   * Add protocol trees for the clients built after this — of one app, or every app when absent. With an app, each
   * declaration of the trees is recorded as that app's, by the declaration object (two apps' trees may reuse an alias):
   * a client given no `app` calls a declaration recorded for exactly one other app on that app's api. A tree added
   * without an app records nothing and erases no app recorded before.
   */
  use: (protocols: EntrypointTree | readonly EntrypointTree[], app?: string) => void
  /**
   * A client acting as a persona — a `TestPersona`, a key of the kit's personas, or any key (then
   * organization `probe` and the permissions given). A persona that is not signed in acts as a guest.
   */
  as: (persona: string | TestPersona, opts?: TestApiAsOptions) => TestApiClient
  /**
   * A client signed in as a persona through the app's own sign-in, over HTTP against the test stack's sign-in service
   * (no page, no secret): its calls carry the app's own token and take the app's updates of it, so what reads the
   * person's session at the sign-in service — organizations (list, all, create), members, grants, invitations,
   * rename, owner — answers as for that person in a browser. Every call goes to the app it signed in on. Sign in after
   * the test's reset, once per test: the stack puts the sign-in service's people and organizations back before each.
   * Throws `TestKitUnavailable` where the run hands out no sign-in identities (`VIABLE_TEST_IDENTITIES`: a
   * production-mode slot, a local run) or the app signs in elsewhere; `TestKitMisconfigured` for a persona with no
   * identity or a step that failed. No message holds a code, a token or a cookie.
   */
  signedIn: (persona: string | TestPersona, opts?: TestSignedInOptions) => Promise<TestSignedInClient>
  /** A client with no authentication — one visitor: each is another, unless it is given a `visitKey`. */
  guest: (opts?: Pick<TestApiAsOptions, 'app' | 'visitKey'>) => TestApiClient
  /** The KEY of a probe organization (`probe` when absent), as the test api derives it. */
  organizationKeyOf: (organization?: string) => string
  /**
   * The backend declaration registered under `alias` for `app` — among the trees given for every app and for that app
   * (every tree given when `app` is absent); null when none is. What a kit part finds a seed's protocol by.
   */
  declaration: (alias: string, app?: string) => EntrypointProtocolDeclaration | null
}
