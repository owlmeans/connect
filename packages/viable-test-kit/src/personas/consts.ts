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
