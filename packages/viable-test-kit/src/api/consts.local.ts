import { EntrypointOutcome } from '@owlmeans/entrypoint'

/** The key of the protocol trees every app's clients bind. */
export const TEST_API_ALL_APPS = '*'

/** How many random bytes a visitor's key holds — the length a generated web mints. */
export const TEST_VISIT_KEY_BYTES = 24

/** A typed error code in an app's refusal (`auth:authen:failed`) — the only part of its answer a sign-in failure names. */
export const TEST_SIGN_IN_ERROR_CODE = /\b[a-z][\w-]*(?::[\w.-]+)+/i

/** What stands in a message for a value that must never be printed — a code, a token, a cookie. */
export const TEST_SIGN_IN_REDACTED = '[redacted]'

/** The HTTP status behind each outcome the client reports of a call that was not refused. */
export const TEST_API_STATUS_OF: Readonly<Record<EntrypointOutcome, number>> = Object.freeze({
  [EntrypointOutcome.Ok]: 200, [EntrypointOutcome.Created]: 201, [EntrypointOutcome.Accepted]: 202, [EntrypointOutcome.Finished]: 204,
})
