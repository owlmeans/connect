import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { configureLog, logConfig } from '@owlmeans/log'
import { TestEnv, TestLevel } from '@owlmeans/viable-common'
import { testEnvHelper } from '../src/env.js'
import { TestKitMisconfigured } from '../src/errors.js'
import { startFakeModel } from '../src/model.js'
import { preloadHelper } from '../src/preload/install.js'

/** The environment table read per level, and how a preload settles its model. Offline (loopback only). */

const saved = { url: process.env[TestEnv.ModelUrl], key: process.env[TestEnv.ModelKey] }
const stops: (() => Promise<void>)[] = []
let level: ReturnType<typeof logConfig>['level']
beforeAll(() => { level = logConfig().level; configureLog({ level: 'silent' }) })
afterAll(async () => {
  configureLog({ level })
  for (const stop of stops) await stop()
  for (const [name, value] of [[TestEnv.ModelUrl, saved.url], [TestEnv.ModelKey, saved.key]] as const) {
    if (value == null) delete process.env[name]
    else process.env[name] = value
  }
})

describe('viable-test-kit — environment', () => {
  test('reads every variable and names the ones the level misses', () => {
    const apps = [{ name: 'main', webUrl: 'http://127.0.0.1:5173', apiUrl: 'http://127.0.0.1:3000/api' }]
    const env = testEnvHelper.read(TestLevel.Integration, {
      [TestEnv.ModelUrl]: 'http://127.0.0.1:4010/v1',
      [TestEnv.Apps]: JSON.stringify({ apps }),
      [TestEnv.DbSchema]: 'test_integration',
      [TestEnv.ChromiumArgs]: '--disable-dev-shm-usage  --disable-gpu',
      // The stack marker (`TestEnv.Stack`): carried, so never missing.
      VIABLE_TEST_STACK: '1',
    })

    expect(env.apps).toEqual(apps)
    expect(env.dbSchema).toBe('test_integration')
    expect(env.chromiumArgs).toEqual(['--disable-dev-shm-usage', '--disable-gpu'])
    // Integration gets the sign-in identities too (`kit.api.signedIn`): a run without a test sign-in service misses them.
    expect(env.missing).toEqual([TestEnv.ModelKey, TestEnv.ProbeTicket, TestEnv.Identities, TestEnv.Artifacts])
    expect(testEnvHelper.read(TestLevel.Unit, {}).missing).toEqual([TestEnv.ModelUrl, TestEnv.ModelKey, TestEnv.Artifacts])
  })

  test('picks an app by name, else the stack\'s first — the app the run is about — and refuses what is not a stack', () => {
    const apps = [
      { name: 'shop', webUrl: 'http://127.0.0.1:5174/shop', apiUrl: 'http://127.0.0.1:3010/shop/api' },
      { name: 'main', webUrl: 'http://127.0.0.1:5173', apiUrl: 'http://127.0.0.1:3000/api' },
    ]

    // A stack brought up for `shop` lists it first: a test that names no app reaches it, not `main`.
    expect(testEnvHelper.app(apps).name).toBe('shop')
    expect(testEnvHelper.app([...apps].reverse()).name).toBe('main')
    expect(testEnvHelper.app(apps, 'shop').name).toBe('shop')
    expect(() => testEnvHelper.app(apps, 'nope')).toThrow(TestKitMisconfigured)
    expect(() => testEnvHelper.app([])).toThrow(TestKitMisconfigured)
    expect(() => testEnvHelper.apps('{"apps":[{"name":1}]}')).toThrow(TestKitMisconfigured)
    expect(testEnvHelper.apps('')).toEqual([])
  })
})

describe('viable-test-kit — preload model', () => {
  test('without a model URL: serves the fake on a free port and hands its URL and key to the code under test', async () => {
    const settled = await preloadHelper.model(undefined, undefined)
    stops.push(async () => { await settled.stop?.() })

    expect(settled.handle.scripted).toBe(true)
    expect(process.env[TestEnv.ModelUrl]).toBe(settled.handle.url)
    expect(process.env[TestEnv.ModelUrl]).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/v1$/)
    expect(process.env[TestEnv.ModelKey]).toStartWith('scripted-')
  })

  test('with the executor\'s URL: serves the fake on exactly that port, under /v1, with that key', async () => {
    const probe = await startFakeModel()
    const port = probe.port
    await probe.stop()
    const url = `http://127.0.0.1:${port}/v1`
    const settled = await preloadHelper.model(url, 'scripted-run-1')
    stops.push(async () => { await settled.stop?.() })

    expect(settled.handle.url).toBe(url)
    await settled.handle.script([{ reply: 'ok' }])
    const response = await fetch(`${url}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer scripted-run-1' },
      body: JSON.stringify({ model: 'm', messages: [{ role: 'user', content: 'hi' }] }),
    })
    expect(response.status).toBe(200)

    // A second process on the same port reaches it through the control API.
    const second = await preloadHelper.model(url, 'scripted-run-1')
    expect(second.stop).toBeUndefined()
    expect((await second.handle.calls()).map(call => call.status)).toEqual([200])
  })

  test('a relay or a foreign server on the port: scripting refuses, nothing is recorded', async () => {
    const relay = await preloadHelper.model('http://relay.example.test/v1', 'token')
    expect(relay.handle.scripted).toBe(false)
    await expect(relay.handle.script([{ reply: 'x' }])).rejects.toThrow(/relay/)
    expect(await relay.handle.calls()).toEqual([])

    const foreign = createServer((_req, res) => { res.writeHead(200, { 'content-type': 'text/plain' }).end('hello') })
    await new Promise<void>(resolve => { foreign.listen(0, '127.0.0.1', resolve) })
    stops.push(async () => { await new Promise<void>(resolve => { foreign.close(() => { resolve() }) }) })
    const taken = await preloadHelper.model(`http://127.0.0.1:${(foreign.address() as AddressInfo).port}/v1`, undefined)
    expect(taken.handle.scripted).toBe(false)
    await taken.handle.assertScripted()
  })
})

describe('viable-test-kit — the level preload across test files', () => {
  test('a file\'s keep entries script its own tests only: the next file\'s call is refused, not answered by them', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'viable-kit-preload-'))
    stops.push(async () => { rmSync(dir, { recursive: true, force: true }) })
    const access = resolve(import.meta.dir, '../src/kit/access.ts')
    const call = `
const ask = async (text: string): Promise<number> => (await fetch(\`\${testKit().model.url}/chat/completions\`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', authorization: \`Bearer \${process.env.VIABLE_MODEL_KEY}\` },
  body: JSON.stringify({ model: 'm', messages: [{ role: 'user', content: text }] }),
})).status
`
    writeFileSync(join(dir, 'a.spec.ts'), `import { expect, test } from 'bun:test'
import { testKit } from ${JSON.stringify(access)}
${call}
await testKit().model.script([{ when: { contains: 'kept' }, reply: 'from a', keep: true, times: Infinity }])
test('first', async () => { expect(await ask('kept')).toBe(200) })
test('second: kept across the per-test reset', async () => { expect(await ask('kept')).toBe(200) })
`)
    writeFileSync(join(dir, 'b.spec.ts'), `import { expect, test } from 'bun:test'
import { testKit } from ${JSON.stringify(access)}
${call}
test('the file before scripted nothing here', async () => {
  expect(await ask('kept')).toBe(500)
  await testKit().model.reset({ test: true })
})
`)
    const env: Record<string, string | undefined> = { ...process.env }
    for (const name of [TestEnv.ModelUrl, TestEnv.ModelKey, TestEnv.Artifacts]) delete env[name]
    const child = Bun.spawn([process.execPath, 'test', '--preload', resolve(import.meta.dir, '../src/preload/unit.ts'), './a.spec.ts', './b.spec.ts'], {
      cwd: dir, env, stdout: 'pipe', stderr: 'pipe',
    })
    const [code, out, err] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()])

    expect({ code, report: `${out}${err}`.match(/\d+ pass|\d+ fail/g) }).toEqual({ code: 0, report: ['3 pass', '0 fail'] })
  }, 60_000)
})
