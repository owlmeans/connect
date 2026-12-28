import type { Page } from '@owlmeans/test-ui'

/** The accessibility tree of a page, so a reader without the screenshot sees what each control is called and how rows are grouped. */
export interface PageTreeHelper {
  /**
   * The topmost open dialog's tree when one is open, else the page's, headed by where it is and cut at a line; a page the
   * app drew nothing on says so. `null` for a page nobody opened, or one that does not answer.
   */
  of: (page: Page, limit: number, opts?: PageTreeOptions) => Promise<string | null>
  /** A tree within `limit`, cut at a line. */
  cut: (tree: string, limit: number) => string
}

export interface PageTreeOptions {
  /** The test closes the page now: the head says so. */
  closing?: boolean
}
