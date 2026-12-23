/**
 * The entity a sign-in's `init` names — the one the app's own web sends (`DEFAULT_ENTITY` of `@owlmeans/client-auth`):
 * the app's api picks its default provider by itself, but refuses a body without one.
 */
export const TEST_SIGN_IN_ENTITY = 'owlmeans'

/** How many redirects one sign-in follows at the sign-in service before it gives up. */
export const TEST_SIGN_IN_HOPS = 12
