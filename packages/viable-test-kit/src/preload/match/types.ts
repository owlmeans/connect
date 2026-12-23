/** What bun hands a matcher that `expect.extend` installs — the part `toMatchObject` needs. */
export interface MatcherScope {
  /** Deep equality with asymmetric matchers; writes nothing into what it compares. */
  equals: (received: unknown, expected: unknown) => boolean
}

export interface MatcherVerdict {
  pass: boolean
  message: () => string
}

/** The matchers a level's tests run with. */
export interface MatchHelper {
  /**
   * Replace bun's `toMatchObject`, which writes every asymmetric matcher of the expected value into the
   * received one: after `expect(saved).toMatchObject({ id: expect.any(String) })` a test that goes on to
   * send `saved.id` sends the matcher. The verdict, the message and the assertion count stay bun's.
   */
  install: () => void
}
