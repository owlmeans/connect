import { test as bunTest } from 'bun:test'
import { join, resolve } from 'node:path'
import type { Page, Route } from '@owlmeans/test-ui'
import { BROWSER_SESSION_DEFAULTS, browserHelper, makeBrowserCapture, makePageHelper } from '@owlmeans/test-ui'
import type { BrowserCapture } from '@owlmeans/test-ui'
import { logger } from '@owlmeans/log'
import { reportBoundHelper, TestEnv } from '@owlmeans/viable-common'
import type { TestArtifact, TestStackApp } from '@owlmeans/viable-common'
import { makeArtifactWriter } from './browser/artifacts.js'
import { callerHelper } from './browser/caller.js'
import {
  DISPATCHER_SEGMENT, HEADER_SIGN_IN_SELECTOR, LOGIN_METHOD_SELECTOR, LOGIN_TERMS_SELECTOR, MARKETING_CONSENT_SELECTOR,
  PANEL_LOADING_SELECTOR, REQUIRE_AUTH_SELECTOR, TEST_ANSWER_CHARS, TEST_ANSWER_FIELDS, TEST_ARTIFACTS_DEFAULT_DIR, TEST_BROWSER_LOCALE, TEST_BROWSER_TEST_TIMEOUT_MS,
  TEST_BROWSER_TIMEZONE, TEST_BROWSER_VIEWPORT, TEST_CONSENT_TIMEOUT_MS, TEST_CONSOLE_LIMIT, TEST_HEADER_SIGN_IN_TIMEOUT_MS,
  TEST_NETWORK_LIMIT, TEST_RETURN_GRACE_MS, TEST_SETTLE_TIMEOUT_MS, TEST_SIGN_IN_TIMEOUT_MS,
} from './browser/consts.js'
import { makeRecordDialogHelper } from './browser/dialog.js'
import { testIdentitiesHelper } from './browser/identities.js'
import { navigationHelper } from './browser/navigation.js'
import type {
  TestBrowserKit, TestBrowserKitOptions, TestBrowserSession, TestConsentMode, TestConsoleEntry, TestIdentity,
  TestNetworkEntry,
} from './browser/types.js'
import type { ArtifactWriter, NavigationRecord } from './browser/types.local.js'
import { testEnvHelper } from './env.js'
import { TestKitMisconfigured, TestKitReturnLost } from './errors.js'
import { personaHelper } from './personas.js'

const log = logger('viable-test-kit:browser')

export const createTestBrowserKit = (opts: TestBrowserKitOptions): TestBrowserKit => {
  let launched = false
  let identities: TestIdentity[] | null = null
  let writer: ArtifactWriter | null = null
  let watchers = 0
  /** Every session the running test has open, its own first: its evidence and its cleanup cover them all. */
  let running: TestBrowserSession[] | null = null
  /** The URL `signedOutGate` last opened on a page: where a `signIn` with no `path` starts on it. */
  const gated = new WeakMap<Page, string>()
  /** The pages of sessions opened with `consent: 'ignore'`: their test decides the cookie consent itself. */
  const manual = new WeakSet<Page>()

  const isSession = (target: Page | TestBrowserSession): target is TestBrowserSession =>
    (target as Partial<TestBrowserSession>).page != null && typeof (target as Partial<TestBrowserSession>).console === 'function'
  const pageOf = (target: Page | TestBrowserSession): Page => isSession(target) ? target.page : target

  const withSlash = (url: string): string => url.endsWith('/') ? url : `${url}/`
  const urlOf = (app: TestStackApp | null, path: string): string => {
    if (/^[a-z][a-z0-9+.-]*:/i.test(path)) return path
    if (app == null) throw new TestKitMisconfigured(`no test stack app to resolve "${path}" against (${TestEnv.Apps})`)

    return path.startsWith('/') ? new URL(path, new URL(app.webUrl).origin).href : new URL(path, withSlash(app.webUrl)).href
  }

  const appOf = (name?: string | null): TestStackApp | null =>
    opts.apps().length === 0 ? null : testEnvHelper.app(opts.apps(), name)

  /**
   * Answer the cookie consent of the page the kit just led, unless its test decides it: held until the consent
   * store settles — its dialog shown (accepted, all categories), or a decision marked on `<html data-consent>`
   * (at once) — within `timeout`; a page that never settles is left as it is.
   */
  const decideConsent = async (page: Page, timeout: number, mode?: TestConsentMode): Promise<void> => {
    if ((mode ?? (manual.has(page) ? 'ignore' : 'accept')) === 'ignore') return
    await makePageHelper(page).acceptConsent({ timeout })
  }

  /** A page's console lines as an artifact records them. */
  const consoleOf = (capture: BrowserCapture): TestConsoleEntry[] => capture.entries().console.map(entry => ({
    at: new Date(entry.at).toISOString(),
    type: entry.type,
    text: entry.text,
    ...(entry.location != null ? { location: entry.location } : {}),
  }))

  /** A page's network exchanges as an artifact records them. */
  const networkOf = (capture: BrowserCapture): TestNetworkEntry[] => capture.entries().network.map(entry => ({
    at: new Date(entry.at).toISOString(),
    method: entry.method,
    url: entry.url,
    ...(entry.status != null ? { status: entry.status } : {}),
    ...(entry.failure != null ? { failure: entry.failure } : {}),
    resource: entry.resourceType,
    ...(entry.answer != null ? { answer: entry.answer } : {}),
  }))

  /** Why a call was refused, in one line: the message of an OwlMeans error — never its stack —, else the body's head. */
  const answerOf = (body: string): string => {
    const [, message] = body.split(TEST_ANSWER_FIELDS)
    const said = (message ?? body).replace(/\s+/g, ' ').trim()

    return said.length > TEST_ANSWER_CHARS ? `${said.slice(0, TEST_ANSWER_CHARS)}…` : said
  }

  const open: TestBrowserKit['open'] = async (openOpts = {}) => {
    launched = true
    const browser = await browserHelper.launchBrowser({ args: [...(opts.chromiumArgs ?? [])] })
    const app = appOf(openOpts.app)
    const context = await browser.newContext({
      viewport: { ...(openOpts.viewport ?? opts.viewport ?? TEST_BROWSER_VIEWPORT) },
      locale: openOpts.locale ?? opts.locale ?? TEST_BROWSER_LOCALE,
      timezoneId: openOpts.timezoneId ?? opts.timezoneId ?? TEST_BROWSER_TIMEZONE,
      colorScheme: BROWSER_SESSION_DEFAULTS.colorScheme,
      reducedMotion: BROWSER_SESSION_DEFAULTS.reducedMotion,
    })
    const page = await context.newPage()
    if (openOpts.consent === 'ignore') manual.add(page)
    // The tabs the page opens are captured too: a failure there leaves its lines in the same artifacts.
    // Texts cut as every report of the kit is cut (`TEST_TRUNCATION_MARK`).
    const capture = makeBrowserCapture(page, {
      bareUrls: true, bounds: { consoleEntries: TEST_CONSOLE_LIMIT, networkEntries: TEST_NETWORK_LIMIT },
      cut: reportBoundHelper.message, answerOf,
    })
    context.on('page', capture.attach)
    let closed = false
    const session: TestBrowserSession = {
      page,
      context,
      app,
      console: () => consoleOf(capture),
      network: () => networkOf(capture),
      goto: async (path = '/', gotoOpts = {}) => {
        const response = await page.goto(urlOf(app, path), { waitUntil: 'domcontentloaded' })
        // Only a page can show the consent: a JSON or a file answer is never waited on.
        const type = response?.headers()['content-type']
        if (type == null || type.includes('html')) await decideConsent(page, TEST_CONSENT_TIMEOUT_MS, gotoOpts.consent)
      },
      close: async () => {
        if (closed) return
        closed = true
        context.off('page', capture.attach)
        capture.detach()
        await context.close().catch(() => undefined)
      },
    }
    running?.push(session)

    return session
  }

  const identitiesOf: TestBrowserKit['identities'] = () => {
    if (identities != null) return identities
    const path = opts.identities ?? testEnvHelper.value(TestEnv.Identities)
    identities = path == null || path === '' ? [] : testIdentitiesHelper.read(path)

    return identities
  }

  const signIn: TestBrowserKit['signIn'] = async (target, persona, signOpts = {}) => {
    const page = pageOf(target)
    const known = personaHelper.lookup(opts.personas(), persona)
    const key = typeof persona === 'string' ? persona : persona.key
    if (known?.signedIn === false) return
    const identity = identitiesOf().find(entry => entry.persona === key)
    if (identity == null) {
      throw new TestKitMisconfigured(`no sign-in identity for persona "${key}" (${TestEnv.Identities})`)
    }
    const app = appOf(identity.app ?? known?.app ?? (isSession(target) ? target.app?.name : null))
    const header = signOpts.from === 'header'
    const open = header || signOpts.from === 'open'
    if (open && signOpts.path != null) {
      throw new TestKitMisconfigured(`\`from: '${signOpts.from}'\` signs in from the open page: give it no \`path\``)
    }
    if (!open && known == null && signOpts.path == null && gated.get(page) == null) {
      // An identity no persona lists has no area to start from: the home page shows no sign-in, and the wait for
      // its methods only times out (4.1-A-r14). Say so at once.
      const listed = opts.personas().filter(each => each.signedIn !== false).map(each => each.key).join(', ')
      throw new TestKitMisconfigured(`persona "${key}" has no area in this app to sign in from — sign in as one it lists (${listed}), or pass \`path\``)
    }
    const timeout = signOpts.timeoutMs ?? TEST_SIGN_IN_TIMEOUT_MS
    const context = page.context()
    if (identity.cookie != null) {
      const { name, value, domain, path, url } = identity.cookie
      await context.addCookies([domain != null
        ? { name, value, domain, path: path ?? '/' }
        : { name, value, url: url ?? identity.issuer ?? urlOf(app, '/') }])
    }
    const hint = identity.loginHint
    const issuer = identity.issuer
    const authorizing = (url: URL): boolean => issuer != null && url.href.startsWith(issuer)
      && url.searchParams.has('client_id') && url.searchParams.has('redirect_uri')
    const addHint = async (route: Route): Promise<void> => {
      const url = new URL(route.request().url())
      if (hint != null && !url.searchParams.has('login_hint')) url.searchParams.set('login_hint', hint)
      await route.continue({ url: url.href })
    }
    if (hint != null && issuer != null) await context.route(authorizing, addHint)
    const trail = navigationHelper.watch(page)
    try {
      // The gate the test just met is where the person signs in from — and where they land after it.
      const from = open ? undefined : signOpts.path != null ? urlOf(app, signOpts.path) : gated.get(page)
      const helper = makePageHelper(page)
      const methods = page.locator(LOGIN_METHOD_SELECTOR)
      // A sign-in from the open page stays in that page's app: the persona's own area may be another app's.
      const standing = open && /^https?:/.test(page.url()) ? new URL(page.url()).origin : null
      if (header) {
        const control = page.locator(HEADER_SIGN_IN_SELECTOR).first()
        const shown = standing != null && await control
          .waitFor({ state: 'visible', timeout: Math.min(TEST_HEADER_SIGN_IN_TIMEOUT_MS, timeout) }).then(() => true, () => false)
        if (!shown) {
          throw new TestKitMisconfigured('the open page shows no header "Sign in" to sign in from — open a page of the'
            + ' guest area signed out first (`session.goto(\'/\')`), or sign in without `from`')
        }
        await decideConsent(page, timeout)
        await control.click()
      } else if (open) {
        const shown = standing != null && await methods.first()
          .waitFor({ state: 'visible', timeout: Math.min(TEST_HEADER_SIGN_IN_TIMEOUT_MS, timeout) }).then(() => true, () => false)
        if (!shown) {
          throw new TestKitMisconfigured('the open page shows no sign-in to go on with — press the control of the app that'
            + ' leads to it first, or sign in without `from`')
        }
        await decideConsent(page, timeout)
      } else {
        await page.goto(from ?? urlOf(app, known?.path ?? '/'), { waitUntil: 'domcontentloaded' })
        // The app refuses a sign-in until consent is given: decided here once the store has settled, however long a
        // cold app takes to mount — never a fixed short look that a slow first paint outlasts.
        await decideConsent(page, timeout)
      }
      await methods.first().waitFor({ state: 'visible', timeout })
      const terms = page.locator(LOGIN_TERMS_SELECTOR).first()
      if (await terms.count() > 0 && !await terms.isChecked()) await terms.check()
      const webOrigin = standing ?? (app != null ? new URL(app.webUrl).origin : new URL(page.url()).origin)
      const returned = (url: URL): boolean => url.origin === webOrigin && !url.pathname.includes(DISPATCHER_SEGMENT)
      const back = page.waitForURL(returned, { timeout })
      back.catch(() => undefined)
      await (signOpts.method != null ? page.locator(`[data-login-method="${signOpts.method}"]`) : methods.first()).click()
      const picker = page.getByRole('button', { name: identity.label ?? key, exact: true })
      const first = await Promise.race([
        back.then(() => 'back' as const),
        picker.waitFor({ state: 'visible', timeout }).then(() => 'picker' as const, () => 'back' as const),
      ])
      if (first === 'picker' && !returned(new URL(page.url()))) await picker.click({ timeout })
      await back
      // What the app shows after a sign-in, answered wherever it stands: the cookie consent of the page it landed on
      // (another app's path, a cold first paint — one the gate never showed), then the marketing-consent step, shown
      // only while something is pending — looked for once the landing has settled, never waited out on every sign-in.
      const answerStep = async (): Promise<void> => {
        await decideConsent(page, timeout)
        await page.waitForLoadState('networkidle', { timeout: TEST_SETTLE_TIMEOUT_MS }).catch(() => undefined)
        if (await page.locator(MARKETING_CONSENT_SELECTOR).count() > 0) await helper.answerMarketingConsent({ timeout })
      }
      // A sign-in from a gate or a path returns there: pathnames compared, one trailing slash ignored, else exactly
      // (query and fragment never). Given a moment to restore the place itself, an app that lost it fails here, named.
      const target = from != null ? new URL(from) : null
      if (target != null && target.origin === webOrigin && !target.pathname.includes(DISPATCHER_SEGMENT)) {
        const expected = navigationHelper.pathOf(target.pathname)
        const arrived = (url: URL): boolean => url.origin === webOrigin && navigationHelper.pathOf(url.pathname) === expected
        const grace = Math.min(TEST_RETURN_GRACE_MS, timeout)
        const arrival = async (): Promise<boolean> => arrived(new URL(page.url()))
          || await page.waitForURL(arrived, { timeout: grace, waitUntil: 'commit' }).then(() => true, () => false)
        if (!arrived(new URL(page.url()))) {
          // The app's post-sign-in step comes BEFORE the place: a person with a consent still to give is shown that
          // step at its own address, and returned only once it is answered — so it is answered here, then the place
          // is awaited. Whichever shows first decides; an app that shows neither lost the place.
          const step = page.locator(MARKETING_CONSENT_SELECTOR).first()
          const met = await Promise.race([
            page.waitForURL(arrived, { timeout: grace, waitUntil: 'commit' }).then(() => 'place' as const, () => null),
            step.waitFor({ state: 'visible', timeout: grace }).then(() => 'step' as const, () => null),
          ])
          if (met === 'step' && !arrived(new URL(page.url()))) await answerStep()
        }
        if (!await arrival()) throw new TestKitReturnLost(expected, new URL(page.url()).pathname, trail.list())
      }
      await answerStep()
      await page.locator(REQUIRE_AUTH_SELECTOR).first().waitFor({ state: 'detached', timeout })
    } finally {
      trail.stop()
      if (hint != null && issuer != null) await context.unroute(authorizing, addHint).catch(() => undefined)
    }
  }

  const signedOutGate: TestBrowserKit['signedOutGate'] = async (target, path, gateOpts = {}) => {
    const page = pageOf(target)
    const timeout = gateOpts.timeoutMs ?? TEST_SIGN_IN_TIMEOUT_MS
    let loading = false
    // The gate's loading state lives only until the page leaves for the dispatcher, so it is reported
    // from inside the page as it appears, through a binding that survives the navigation.
    const binding = `__viableTestKitGate${watchers++}`
    await page.exposeBinding(binding, () => { loading = true })
    await page.addInitScript(`(() => {
      let reported = false;
      const look = () => {
        if (reported || document.querySelector('${REQUIRE_AUTH_SELECTOR}, ${PANEL_LOADING_SELECTOR}') == null) return;
        const report = window['${binding}'];
        if (typeof report === 'function') { reported = true; report(); }
      };
      new MutationObserver(look).observe(document, { childList: true, subtree: true, attributes: true });
    })()`)
    const app = isSession(target) ? target.app : appOf()
    const url = urlOf(app, path)
    gated.set(page, url)
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    const signIn = await page.locator(LOGIN_METHOD_SELECTOR).first().waitFor({ state: 'visible', timeout })
      .then(() => true, () => false)
    await decideConsent(page, TEST_CONSENT_TIMEOUT_MS)

    return { loading, signIn }
  }

  const save = async (
    sessions: readonly TestBrowserSession[], name: string, file?: string, navigation?: NavigationRecord,
  ): Promise<TestArtifact[]> => {
    writer ??= makeArtifactWriter(resolve(opts.artifacts ?? testEnvHelper.value(TestEnv.Artifacts)
      ?? join(process.cwd(), TEST_ARTIFACTS_DEFAULT_DIR)))

    return await writer.write(sessions, name, file, navigation)
  }

  const capture: TestBrowserKit['capture'] = async (session, name, file) => await save([session], name, file)

  const test: TestBrowserKit['test'] = (name, body, testOpts = {}) => {
    const file = testOpts.file ?? callerHelper.file()
    bunTest(name, async () => {
      const sessions: TestBrowserSession[] = []
      running = sessions
      try {
        const session = await open({
          ...(testOpts.app != null ? { app: testOpts.app } : {}),
          ...(testOpts.consent != null ? { consent: testOpts.consent } : {}),
        })
        if (testOpts.persona != null) await signIn(session, testOpts.persona)
        await body(session)
      } catch (error) {
        // The newest first: a second person's page is opened to be looked at, and is most often the one that failed.
        if (sessions.length > 0) {
          const navigation = error instanceof TestKitReturnLost
            ? { expected: error.expected, landed: error.landed, trail: error.trail }
            : undefined
          await save([...sessions].reverse(), name, file, navigation)
            .catch(failure => { log.warn('Could not save a failed test\'s artifacts', failure) })
        }
        throw error
      } finally {
        running = null
        await Promise.all(sessions.map(async session => { await session.close() }))
      }
    }, testOpts.timeoutMs ?? TEST_BROWSER_TEST_TIMEOUT_MS)
  }

  const close: TestBrowserKit['close'] = async () => {
    if (!launched) return
    launched = false
    await browserHelper.closeBrowser()
  }

  return {
    open, signIn, signedOutGate, dialogs: target => makeRecordDialogHelper(pageOf(target)), test, capture,
    identities: identitiesOf, close,
  }
}
