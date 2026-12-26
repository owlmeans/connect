import type { GuardService } from '@owlmeans/entrypoint'
import type { TestIdentity, TestStackApp } from '@owlmeans/viable-common'

/** A persona's session with one app, opened through the app's own sign-in. Never printed: it holds the app's token. */
export interface TestSession {
  /** The persona key. */
  readonly persona: string
  /** The app the session belongs to — its api issued the token. */
  readonly app: string
  /** The id the app knows the person by: its token's `profileId`, the sign-in service's pairwise subject. */
  readonly profileId: string
  /** The organization (slug) the app's token names at sign-in; null when it names none. */
  readonly organization: string | null
  /** The organization (slug) the session acts in now: the sign-in's, until `move` took the session to another. */
  acting: () => string | null
  /** The token the next call presents; null once the app has ended the session (it refused the token). */
  token: () => string | null
  /** Take the app's update of the token; `undefined` — the app ended the session. */
  adopt: (token: string | undefined) => void
}

/** A client guard that presents a session's token and takes the app's updates of it, as a browser's session does. */
export interface TestSessionGuard extends GuardService {
  update: (token: string | undefined) => Promise<void>
}

/** Signing a persona in on an app over HTTP, the way its own web does in a browser. */
export interface TestSessionHelper {
  /**
   * Sign `identity` in on `app` through the app's own sign-in: the api's `init`, the sign-in service's authorize and
   * interaction (the identity's `login_hint` and persona cookie, never a page), the callback, then the api's
   * `process`. Follows only addresses on the origin of `identity.issuer`. Throws `TestKitUnavailable` when the
   * identity names no sign-in service or the app's sign-in leads elsewhere, `TestKitMisconfigured` naming the step
   * that failed otherwise; a message never holds a code, a token or a cookie.
   */
  open: (app: TestStackApp, identity: TestIdentity) => Promise<TestSession>
  /**
   * Move `session` into another organization of its person through the app's own switch (`dispatcher:oidc:organization`)
   * — what the header's organization switch does in a browser: the app re-signs the session, and the session takes the
   * token it answers. Throws `TestKitMisconfigured` when the session has ended or the app refuses (the person belongs
   * to no organization of that slug); a message never holds a token.
   */
  move: (app: TestStackApp, session: TestSession, entitySlug: string) => Promise<void>
  /** A guard under `alias` over `session` — registered under every guard alias a client's protocols name. */
  guard: (alias: string, session: TestSession) => TestSessionGuard
}
