/** Something the kit needs is missing or malformed — an environment variable, a file, an option. */
export class TestKitMisconfigured extends Error {
  constructor (what: string) {
    super(`viable-test-kit: ${what}`)
    this.name = 'TestKitMisconfigured'
  }
}

/**
 * The fake model answered a call with a refusal — a call no script entry matched, or a scripted
 * reply that did not fit the schema the call asked for. Raised by `assertScripted()`, which the
 * preloads run after every test, so a test that made such a call fails naming what was asked.
 */
export class FakeModelError extends Error {
  constructor (message: string) {
    super(message)
    this.name = 'FakeModelError'
  }
}

/** A script entry the fake model cannot take. */
export class FakeModelScriptError extends TypeError {
  constructor (message: string) {
    super(`fake model script: ${message}`)
    this.name = 'FakeModelScriptError'
  }
}

/** A job `kit.jobs.run` enqueued did not end in time — nothing consumed it, or its processor ran long. */
export class TestJobTimeout extends Error {
  constructor (message: string) {
    super(`viable-test-kit: ${message}`)
    this.name = 'TestJobTimeout'
  }
}

/**
 * The application did not start over the data of `kit.data.upgrade`: its own fault, in a migration or in the tables it
 * declares. The message holds the reason it gave.
 */
export class TestUpgradeFailed extends Error {
  constructor (why: string) {
    super(`the application does not start over the data from before the change: ${why}`)
    this.name = 'TestUpgradeFailed'
  }
}

/**
 * What a test asked for cannot be had in this run — not a fault of the test or of the application. `kit.api.signedIn`
 * and `kit.iam.through` throw it where the run hands out no sign-in identities (`VIABLE_TEST_IDENTITIES`: a
 * production-mode slot, a local run) or where the app's sign-in does not lead to the test stack's own sign-in service;
 * `kit.iam.through(owner).organization` where the app's people do not work inside organizations. Its message says why,
 * plainly.
 */
export class TestKitUnavailable extends Error {
  constructor (why: string) {
    super(`viable-test-kit: unavailable — ${why}`)
    this.name = 'TestKitUnavailable'
  }
}

/**
 * A sign-in that started from a signed-out gate or a given path landed somewhere else — the app lost the place the
 * person was turned away from. `kit.browser.signIn` throws it as soon as the landing settles, instead of leaving the
 * test to time out on a locator of the page it expected. `expected` and `landed` are pathnames (no origin, query or
 * fragment); `trail` is every main-frame address the sign-in passed through, each without its query or fragment (a
 * code, a state or a token never travels in it) — and `kit.browser.test` saves it beside the failure's other artifacts.
 */
export class TestKitReturnLost extends Error {
  readonly expected: string
  readonly landed: string
  readonly trail: readonly string[]

  constructor (expected: string, landed: string, trail: readonly string[] = []) {
    super(`viable-test-kit: the sign-in did not return to ${expected} — it landed on ${landed}`
      + (trail.length > 0 ? ` (via ${trail.join(' → ')})` : ''))
    this.name = 'TestKitReturnLost'
    this.expected = expected
    this.landed = landed
    this.trail = [...trail]
  }
}
