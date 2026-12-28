import { TEST_ARIA_DIALOG_SELECTOR, TEST_ARIA_TIMEOUT_MS } from './consts.js'
import { PAGE_TREE_BLANK, PAGE_TREE_CLOSED, PAGE_TREE_CUT } from './page-tree/consts.js'
import type { PageTreeHelper } from './page-tree/types.js'

export const createPageTreeHelper = (): PageTreeHelper => {
  const cut: PageTreeHelper['cut'] = (tree, limit) =>
    tree.length > limit ? `${tree.slice(0, Math.max(tree.lastIndexOf('\n', limit), 0))}\n${PAGE_TREE_CUT}` : tree

  const of: PageTreeHelper['of'] = async (page, limit, opts = {}) => {
    let where = page.url()
    try {
      const url = new URL(where)
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
      where = `${url.origin}${url.pathname}`
    } catch {
      return null
    }
    const dialog = page.locator(TEST_ARIA_DIALOG_SELECTOR).last()
    const inDialog = await dialog.isVisible().catch(() => false)
    const tree = await (inDialog ? dialog : page.locator('body')).ariaSnapshot({ timeout: TEST_ARIA_TIMEOUT_MS }).catch(() => null)
    if (tree == null) return null

    return `# ${inDialog ? 'the open dialog' : 'the page'} at ${where}${opts.closing === true ? PAGE_TREE_CLOSED : ''}\n${
      tree.trim() === '' ? PAGE_TREE_BLANK : cut(tree, limit)}\n`
  }

  return { of, cut }
}

export const pageTreeHelper = createPageTreeHelper()
