import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { createServer } from 'node:net'
import { join, resolve } from 'node:path'
import { TARGET_APP_API_BASE, TARGET_HEALTH_ROUTE } from '@owlmeans/viable-common'

import { TestKitMisconfigured, TestUpgradeFailed } from '../errors.js'
import { TEST_DATABASE_URL_ENV } from './consts.js'
import {
  TEST_API_BASE_ENV, TEST_API_DIR, TEST_API_PORT_ENV, TEST_API_SCHEMA_ENV, TEST_API_SCRIPT, TEST_API_SECRET_ENV, TEST_APP_API_SUFFIX,
  TEST_UPGRADE_ASK_MS, TEST_UPGRADE_LOG_CHARS, TEST_UPGRADE_MARKER, TEST_UPGRADE_POLL_MS, TEST_UPGRADE_START_MS, TEST_UPGRADE_STOP_MS,
} from './upgrade/consts.js'
import type { TestServerStart, TestServerStarter } from './upgrade/types.js'

/**
 * The application's own server, started once more beside the running stack and over the same schema: what a release does to
 * stored data happens in a start alone — the pending migrations, then the tables —, and a stack that is up has it behind it.
 */
export const createTestServerStarter = (): TestServerStarter => {
  const wait = async (ms: number): Promise<void> => { await new Promise(done => { setTimeout(done, ms) }) }

  const dirOf = ({ root, apps }: TestServerStart): string => {
    const base = resolve(root ?? process.cwd())
    const dirs = [TEST_API_DIR, ...(apps ?? []).map(app => `sources/${app}${TEST_APP_API_SUFFIX}`)]
    const found = dirs.find(dir => existsSync(join(base, dir, TEST_API_SCRIPT)))
    if (found == null) throw new TestKitMisconfigured(`no built server to start: ${dirs.map(dir => `${dir}/${TEST_API_SCRIPT}`).join(', ')}`)

    return join(base, found)
  }

  const freePort = async (): Promise<number> => await new Promise((done, failed) => {
    const probe = createServer()
    probe.once('error', failed)
    probe.listen(0, () => {
      const address = probe.address()
      probe.close(() => {
        if (address != null && typeof address === 'object') done(address.port)
        else failed(new Error('no free port'))
      })
    })
  })

  /** What the process says of its start; `null` — nothing yet, or another process answered. */
  const asked = async (port: number, bootId: string): Promise<{ phase?: unknown, error?: unknown } | null> => {
    try {
      const answer = await fetch(`http://127.0.0.1:${port}/${TARGET_APP_API_BASE}/${TARGET_HEALTH_ROUTE}`, { signal: AbortSignal.timeout(TEST_UPGRADE_ASK_MS) })
      const health = await answer.json() as { phase?: unknown, error?: unknown, bootId?: unknown }

      return health.bootId === bootId ? health : null
    } catch {
      return null
    }
  }

  const end = async (child: ChildProcess): Promise<void> => {
    if (child.exitCode != null || child.signalCode != null) return
    const ended = new Promise<void>(done => { child.once('exit', () => { done() }) })
    child.kill('SIGTERM')
    await Promise.race([ended, wait(TEST_UPGRADE_STOP_MS)])
    if (child.exitCode != null || child.signalCode != null) return
    child.kill('SIGKILL')
    await ended
  }

  const once: TestServerStarter['once'] = async start => {
    const cwd = dirOf(start)
    const port = await freePort()
    const bootId = randomBytes(8).toString('hex')
    let said = ''
    let gone: string | null = null
    const child = spawn('bun', [TEST_API_SCRIPT, TEST_UPGRADE_MARKER], {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        // A server that seals what it stores refuses to start without a secret; the stack's own is not a test's to know.
        [TEST_API_SECRET_ENV]: randomBytes(32).toString('hex'),
        ...process.env,
        [TEST_DATABASE_URL_ENV]: start.url,
        [TEST_API_SCHEMA_ENV]: start.schema,
        [TEST_API_PORT_ENV]: `${port}`,
        [TEST_API_BASE_ENV]: TARGET_APP_API_BASE,
        BACKEND_BOOT_ID: bootId,
      },
    })
    const heard = (chunk: Buffer): void => { said = (said + chunk.toString()).slice(-TEST_UPGRADE_LOG_CHARS) }
    child.stdout?.on('data', heard)
    child.stderr?.on('data', heard)
    child.once('error', error => { gone = `it could not be started: ${error.message}` })
    child.once('exit', code => { gone ??= `it ended by itself (${code ?? 'killed'})` })
    const failed = (why: string): TestUpgradeFailed => new TestUpgradeFailed(said.trim() !== '' ? `${why}\n${said.trim()}` : why)
    try {
      const until = Date.now() + (start.timeoutMs ?? TEST_UPGRADE_START_MS)
      while (Date.now() < until) {
        if (gone != null) throw failed(gone)
        const health = await asked(port, bootId)
        if (health?.phase === 'ready') return
        if (health?.phase === 'failed') throw failed(typeof health.error === 'string' ? health.error : 'it gave no reason')
        await wait(TEST_UPGRADE_POLL_MS)
      }
      throw failed('it did not become ready in time')
    } finally {
      await end(child)
    }
  }

  return { once }
}

export const testServerStarter = createTestServerStarter()
