/** What the part needs the store's two settings for, said where one is missing. */
export const TEST_VALKEY_NEEDS = Object.freeze({
  url: 'the project has no key-value store',
  prefix: 'the store is written under a test stack\'s prefix, never without one',
})

/** How long the store may take to answer for the first time, ms: its client itself waits for ever. */
export const TEST_VALKEY_ANSWER_MS = 10_000

/** How many keys one step of a walk over the stack's keys asks for. */
export const TEST_VALKEY_SCAN = 500
