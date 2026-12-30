import type { EntrypointProtocolDeclaration } from '@owlmeans/entrypoint'
import type { TestSignedInClient } from '../api/types.js'
import type { TestPersona } from '../personas/types.js'

/** One organization of the signed-in person — the seed's `OrganizationItem`, declared here by its shape. */
export interface TestIamOrganization {
  entitySlug: string
  title?: string
  owner: boolean
  home?: boolean
  /** The organization the session acts in. */
  acting: boolean
}

/** The seed's `OrganizationList`: the person's organizations, and whether the app's people work inside organizations. */
export interface TestIamOrganizationList {
  items: TestIamOrganization[]
  total: number
  /** Absent reads as `false`, as the seed's contract says. */
  tenanted?: boolean
}

/** One member of an organization — the seed's `MemberItem`: the person's profile id in this app, and their e-mail. */
export interface TestIamMember {
  profileId: string
  email?: string
  name?: string
  owner: boolean
}

/** The seed's members answer. */
export interface TestIamMemberList {
  items: TestIamMember[]
  total: number
}

/** A permission a member holds in the organization — the seed's `AccessGrant`; no `resources` means every record. */
export interface TestIamGrant {
  profileId: string
  permission: string
  resources?: string[]
  origin?: 'direct' | 'default' | 'group'
}

/**
 * The seed's people-and-access protocols the kit calls — `appProtocols.api.iam` as it is (the seed's own types are
 * wider; only these members are read). Each member absent is found by its alias (`TEST_IAM_SEED_ALIASES`) among the
 * trees `kit.api.use` was given for the owner's app.
 */
export interface TestIamProtocols {
  mine?: EntrypointProtocolDeclaration
  members?: EntrypointProtocolDeclaration
  invite?: EntrypointProtocolDeclaration
  grant?: EntrypointProtocolDeclaration
  revoke?: EntrypointProtocolDeclaration
  create?: EntrypointProtocolDeclaration
}

export interface TestIamAddOptions {
  /** Made an owner of the organization too. */
  owner?: boolean
}

/**
 * People and access of the organization a signed-in owner acts in, through the seed's own `api.iam.*` handlers — so
 * the app asks the test stack's sign-in service as that person, and the service decides what the owner may change.
 * A persona is found among the members by its sign-in identity's e-mail; only the stack's own personas are reached
 * (no invented account). Every member throws `TestKitUnavailable` where the run hands out no sign-in identities.
 */
export interface TestIamSurface {
  /** The members of the owner's acting organization. */
  members: () => Promise<TestIamMember[]>
  /** The persona's member record there (by its identity's e-mail); null when it is not a member. */
  memberOf: (persona: string | TestPersona) => Promise<TestIamMember | null>
  /**
   * Grant the persona a permission of the app in the owner's organization — every record, or the `resources` named.
   * Refuses (`TestKitMisconfigured`) a platform name (`viable--*`), an area marker (`project--admin`,
   * `project--operator` — the administrator is `owner`, a person without administration another persona) and a
   * persona that is not a member. Undone by the stack's per-test reset of its sign-in service; the persona's own
   * session reads it once it signs in after the grant.
   *
   * A persona of an area without organizations (`tenanted: false`) has its rights from the platform's owner console,
   * never from the application — so the stack's sign-in service is asked instead of the app, still for its owner only.
   */
  grant: (persona: string | TestPersona, permission: string, resources?: readonly string[]) => Promise<TestIamGrant>
  /** Take a grant back — the same names as `grant`. */
  revoke: (persona: string | TestPersona, permission: string, resources?: readonly string[]) => Promise<void>
  /** Make the persona a member of the owner's organization (by its identity's e-mail; twice answers the same member). */
  add: (persona: string | TestPersona, opts?: TestIamAddOptions) => Promise<TestIamMember>
  /**
   * A new organization the owner owns. `TestKitUnavailable` where the app's people do not work inside organizations
   * (`api.iam.mine` answers `tenanted: false`, or nothing).
   */
  organization: (title: string) => Promise<TestIamOrganization>
}

/** What the stack's sign-in service is asked where the application's own people cannot change a right. */
export interface TestIamAccessChange {
  action: 'grant' | 'revoke'
  /** The persona, by its sign-in identity's e-mail. */
  email: string
  permission: string
  resources?: string[]
}

/** Its answer: the right after a `grant`, nothing more after a `revoke`. */
export interface TestIamAccessAnswer {
  access: true
  grant?: TestIamGrant
}

export interface TestIamKitOptions {
  /** The project's personas as the kit holds them now. */
  personas: () => readonly TestPersona[]
  /** The stack's access address; {@link TEST_IAM_ACCESS_ENV} when it answers nothing. Read on every call. */
  access?: () => string | undefined
  /** The personas' sign-in identities file; `VIABLE_TEST_IDENTITIES` when it answers nothing. Read on every call. */
  identities?: () => string | undefined
  /** The declaration registered under an alias for an app (`kit.api.declaration`). */
  declaration: (alias: string, app?: string) => EntrypointProtocolDeclaration | null
}

/** People and access under test (`kit.iam`). */
export interface TestIamKit {
  /**
   * The people-and-access surface of the organization `owner` acts in, called as `owner` — a client signed in for real
   * (`kit.api.signedIn`, never a probe client: the seed asks the sign-in service with the person's own token).
   * `iam` is the seed's tree (`appProtocols.api.iam`); absent, its members are found by alias in the owner app's trees.
   */
  through: (owner: TestSignedInClient, iam?: TestIamProtocols) => TestIamSurface
  /**
   * The people, organizations and grants of the stack's sign-in service stay as they are: they are NOT put back to
   * their start before the tests of this process. For a script that prepares or looks at data beside a running walk —
   * called at the top of the file, before any test runs. A test never calls it: it would begin from what others left.
   */
  keep: () => void
}
