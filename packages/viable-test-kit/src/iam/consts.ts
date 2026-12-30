import { ADMIN_PERMISSION, OPERATOR_PERMISSION } from '@owlmeans/viable-common'

/**
 * The aliases of the seed's people-and-access protocols (`appProtocols.api.iam`, the template's
 * `sources/common/src/iam.ts`) — how `kit.iam.through(owner)` finds them among the trees `kit.api.use` was given.
 */
export const TEST_IAM_SEED_ALIASES = Object.freeze({
  mine: 'api:iam:mine',
  members: 'api:iam:members',
  invite: 'api:iam:invite',
  grant: 'api:iam:grant',
  revoke: 'api:iam:revoke',
  create: 'api:iam:create',
} as const)

/**
 * The markers the platform gives an application's administrators and operators (`project--admin`,
 * `project--operator`): held by `owner` and the area's own persona from the start, and never an organization owner's
 * to give or take — the sign-in service refuses (`runtime:not-grantable`), in a test as in the published app.
 */
export const TEST_IAM_AREA_MARKERS: readonly string[] = Object.freeze([ADMIN_PERMISSION, OPERATOR_PERMISSION])

/**
 * What a test is told when it moves a marker: who gives it, and that the person without it is another persona. The kit
 * then names the ones this project declares (`createTestIamKit`) — the fix is in the message, so the author's next
 * attempt is the right persona and not a second dispute of the same test. No name stands here: a project without
 * organizations has no person of another one, and the message sent its authors to sign one in.
 */
export const TEST_IAM_MARKER_REFUSAL = 'is the marker the platform gives the application\'s administrators or operators: '
  + 'no test grants or revokes it. Its people hold it from the start; a person WITHOUT it is another persona'

/** Follows the refusal where the project declares nobody without a marker. */
export const TEST_IAM_NO_PLAIN_PERSONA = 'and this project declares none: its people are the ones `tests/kit/personas.json` gives'

/** What the other organization's persona is, beside its key: the one owner of an organization who is no administrator. */
export const TEST_IAM_OTHER_OWNER = 'the owner of the other organization, who is not an administrator'

/**
 * The loopback address of the test stack's sign-in service a persona's access is changed at where nobody inside the
 * application may change it: a persona of an area without organizations, whose rights the platform's owner console gives.
 * Set by the stack on its jobs, beside the reset.
 */
export const TEST_IAM_ACCESS_ENV = 'VIABLE_TEST_IAM_ACCESS'

/**
 * Set on the process (`globalThis`) by `kit.iam.keep()` and read by the stack's own preload before each test: true — the
 * sign-in service is not put back to its start. Global, because the preload knows the kit by no import.
 */
export const TEST_IAM_KEEP = Symbol.for('@owlmeans/viable-test-kit:iam-keep')

/** The persona owning the personas' organization: of no area, so it is read by the product, never as an untenanted area's. */
export const TEST_IAM_OWNER_PERSONA = 'owner'
