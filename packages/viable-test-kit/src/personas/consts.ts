import { TEST_OWNER_PERSONA } from '@owlmeans/viable-common'

/** The project owner — holds the owner marker, lands in the admin area. viable-common's `TEST_OWNER_PERSONA`: the test IAM makes it the owner. */
export const OWNER_PERSONA = TEST_OWNER_PERSONA

/** The visitor who is not signed in. */
export const GUEST_PERSONA = 'guest'

/** A member of another organization — a tenanted project's isolation checks act as it. */
export const OTHER_ORG_PERSONA = 'other-org-member'

/** What a persona key may look like — it travels in the probe profile id and in file names. */
export const PERSONA_KEY_PATTERN = /^[a-z0-9][a-z0-9-]*$/

/** The longest audience part of a persona key. */
export const PERSONA_AUDIENCE_MAX = 24

/** Where a tree keeps its persona source, relative to the cwd of a test run (the tree's root). */
export const PERSONA_SOURCE_DIR = 'tests/kit'

/** The project's persona source beside its kit — `{ apps | structure, tenancy, audiences, permissions }` as JSON. */
export const PERSONA_SOURCE_FILE = 'personas.json'

/** The tenancy flags the stack runs with (the api's `IAM_TENANCY`): `users`, `operators`, comma separated. */
export const PERSONA_TENANCY_ENV = 'IAM_TENANCY'

/**
 * The prefix of the platform's own permission names (`viable--admin`, `viable--operator`, …). No persona holds one and
 * no test grants one: `personaHelper.read` drops them from a persona source, `kit.iam.through(owner).grant` refuses them.
 */
export const PLATFORM_PERMISSION_PREFIX = 'viable--'
