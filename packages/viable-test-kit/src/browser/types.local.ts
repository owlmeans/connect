import type { Page } from '@owlmeans/test-ui'
import type { TestArtifact } from '@owlmeans/viable-common'
import type { TestBrowserSession } from './types.js'

/** Where a sign-in was to return, where it landed, and every main-frame address it passed — `TestKitReturnLost`'s. */
export interface NavigationRecord {
  expected: string
  landed: string
  trail: readonly string[]
}

/** Writes a failed case's artifacts and records them in the sidecar. */
export interface ArtifactWriter {
  /**
   * One file per kind for the whole case: the screenshot of the first session given that is still open, the accessibility
   * tree of each open one in the order given, and the console and network of all of them in time order — and, for a
   * sign-in that lost its return, its navigation trail (`navigation.json`, kind `log`).
   */
  write: (sessions: readonly TestBrowserSession[], name: string, file?: string, navigation?: NavigationRecord) => Promise<TestArtifact[]>
}

/** The main-frame addresses a page passes through while it is watched, each bare (no query, no fragment). */
export interface NavigationTrail {
  /** The addresses so far, oldest first (at most the latest `TEST_NAVIGATION_LIMIT`). */
  list: () => string[]
  /** Stop watching the page. */
  stop: () => void
}

/** Watches a page's main-frame navigations. */
export interface NavigationHelper {
  /** A trail of `page`'s main-frame addresses from now on, starting with the address it is at. */
  watch: (page: Page) => NavigationTrail
  /** A pathname compared as `signIn` compares a return: one trailing slash ignored, else exact (case kept). */
  pathOf: (pathname: string) => string
  /** An address as a trail keeps it: origin and path, no query or fragment, long opaque path segments masked. */
  bare: (url: string) => string
}

/** Where a kit call came from. */
export interface CallerHelper {
  /**
   * The file of the first stack frame outside the kit — the test file that registered a case — relative
   * to the cwd; undefined when the stack names none.
   */
  file: () => string | undefined
}
