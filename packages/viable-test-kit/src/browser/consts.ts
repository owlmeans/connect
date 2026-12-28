import { BROWSER_SESSION_DEFAULTS } from '@owlmeans/test-ui'
import {
  TEST_DISPATCHER_PATH, TEST_LOGIN_METHOD_SELECTOR, TEST_LOGIN_TERMS_SELECTOR, TEST_MARKETING_CONSENT_SELECTOR,
  TEST_REQUIRE_AUTH_SELECTOR,
} from '@owlmeans/viable-common'
import type { BrowserViewport } from '@owlmeans/viable-common'

/** The viewport every test page opens with — a browser session's (`@owlmeans/test-ui`). */
export const TEST_BROWSER_VIEWPORT: BrowserViewport = BROWSER_SESSION_DEFAULTS.viewport

/** The locale every test page opens with — a browser session's. */
export const TEST_BROWSER_LOCALE: string = BROWSER_SESSION_DEFAULTS.locale

/** The time zone every test page opens with — a browser session's. */
export const TEST_BROWSER_TIMEZONE: string = BROWSER_SESSION_DEFAULTS.timezoneId

/** How long a sign-in may take, end to end. */
export const TEST_SIGN_IN_TIMEOUT_MS = 30_000

/**
 * How long a page the kit went to may take to settle its cookie consent — the dialog shown, or a decision
 * marked on `<html data-consent>` — before the kit leaves it; a marked page answers at once.
 */
export const TEST_CONSENT_TIMEOUT_MS = 10_000

/** How long a dialog may take to open and settle. */
export const TEST_DIALOG_TIMEOUT_MS = 10_000

/** A browser test's own timeout (`kit.browser.test`). */
export const TEST_BROWSER_TEST_TIMEOUT_MS = 120_000

/** The sign-in screen's methods (`@owlmeans/web-panel` login screen). */
export const LOGIN_METHOD_SELECTOR = TEST_LOGIN_METHOD_SELECTOR

/** The terms box a sign-in screen may ask to tick. */
export const LOGIN_TERMS_SELECTOR = TEST_LOGIN_TERMS_SELECTOR

/** The signed-in gate's wrapper while it checks or leaves (`<SignedInArea>` / `RequireAuth`). */
export const REQUIRE_AUTH_SELECTOR = TEST_REQUIRE_AUTH_SELECTOR

/**
 * The header's "Sign in" of a page that shows itself signed out (the template's `HeaderActions`): the link among the
 * header's actions — "Log out" is a button — whatever language it is labelled in.
 */
export const HEADER_SIGN_IN_SELECTOR = 'a[data-header-action]'

/** How long an open page may take to show its header's "Sign in": the header waits for the session's answer. */
export const TEST_HEADER_SIGN_IN_TIMEOUT_MS = 10_000

/** The panel's loading state. */
export const PANEL_LOADING_SELECTOR = '[data-panel-loading]'

/** The post-sign-in marketing-consent step (`@owlmeans/web-marketing-consent`). */
export const MARKETING_CONSENT_SELECTOR = TEST_MARKETING_CONSENT_SELECTOR

/** How long a landing may take to settle (network idle) before the kit looks at it. */
export const TEST_SETTLE_TIMEOUT_MS = 5_000

/** The dispatcher's path segment — the sign-in screen and the return from the IAM (viable-common's `TEST_DISPATCHER_PATH`). */
export const DISPATCHER_SEGMENT = TEST_DISPATCHER_PATH

/** An open dialog (`RecordDialog` and every panel dialog). */
export const OPEN_DIALOG_SELECTOR = '[role="dialog"][data-state="open"]'

/** A dialog's close control. */
export const DIALOG_CLOSE_SELECTOR = '[data-slot="dialog-close"]'

/**
 * Polled in the page until the newest open dialog and its overlay have no running animation — the
 * entry animation done, so an outside click lands on the overlay rather than on a moving target.
 */
export const DIALOG_SETTLED_EXPRESSION = `(() => {
  const open = Array.from(document.querySelectorAll('${OPEN_DIALOG_SELECTOR}'));
  const dialog = open[open.length - 1];
  if (dialog == null) return false;
  const overlay = document.querySelector('[data-slot="dialog-overlay"][data-state="open"]');
  const running = [...dialog.getAnimations({ subtree: true }), ...(overlay != null ? overlay.getAnimations() : [])];
  return running.every(animation => animation.playState !== 'running');
})()`

/** The most console lines a test page (and its tabs) keeps. */
export const TEST_CONSOLE_LIMIT = 500

/** The most network lines a test page (and its tabs) keeps. */
export const TEST_NETWORK_LIMIT = 1000

/** The most characters kept of what a refused call answered. */
export const TEST_ANSWER_CHARS = 300

/** What parts the fields of an error an OwlMeans server answers with: its type, its message, a stack, an incident id. */
export const TEST_ANSWER_FIELDS = '|||'

/** Where artifacts go when `VIABLE_TEST_ARTIFACTS` is unset, relative to the cwd. */
export const TEST_ARTIFACTS_DEFAULT_DIR = '.viable/artifacts'

/** A failed case's accessibility tree: the file beside its screenshot. */
export const TEST_ARIA_FILE = 'aria.yaml'

/** The most characters of a failed case's accessibility tree kept (cut at a line). */
export const TEST_ARIA_CHARS = 20_000

/** How long the tree of a failed case may take to read. */
export const TEST_ARIA_TIMEOUT_MS = 3_000

/** What a failed case's tree is read from first: the topmost open dialog, where the failure most often is. */
export const TEST_ARIA_DIALOG_SELECTOR = '[role="dialog"]:visible, [role="alertdialog"]:visible, dialog[open]'

/** The sidecar beside the artifacts that maps each failed case to its files, and its shape version. */
export { TEST_ARTIFACTS_SIDECAR, TEST_ARTIFACTS_SIDECAR_VERSION } from '@owlmeans/viable-common'

/**
 * How long a sign-in that started from a gate or a path may take, once it is back on the app, to reach that path
 * — an app that restores the place on its own landing page (a client-side redirect) is given this long.
 */
export const TEST_RETURN_GRACE_MS = 5_000

/** The most main-frame addresses one sign-in's navigation trail keeps (the latest). */
export const TEST_NAVIGATION_LIMIT = 50

/** The navigation trail of a sign-in that lost its return — beside the failed case's other artifacts. */
export const TEST_NAVIGATION_FILE = 'navigation.json'
