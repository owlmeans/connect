import type { Page } from '@owlmeans/test-ui'
import { TEST_NAVIGATION_LIMIT } from './consts.js'
import type { NavigationHelper, NavigationTrail } from './types.local.js'

/** A path segment that looks like an id or a handle (an interaction, a session): long, opaque, with a digit. */
const OPAQUE_SEGMENT = /^(?=[^/]*\d)[A-Za-z0-9_~.-]{16,}$/

export const createNavigationHelper = (): NavigationHelper => {
  const bare: NavigationHelper['bare'] = url => {
    try {
      const parsed = new URL(url)
      if (parsed.origin === 'null') return parsed.protocol
      const path = parsed.pathname.split('/').map(segment => OPAQUE_SEGMENT.test(segment) ? ':id' : segment).join('/')

      return `${parsed.origin}${path}`
    } catch {
      return '(unreadable address)'
    }
  }

  const pathOf: NavigationHelper['pathOf'] = pathname => pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname

  const watch: NavigationHelper['watch'] = (page: Page): NavigationTrail => {
    const trail: string[] = []
    const push = (url: string): void => {
      const entry = bare(url)
      if (trail[trail.length - 1] === entry) return
      trail.push(entry)
      if (trail.length > TEST_NAVIGATION_LIMIT) trail.splice(0, trail.length - TEST_NAVIGATION_LIMIT)
    }
    // Typed by what it reads: the page's own frame type, whichever playwright copy test-ui resolves.
    const listener = (frame: { url: () => string }): void => { if (frame === page.mainFrame()) push(frame.url()) }
    if (page.url() !== '' && page.url() !== 'about:blank') push(page.url())
    page.on('framenavigated', listener)

    return { list: () => [...trail], stop: () => { page.off('framenavigated', listener) } }
  }

  return { watch, pathOf, bare }
}

export const navigationHelper = createNavigationHelper()
