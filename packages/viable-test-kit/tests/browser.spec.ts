import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { configureLog, logConfig } from '@owlmeans/log'
import { TestEnv, TestLevel } from '@owlmeans/viable-common'
import { TEST_ARTIFACTS_DEFAULT_DIR, TEST_ARTIFACTS_SIDECAR, TEST_NAVIGATION_FILE } from '../src/browser/consts.js'
import { createTestBrowserKit } from '../src/browser.js'
import type { TestArtifactsSidecar, TestBrowserSession } from '../src/browser/types.js'
import { TestKitMisconfigured, TestKitReturnLost } from '../src/errors.js'
import { makeTestKit } from '../src/kit.js'
import type { TestKit } from '../src/kit/types.js'
import { createRelayModel } from '../src/model/relay.js'

/**
 * The browser part on a loopback harness: a web app whose signed-in areas show the gate's loading
 * state and then the sign-in screen, an IAM on another origin with a persona picker and login_hint
 * auto-approval, and a dialog with an entry animation. Offline — the locally installed Chromium.
 */

const dir = mkdtempSync(join(tmpdir(), 'viable-test-kit-browser-'))
const artifacts = join(dir, 'artifacts')
const hints: string[] = []
let web: Server
let iam: Server
let webOrigin = ''
let iamOrigin = ''
let kit: TestKit
let level: ReturnType<typeof logConfig>['level']

const page = (body: string): string => `<!doctype html><html data-consent="idle"><head><title>harness</title></head><body>${body}</body></html>`

/** How long a cold app's consent store takes to settle on its dialog — past test-ui's own 5 s look. */
const COLD_CONSENT_MS = 5_500
/** How long another app's consent store takes to settle on its dialog. */
const HALL_CONSENT_MS = 1_000
/** The consent decision's key (`@owlmeans/consent`'s `CONSENT_KEY`). */
const CONSENT_KEY = 'site_cookie_consent'

/**
 * A page whose consent store behaves as `@owlmeans/consent`'s does: `<html data-consent>` unmarked until the store
 * runs; `decided` at once when a decision is stored for the origin; else `locating` for `delayMs`, then `open` with
 * the dialog, whose "Accept all" stores the decision and marks `decided`.
 */
const consentPage = (body: string, delayMs: number): string => `<!doctype html><html><head><title>harness</title></head><body>${body}<script>
(() => {
  const root = document.documentElement;
  if (localStorage.getItem(${JSON.stringify(CONSENT_KEY)}) != null) { root.setAttribute('data-consent', 'decided'); return; }
  root.setAttribute('data-consent', 'locating');
  setTimeout(() => {
    root.setAttribute('data-consent', 'open');
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-label', 'Cookies on this site');
    dialog.setAttribute('data-consent-dialog', '');
    dialog.innerHTML = '<button data-consent-accept-all>Accept all</button>';
    dialog.querySelector('button').addEventListener('click', () => {
      localStorage.setItem(${JSON.stringify(CONSENT_KEY)}, '{"essential":true,"analytics":true}');
      dialog.remove();
      root.setAttribute('data-consent', 'decided');
    });
    document.body.append(dialog);
  }, ${delayMs});
})()</script></body></html>`
const send = (res: ServerResponse, html: string, headers: Record<string, string> = {}): void => {
  res.writeHead(200, { 'content-type': 'text/html', ...headers }).end(html)
}

const dialogPage = page(`
<style>
  @keyframes enter { from { opacity: 0; transform: scale(.8) } to { opacity: 1; transform: scale(1) } }
  [data-slot="dialog-overlay"] { position: fixed; inset: 0; background: rgba(0,0,0,.4) }
  [role="dialog"] { position: fixed; left: 40%; top: 30%; width: 300px; height: 200px; background: white; animation: enter 600ms ease-out }
</style>
<div data-slot="dialog-overlay" data-state="open" onclick="window.closeDialog()"></div>
<div role="dialog" aria-label="Edit task" data-state="open" data-record-dialog="">
  <p>Task</p><button data-slot="dialog-close" onclick="window.closeDialog()">Close</button>
</div>
<script>
  window.__ended = false;
  document.querySelector('[role="dialog"]').addEventListener('animationend', () => { window.__ended = true });
  window.closeDialog = () => { document.querySelectorAll('[data-state="open"]').forEach(node => node.remove()) };
</script>`)

/**
 * The second app of the host, mounted at `/admin/`: its gate saves the place the visitor was turned away from in
 * IndexedDB (as an app's own router store does), its dispatcher `/admin/dispatcher` reads it back after the sign-in.
 * A gate opened with `?drop=1` marks the record so the dispatcher drops it and lands on the app's home `/admin/`.
 */
const ADMIN_DB = `const db = () => new Promise(resolve => {
  const open = indexedDB.open('harness-admin', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('return');
  open.onsuccess = () => resolve(open.result);
});
const store = async mode => (await db()).transaction('return', mode).objectStore('return');
const done = request => new Promise(resolve => { request.onsuccess = () => resolve(request.result); });`

const adminRoute = (url: URL, req: IncomingMessage, res: ServerResponse): void => {
  const signed = (req.headers.cookie ?? '').includes('backoffice=1')
  if (url.pathname === '/admin/dispatcher') {
    if (url.searchParams.get('code') != null) {
      send(res, page(`<script>${ADMIN_DB}
(async () => {
  const record = await done((await store('readonly')).get('target'));
  if (record?.drop === true) { await done((await store('readwrite')).delete('target')); location.replace('/admin/'); return; }
  location.replace(record?.target ?? '/admin/');
})()</script>`), { 'set-cookie': 'backoffice=1; Path=/admin' })

      return
    }
    const authorize = `${iamOrigin}/auth?client_id=harness-admin&redirect_uri=`
    send(res, page(`<label><input type="checkbox" data-login-terms> Terms</label>
      <button data-login-method="oidc" onclick="location.href='${authorize}' + encodeURIComponent(location.origin + '/admin/dispatcher')">Sign in</button>`))

    return
  }
  if (signed) {
    send(res, page(url.pathname === '/admin/' ? '<h1>Admin home</h1>' : `<main id="area">${url.pathname} area</main>`))

    return
  }
  send(res, page(`<div data-require-auth="checking"><div role="status" data-panel-loading>Loading</div></div><script>${ADMIN_DB}
(async () => {
  await done((await store('readwrite')).put({ target: location.pathname, drop: location.search.includes('drop=1') }, 'target'));
  setTimeout(() => location.replace('/admin/dispatcher'), 300);
})()</script>`))
}

const webRoute = (req: IncomingMessage, res: ServerResponse): void => {
  const url = new URL(req.url ?? '/', webOrigin)
  if (url.pathname.startsWith('/admin/')) { adminRoute(url, req, res); return }
  const signed = (req.headers.cookie ?? '').includes('signed=1')
  if (url.pathname === '/admin' || url.pathname === '/frontoffice' || url.pathname === '/desk' || url.pathname.startsWith('/studio/')) {
    if (signed) {
      const area = `<main id="area">${url.pathname} area</main><script>console.log('harness ready')</script>`
      // The desk is a cold app: its consent settles on the dialog only after the sign-in has landed there.
      send(res, url.pathname === '/desk' ? consentPage(area, COLD_CONSENT_MS) : page(area))
    } else {
      // The area a visitor was turned away from is where the dispatcher returns them after signing in.
      send(res, page('<div data-require-auth="checking"><div role="status" data-panel-loading>Loading</div></div><script>setTimeout(() => location.replace("/dispatcher"), 300)</script>'),
        { 'set-cookie': `from=${url.pathname}; Path=/` })
    }

    return
  }
  if (url.pathname === '/dispatcher') {
    const code = url.searchParams.get('code')
    if (code != null) {
      const from = /(?:^|; )from=([^;]+)/.exec(req.headers.cookie ?? '')?.[1] ?? '/admin'
      // The studio's people have a consent still to give: the app shows its step first, at the step's own address.
      const next = from.startsWith('/studio/') ? '/consent/marketing' : from
      send(res, page(`<script>location.replace(${JSON.stringify(next)})</script>`), { 'set-cookie': `signed=1; Path=/` })

      return
    }
    const authorize = `${iamOrigin}/auth?client_id=harness&redirect_uri=`
    send(res, page(`<label><input type="checkbox" data-login-terms> Terms</label>
      <button data-login-method="oidc" onclick="location.href='${authorize}' + encodeURIComponent(location.origin + '/dispatcher')">Sign in</button>`))

    return
  }
  if (url.pathname === '/consent/marketing') {
    // The post-sign-in step: answered, the app goes on to where the person was headed — or, having lost it, home.
    const from = /(?:^|; )from=([^;]+)/.exec(req.headers.cookie ?? '')?.[1] ?? '/'
    const next = from.includes('lost') ? '/' : from
    send(res, page(`<main data-marketing-consent><h1>Agreements and consents</h1>
      <button data-marketing-consent-save onclick="location.replace(${JSON.stringify(next).replace(/"/g, "'")})">Continue</button></main>`))

    return
  }
  if (url.pathname === '/hall' || url.pathname.startsWith('/hall/')) {
    // Another app of the project on the same host, by path: its consent store runs on its own.
    send(res, consentPage(`<h1>Hall ${url.pathname}</h1>`, HALL_CONSENT_MS))

    return
  }
  if (url.pathname === '/data.json') {
    res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}')

    return
  }
  if (url.pathname === '/dialog') {
    send(res, dialogPage)

    return
  }
  if (url.pathname === '/opener') {
    send(res, page('<button onclick="window.open(\'/child?token=secret#part\')">Open</button>'))

    return
  }
  if (url.pathname === '/refusing') {
    send(res, page('<h1>Refusing</h1><script>fetch(\'/refused-note\').then(() => fetch(\'/refused-plainly\')).then(() => { document.title = \'asked\' })</script>'))

    return
  }
  if (url.pathname === '/refused-note' || url.pathname === '/refused-plainly') {
    res.writeHead(409, { 'content-type': 'text/plain' })
    res.end(url.pathname === '/refused-note'
      ? 'resource:RecordConflict|||record-conflict:The note is archived|||Error: record-conflict\n    at note.ts:3|||incident-1'
      : `Too   many\nnotes ${'n'.repeat(400)}`)

    return
  }
  if (url.pathname === '/child') {
    send(res, page('<h1>Child</h1><script>setTimeout(() => { console.error(\'child failed\'); fetch(\'/child-data?token=secret\') }, 200)</script>'))

    return
  }
  if (url.pathname === '/' && url.searchParams.has('guest')) {
    // The guest area's home: it shows itself signed out, its header's control starts the sign-in, and the app returns home.
    send(res, page(signed
      ? '<header><button data-header-action>Log out</button></header><h1>Home</h1>'
      : '<header><a data-header-action href="/dispatcher">Sign in</a></header><h1>Home</h1>'), { 'set-cookie': 'from=/?guest; Path=/' })

    return
  }
  send(res, page('<h1>Home</h1>'))
}

const iamRoute = (req: IncomingMessage, res: ServerResponse): void => {
  const url = new URL(req.url ?? '/', iamOrigin)
  const back = url.searchParams.get('redirect_uri') ?? ''
  const hint = url.searchParams.get('login_hint')
  if (hint != null) {
    hints.push(hint)
    res.writeHead(302, { location: `${back}?code=${encodeURIComponent(hint)}` }).end()

    return
  }
  send(res, page(['owner', 'user'].map(persona =>
    `<button onclick="location.href='${back}?code=${persona}'">${persona === 'owner' ? 'Owner' : 'User'}</button>`).join('')))
}

const listen = async (server: Server): Promise<string> => {
  await new Promise<void>(resolve => { server.listen(0, '127.0.0.1', resolve) })

  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

beforeAll(async () => {
  level = logConfig().level
  configureLog({ level: 'silent' })
  web = createServer(webRoute)
  iam = createServer(iamRoute)
  webOrigin = await listen(web)
  iamOrigin = await listen(iam)
  const identities = join(dir, 'identities.json')
  writeFileSync(identities, JSON.stringify([
    { persona: 'owner', label: 'Owner', issuer: iamOrigin },
    { persona: 'user', loginHint: 'user', issuer: iamOrigin },
  ]))
  kit = makeTestKit({
    level: TestLevel.E2e,
    env: {
      level: TestLevel.E2e,
      apps: [{ name: 'main', webUrl: webOrigin, apiUrl: `${webOrigin}/api` }],
      identities,
      artifacts,
      chromiumArgs: ['--disable-dev-shm-usage', '--disable-gpu'],
      missing: [],
    },
    model: createRelayModel('', 'not used'),
  })
})
afterAll(async () => {
  await kit.close()
  await new Promise<void>(resolve => { web.close(() => { resolve() }) })
  await new Promise<void>(resolve => { iam.close(() => { resolve() }) })
  rmSync(dir, { recursive: true, force: true })
  configureLog({ level })
})

const withSession = async (work: (session: TestBrowserSession) => Promise<void>): Promise<void> => {
  const session = await kit.browser.open()
  try {
    await work(session)
  } finally {
    await session.close()
  }
}

describe('viable-test-kit — browser', () => {
  test('a fresh page has the fixed viewport, locale, time zone and reduced motion', async () => {
    await withSession(async session => {
      await session.goto('/')
      expect(session.page.viewportSize()).toEqual({ width: 1280, height: 800 })
      expect(await session.page.evaluate('navigator.language')).toBe('en-US')
      expect(await session.page.evaluate('Intl.DateTimeFormat().resolvedOptions().timeZone')).toBe('UTC')
      expect(await session.page.evaluate('matchMedia("(prefers-reduced-motion: reduce)").matches')).toBe(true)
    })
  }, 60_000)

  test('a signed-out visitor meets the gate\'s loading state, then the sign-in screen', async () => {
    await withSession(async session => {
      expect(await kit.browser.signedOutGate(session, '/admin')).toEqual({ loading: true, signIn: true })
    })
  }, 60_000)

  test('signs in through the IAM picker by the persona\'s label', async () => {
    await withSession(async session => {
      await kit.signIn(session, 'owner')
      expect(new URL(session.page.url()).pathname).toBe('/admin')
      expect(await session.page.locator('#area').textContent()).toBe('/admin area')
    })
  }, 60_000)

  test('after a signed-out gate, a sign-in without a path starts at that gate — and lands there', async () => {
    await withSession(async session => {
      expect(await kit.browser.signedOutGate(session, '/frontoffice')).toEqual({ loading: true, signIn: true })
      await kit.signIn(session, 'owner')
      expect(new URL(session.page.url()).pathname).toBe('/frontoffice')
      expect(await session.page.locator('#area').textContent()).toBe('/frontoffice area')
    })
    // A `path` still wins over the gate.
    await withSession(async session => {
      await kit.browser.signedOutGate(session, '/frontoffice')
      await kit.signIn(session, 'owner', { path: '/admin' })
      expect(await session.page.locator('#area').textContent()).toBe('/admin area')
    })
  }, 60_000)

  test('signs in from the open page\'s header: in that page\'s app, landing where the app returns — never at the persona\'s own area', async () => {
    await withSession(async session => {
      await session.goto('/?guest')
      await kit.signIn(session, 'owner', { from: 'header' })
      expect(new URL(session.page.url()).pathname).toBe('/')
      expect(await session.page.locator('button[data-header-action]').textContent()).toBe('Log out')
      expect(await session.page.locator('#area').count()).toBe(0)
    })
    // A page with no such control, and a `path` beside it, are the test's mistake — said at once.
    await withSession(async session => {
      await session.goto('/data.json')
      const failure = await kit.signIn(session, 'owner', { from: 'header', timeoutMs: 1_000 }).then(() => null, (error: unknown) => error)
      expect(failure).toBeInstanceOf(TestKitMisconfigured)
      expect((failure as Error).message).toContain('shows no header "Sign in"')
      await expect(kit.signIn(session, 'owner', { from: 'header', path: '/admin' })).rejects.toBeInstanceOf(TestKitMisconfigured)
    })
    await withSession(async session => {
      await expect(kit.signIn(session, 'owner', { from: 'header', timeoutMs: 1_000 })).rejects.toBeInstanceOf(TestKitMisconfigured)
    })
  }, 60_000)

  test('signs in by login_hint auto-approval', async () => {
    await withSession(async session => {
      await kit.signIn(session, 'user')
      expect(hints).toContain('user')
      expect(await session.page.locator('#area').count()).toBe(1)
    })
  }, 60_000)

  test('a persona without an identity is refused; the guest is left as it is', async () => {
    await withSession(async session => {
      await expect(kit.signIn(session, 'operator')).rejects.toBeInstanceOf(TestKitMisconfigured)
      await kit.signIn(session, 'guest')
    })
  }, 60_000)

  test('waits out a dialog\'s entry animation, closes it, and clicks outside it', async () => {
    await withSession(async session => {
      await session.goto('/dialog')
      const dialogs = kit.browser.dialogs(session)
      const dialog = await dialogs.wait({ name: 'Edit task' })
      expect(await session.page.evaluate('window.__ended')).toBe(true)
      await dialogs.close(dialog)
      expect(await session.page.locator('[role="dialog"]').count()).toBe(0)

      await session.goto('/dialog')
      await dialogs.clickOutside()
      expect(await session.page.locator('[role="dialog"]').count()).toBe(0)
    })
  }, 60_000)

  test('captures screenshot, console and network into the artifacts sidecar the executor reads', async () => {
    await withSession(async session => {
      await kit.signIn(session, 'owner')
      const saved = await kit.browser.capture(session, 'owner sees the admin area [AC:US-1/C1]', 'tests/e2e/admin.test.ts')

      expect(saved.map(artifact => artifact.kind)).toEqual(['screenshot', 'aria', 'console', 'network'])
      const sidecar = JSON.parse(readFileSync(join(artifacts, TEST_ARTIFACTS_SIDECAR), 'utf8')) as TestArtifactsSidecar
      expect(sidecar.version).toBe(1)
      expect(sidecar.artifacts).toHaveLength(4)
      expect(sidecar.artifacts[0]).toMatchObject({ name: 'owner sees the admin area [AC:US-1/C1]', file: 'tests/e2e/admin.test.ts', kind: 'screenshot' })
      for (const artifact of sidecar.artifacts) expect(existsSync(artifact.path)).toBe(true)
      const tree = readFileSync(sidecar.artifacts[1]!.path, 'utf8')
      expect(tree.startsWith('# the page at ')).toBe(true)
      expect(tree).not.toContain('?')
      const lines = JSON.parse(readFileSync(sidecar.artifacts[2]!.path, 'utf8')) as { text: string }[]
      expect(lines.some(line => line.text === 'harness ready')).toBe(true)
      const exchanges = JSON.parse(readFileSync(sidecar.artifacts[3]!.path, 'utf8')) as { url: string }[]
      expect(exchanges.every(exchange => !exchange.url.includes('?'))).toBe(true)
    })
  }, 60_000)
})

describe('viable-test-kit — the return after a sign-in', () => {
  test('a gate deep in a second app on the same host is where the sign-in returns', async () => {
    await withSession(async session => {
      expect(await kit.browser.signedOutGate(session, '/admin/board/42')).toEqual({ loading: true, signIn: true })
      await kit.signIn(session, 'owner')
      expect(new URL(session.page.url()).pathname).toBe('/admin/board/42')
      expect(await session.page.locator('#area').textContent()).toBe('/admin/board/42 area')
    })
  }, 60_000)

  test('another context acting on / meanwhile leaves the deep return as it was', async () => {
    await withSession(async session => {
      await kit.browser.signedOutGate(session, '/admin/reports/7/')
      const other = await kit.browser.open()
      try {
        await other.goto('/')
        await kit.signIn(other, 'owner')
        expect(new URL(other.page.url()).pathname).toBe('/admin')
      } finally {
        await other.close()
      }
      // The trailing slash of the gate's path is ignored; nothing else is.
      await kit.signIn(session, 'owner')
      expect(await session.page.locator('#area').textContent()).toBe('/admin/reports/7/ area')
    })
  }, 60_000)

  test('the app\'s consent step after the sign-in is answered first: the person is returned to the place after it', async () => {
    await withSession(async session => {
      expect((await kit.browser.signedOutGate(session, '/studio/board/7')).signIn).toBe(true)
      await kit.signIn(session, 'owner')
      expect(new URL(session.page.url()).pathname).toBe('/studio/board/7')
      expect(await session.page.locator('#area').textContent()).toBe('/studio/board/7 area')
    })
    // The same from a path the test names, with no gate before it.
    await withSession(async session => {
      await kit.signIn(session, 'owner', { path: '/studio/reports' })
      expect(new URL(session.page.url()).pathname).toBe('/studio/reports')
    })
  }, 60_000)

  test('an app that loses the place after its consent step still fails the sign-in, naming the step in the trail', async () => {
    await withSession(async session => {
      await kit.browser.signedOutGate(session, '/studio/lost/3')
      const failure = await kit.signIn(session, 'owner').then(() => null, (error: unknown) => error)

      expect(failure).toBeInstanceOf(TestKitReturnLost)
      const lost = failure as TestKitReturnLost
      expect({ expected: lost.expected, landed: lost.landed }).toEqual({ expected: '/studio/lost/3', landed: '/' })
      expect(lost.trail).toContain(`${webOrigin}/consent/marketing`)
    })
  }, 60_000)

  test('a dispatcher that drops the record fails the sign-in at once, naming both paths and the trail', async () => {
    await withSession(async session => {
      await kit.browser.signedOutGate(session, '/admin/board/9?drop=1')
      const started = Date.now()
      const failure = await kit.signIn(session, 'owner').then(() => null, (error: unknown) => error)

      expect(failure).toBeInstanceOf(TestKitReturnLost)
      const lost = failure as TestKitReturnLost
      expect({ expected: lost.expected, landed: lost.landed }).toEqual({ expected: '/admin/board/9', landed: '/admin/' })
      expect(lost.message).toContain('/admin/board/9')
      expect(lost.trail).toContain(`${webOrigin}/admin/dispatcher`)
      expect(lost.trail).toContain(`${iamOrigin}/auth`)
      expect(lost.trail[lost.trail.length - 1]).toBe(`${webOrigin}/admin/`)
      expect([lost.message, ...lost.trail].some(text => text.includes('?') || text.includes('code'))).toBe(false)
      // Well before the 30 s a locator of the expected page would have waited.
      expect(Date.now() - started).toBeLessThan(20_000)
    })
  }, 60_000)

  test('kit.browser.test saves the lost return\'s navigation trail beside the other artifacts', async () => {
    const root = mkdtempSync(join(tmpdir(), 'viable-test-kit-return-'))
    const spec = join(root, 'lost.test.ts')
    writeFileSync(spec, `
      import { createTestBrowserKit } from ${JSON.stringify(join(import.meta.dir, '../src/browser.ts'))}
      const browser = createTestBrowserKit({
        apps: () => [{ name: 'main', webUrl: ${JSON.stringify(webOrigin)}, apiUrl: ${JSON.stringify(`${webOrigin}/api`)} }],
        personas: () => [], identities: ${JSON.stringify(join(dir, 'identities.json'))}, artifacts: ${JSON.stringify(join(root, 'artifacts'))},
        chromiumArgs: ['--disable-dev-shm-usage', '--disable-gpu'],
      })
      browser.test('the owner returns to the board', async session => {
        await browser.signedOutGate(session, '/admin/board/9?drop=1')
        await browser.signIn(session, 'owner')
      })
    `)
    try {
      const child = Bun.spawn(['bun', 'test', spec], { cwd: join(import.meta.dir, '..'), stdout: 'pipe', stderr: 'pipe' })
      expect(await child.exited).toBe(1)
      const sidecar = JSON.parse(readFileSync(join(root, 'artifacts', TEST_ARTIFACTS_SIDECAR), 'utf8')) as TestArtifactsSidecar

      expect(sidecar.artifacts.map(artifact => artifact.kind)).toEqual(['screenshot', 'aria', 'console', 'network', 'log'])
      const log = sidecar.artifacts.find(artifact => artifact.kind === 'log')!
      expect(log.path.endsWith(TEST_NAVIGATION_FILE)).toBe(true)
      const at = existsSync(log.path) ? log.path : join(import.meta.dir, '..', log.path)
      const navigation = JSON.parse(readFileSync(at, 'utf8')) as { expected: string, landed: string, trail: string[] }
      expect(navigation).toMatchObject({ expected: '/admin/board/9', landed: '/admin/' })
      expect(navigation.trail).toContain(`${webOrigin}/admin/dispatcher`)
      expect(navigation.trail.every(entry => !entry.includes('?'))).toBe(true)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }, 60_000)
})

describe('viable-test-kit — cookie consent', () => {
  const consentOf = async (session: TestBrowserSession): Promise<{ marked: string | null, dialogs: number, stored: string | null }> => ({
    marked: await session.page.evaluate('document.documentElement.getAttribute("data-consent")') as string | null,
    dialogs: await session.page.locator('[data-consent-dialog]').count(),
    stored: await session.page.evaluate(`localStorage.getItem(${JSON.stringify(CONSENT_KEY)})`) as string | null,
  })

  test('a consent dialog the sign-in lands on is accepted, however long the cold app takes to settle', async () => {
    await withSession(async session => {
      // The gate settles without a dialog; the landing locates past test-ui's 5 s look, then asks.
      await kit.signIn(session, 'owner', { path: '/desk' })
      expect(await session.page.locator('#area').textContent()).toBe('/desk area')
      expect(await consentOf(session)).toMatchObject({ marked: 'decided', dialogs: 0 })
      expect((await consentOf(session)).stored).not.toBeNull()
    })
  }, 60_000)

  test('after a sign-in, a goto to another app\'s path accepts the consent dialog it shows', async () => {
    await withSession(async session => {
      await kit.signIn(session, 'owner')
      expect(new URL(session.page.url()).pathname).toBe('/admin')
      await session.goto('/hall')
      expect(await consentOf(session)).toMatchObject({ marked: 'decided', dialogs: 0 })
      expect(await session.page.getByRole('heading', { name: 'Hall /hall' }).count()).toBe(1)
    })
  }, 60_000)

  test('a goto to a page that marks a settled decision returns at once; a JSON answer is not waited on', async () => {
    await withSession(async session => {
      await session.goto('/hall')
      expect((await consentOf(session)).marked).toBe('decided')

      let started = Date.now()
      await session.goto('/hall/board')
      expect(Date.now() - started).toBeLessThan(HALL_CONSENT_MS)
      expect(await consentOf(session)).toMatchObject({ marked: 'decided', dialogs: 0 })

      started = Date.now()
      await session.goto('/data.json')
      expect(Date.now() - started).toBeLessThan(HALL_CONSENT_MS)
    })
  }, 60_000)

  test('the opt-out leaves the consent dialog to the test — for the session, and for one goto', async () => {
    const session = await kit.browser.open({ consent: 'ignore' })
    try {
      await session.goto('/hall')
      await session.page.locator('[data-consent-dialog]').waitFor({ state: 'visible', timeout: 5_000 })
      expect(await consentOf(session)).toEqual({ marked: 'open', dialogs: 1, stored: null })
    } finally {
      await session.close()
    }
    await withSession(async session => {
      await session.goto('/hall', { consent: 'ignore' })
      await session.page.locator('[data-consent-dialog]').waitFor({ state: 'visible', timeout: 5_000 })
      expect(await consentOf(session)).toEqual({ marked: 'open', dialogs: 1, stored: null })
    })
  }, 60_000)
})

describe('viable-test-kit — capture', () => {
  test('a tab the page opens is captured too: its console and network, URLs without query or fragment', async () => {
    await withSession(async session => {
      await session.goto('/opener')
      const popup = session.context.waitForEvent('page')
      await session.page.getByRole('button', { name: 'Open' }).click()
      await (await popup).waitForResponse(response => response.url().includes('/child-data'))

      expect(session.console()).toContainEqual(expect.objectContaining({ type: 'error', text: 'child failed' }))
      const child = session.network().find(entry => entry.url.endsWith('/child-data'))
      expect(child).toMatchObject({ method: 'GET', url: `${webOrigin}/child-data`, status: 200, resource: 'fetch' })
      expect(session.network().every(entry => !entry.url.includes('?') && !entry.url.includes('#'))).toBe(true)
    })
  }, 60_000)

  test('a refused call keeps why: the error\'s own message without its stack, or the head of what it answered', async () => {
    await withSession(async session => {
      await session.goto('/refusing')
      await session.page.waitForFunction(() => document.title === 'asked')
      const answerOf = (path: string): string | undefined => session.network().find(entry => entry.url.endsWith(path))?.answer
      for (let waited = 0; waited < 5_000 && answerOf('/refused-plainly') == null; waited += 50) await Bun.sleep(50)

      expect(answerOf('/refused-note')).toBe('record-conflict:The note is archived')
      expect(answerOf('/refused-plainly')).toStartWith('Too many notes nnn')
      expect(answerOf('/refused-plainly')).toHaveLength(301)
      expect(answerOf('/refusing')).toBeUndefined()
    })
  }, 60_000)
})

describe('viable-test-kit — a failing test with more than one session', () => {
  test('its evidence shows every page it had open, the newest first, with the calls of all of them', async () => {
    const root = mkdtempSync(join(tmpdir(), 'viable-test-kit-sessions-'))
    const spec = join(root, 'two.test.ts')
    writeFileSync(spec, `
      import { createTestBrowserKit } from ${JSON.stringify(join(import.meta.dir, '../src/browser.ts'))}
      const browser = createTestBrowserKit({
        apps: () => [{ name: 'main', webUrl: ${JSON.stringify(webOrigin)}, apiUrl: ${JSON.stringify(`${webOrigin}/api`)} }],
        personas: () => [], artifacts: ${JSON.stringify(join(root, 'artifacts'))},
        chromiumArgs: ['--disable-dev-shm-usage', '--disable-gpu'],
      })
      browser.test('the owner sees the note', async session => {
        await session.goto('/dialog')
        const owner = await browser.open()
        await owner.goto('/opener')
        await owner.page.getByRole('button', { name: 'Open' }).waitFor()
        throw new Error('the note is not there')
      })
    `)
    try {
      const child = Bun.spawn(['bun', 'test', spec], { cwd: join(import.meta.dir, '..'), stdout: 'pipe', stderr: 'pipe' })
      expect(await child.exited).toBe(1)
      const sidecar = JSON.parse(readFileSync(join(root, 'artifacts', TEST_ARTIFACTS_SIDECAR), 'utf8')) as TestArtifactsSidecar
      const pathOf = (kind: string): string => join(import.meta.dir, '..', sidecar.artifacts.find(artifact => artifact.kind === kind)!.path)
      const read = (kind: string): string => readFileSync(existsSync(pathOf(kind)) ? pathOf(kind) : sidecar.artifacts.find(artifact => artifact.kind === kind)!.path, 'utf8')

      expect(sidecar.artifacts.map(artifact => artifact.kind)).toEqual(['screenshot', 'aria', 'console', 'network'])
      const tree = read('aria')
      expect(tree.match(/^# .* at .*$/gm)!.map(line => new URL(line.split(' at ')[1]!).pathname)).toEqual(['/opener', '/dialog'])
      const visited = (JSON.parse(read('network')) as { url: string }[]).map(entry => new URL(entry.url).pathname)
      expect(visited).toContain('/dialog')
      expect(visited).toContain('/opener')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }, 60_000)
})

describe('viable-test-kit — a test that fails in a session it closes itself', () => {
  test('its evidence shows the page that session was on, and says a page the app drew nothing on is blank', async () => {
    const root = mkdtempSync(join(tmpdir(), 'viable-test-kit-closed-'))
    const spec = join(root, 'closed.test.ts')
    writeFileSync(spec, `
      import { createTestBrowserKit } from ${JSON.stringify(join(import.meta.dir, '../src/browser.ts'))}
      const browser = createTestBrowserKit({
        apps: () => [{ name: 'main', webUrl: ${JSON.stringify(webOrigin)}, apiUrl: ${JSON.stringify(`${webOrigin}/api`)} }],
        personas: () => [], artifacts: ${JSON.stringify(join(root, 'artifacts'))},
        chromiumArgs: ['--disable-dev-shm-usage', '--disable-gpu'],
      })
      browser.test('the desk prepares the request', async () => {
        const helper = await browser.open()
        try {
          await helper.goto('/opener')
          throw new Error('the request cannot be prepared')
        } finally { await helper.close() }
      })
      browser.test('the desk sees the request', async session => {
        await session.goto('/opener')
        await session.page.evaluate(() => { document.body.innerHTML = '' })
        throw new Error('the request is not there')
      })
    `)
    try {
      const child = Bun.spawn(['bun', 'test', spec], { cwd: join(import.meta.dir, '..'), stdout: 'pipe', stderr: 'pipe' })
      expect(await child.exited).toBe(1)
      const sidecar = JSON.parse(readFileSync(join(root, 'artifacts', TEST_ARTIFACTS_SIDECAR), 'utf8')) as TestArtifactsSidecar
      const treeOf = (name: string): string => {
        const { path } = sidecar.artifacts.find(artifact => artifact.kind === 'aria' && artifact.name === name)!
        const local = join(import.meta.dir, '..', path)

        return readFileSync(existsSync(local) ? local : path, 'utf8')
      }

      // The test's own page was never opened: only the helper's tells where it stopped.
      const helper = treeOf('the desk prepares the request')
      expect(helper.match(/^# the page at .*$/gm)).toHaveLength(1)
      expect(helper).toContain('/opener (as it was when the test closed its session')
      expect(helper).toContain('button "Open"')
      expect(treeOf('the desk sees the request')).toBe(`# the page at ${webOrigin}/opener\n# blank: nothing is drawn on it\n`)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }, 60_000)
})

describe('viable-test-kit — artifacts without a browser', () => {
  test('a blank VIABLE_TEST_ARTIFACTS is unset: artifacts go to the default folder, never the project root', async () => {
    const root = mkdtempSync(join(tmpdir(), 'viable-test-kit-blank-artifacts-'))
    const cwd = process.cwd()
    const saved = process.env[TestEnv.Artifacts]
    process.env[TestEnv.Artifacts] = '   '
    process.chdir(root)
    try {
      const browser = createTestBrowserKit({ apps: () => [], personas: () => [] })
      const closed = { page: { isClosed: () => true }, console: () => [], network: () => [] } as unknown as TestBrowserSession
      const written = await browser.capture(closed, 'a blank artifacts variable', 'tests/e2e/blank.test.ts')

      expect(written.map(artifact => artifact.path.split('/').slice(0, -2).join('/'))).toEqual([TEST_ARTIFACTS_DEFAULT_DIR, TEST_ARTIFACTS_DEFAULT_DIR])
      expect(existsSync(join(root, TEST_ARTIFACTS_SIDECAR))).toBe(false)
      expect(existsSync(join(root, TEST_ARTIFACTS_DEFAULT_DIR, TEST_ARTIFACTS_SIDECAR))).toBe(true)
    } finally {
      process.chdir(cwd)
      if (saved == null) delete process.env[TestEnv.Artifacts]
      else process.env[TestEnv.Artifacts] = saved
      rmSync(root, { recursive: true, force: true })
    }
  })
})
