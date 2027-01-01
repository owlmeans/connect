import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { configureLog, logConfig } from '@owlmeans/log'
import { createTestDataKit } from '../src/data.js'
import { createTestServerStarter } from '../src/data/upgrade.js'
import { TestKitMisconfigured, TestUpgradeFailed } from '../src/errors.js'

/**
 * `kit.data.upgrade`: rows of before a change, and the application's start that brings them over it. The start runs against
 * small servers written here; the tables against a throwaway Postgres on this machine, named by `POSTGRES_URL` (loopback only).
 */

/** A server that answers its health as a generated api does, after `body` ran. */
const SERVER = (body: string): string => `
  let phase = 'initializing', error
  const server = Bun.serve({ port: Number(process.env.BACKEND_PORT), hostname: '127.0.0.1', fetch: request => new URL(request.url).pathname === '/api/healtz'
    ? Response.json({ phase, error, bootId: process.env.BACKEND_BOOT_ID }) : new Response('', { status: 503 }) })
  const ready = () => { phase = 'ready' }
  const fail = reason => { phase = 'failed'; error = reason }
  ${body}
`

const roots: string[] = []
const treeOf = (body: string, dir = 'sources/api'): string => {
  const root = mkdtempSync(join(tmpdir(), 'kit-upgrade-'))
  roots.push(root)
  mkdirSync(join(root, dir, 'dist'), { recursive: true })
  writeFileSync(join(root, dir, 'dist', 'index.js'), SERVER(body))

  return root
}

let level: ReturnType<typeof logConfig>['level']
beforeAll(() => { level = logConfig().level; configureLog({ level: 'silent' }) })
afterAll(() => {
  configureLog({ level })
  for (const root of roots) rmSync(root, { recursive: true, force: true })
})

describe('viable-test-kit — one start of the application over a schema', () => {
  const starter = createTestServerStarter()
  const over = { url: 'postgres://nobody@127.0.0.1:1/none', schema: 'test_e2e' }

  test('it is given the schema and the database, and is gone once it was ready', async () => {
    const root = treeOf(`await Bun.write('seen.json', JSON.stringify({ schema: process.env.DATABASE_SCHEMA, url: process.env.DATABASE_URL,
      port: process.env.BACKEND_PORT, secret: (process.env.APP_SECRET ?? '').length, pid: process.pid })); ready()`)
    await starter.once({ ...over, root })
    const seen = await Bun.file(join(root, 'sources/api/seen.json')).json() as { schema: string, url: string, port: string, secret: number, pid: number }

    expect(seen).toMatchObject({ schema: 'test_e2e', url: over.url })
    expect(seen.secret).toBeGreaterThanOrEqual(32)
    expect(() => process.kill(seen.pid, 0)).toThrow()
  })

  test('the reason it gives for not starting is the error', async () => {
    const root = treeOf('fail(\'column "topic" contains null values\')')

    await expect(starter.once({ ...over, root })).rejects.toThrow(/contains null values/)
    await expect(starter.once({ ...over, root })).rejects.toBeInstanceOf(TestUpgradeFailed)
  })

  test('one that ends by itself is told with its last words', async () => {
    const root = treeOf('console.error(\'cannot bind\'); process.exit(3)')

    await expect(starter.once({ ...over, root })).rejects.toThrow(/ended by itself \(3\)\ncannot bind/)
  })

  test('one that never gets ready is stopped', async () => {
    const root = treeOf('await Bun.write(\'pid\', String(process.pid)); process.on(\'SIGTERM\', () => {})')

    await expect(starter.once({ ...over, root, timeoutMs: 1_500 })).rejects.toThrow(/did not become ready in time/)
    const pid = Number(await Bun.file(join(root, 'sources/api/pid')).text())
    expect(() => process.kill(pid, 0)).toThrow()
  }, 15_000)

  test('an application with no main app starts another of its apps; one that is not built says so', async () => {
    await starter.once({ ...over, root: treeOf('ready()', 'sources/admin-api'), apps: ['admin'] })

    await expect(starter.once({ ...over, root: tmpdir(), apps: ['admin'] })).rejects.toThrow(TestKitMisconfigured)
  })
})

const url = ((): string | null => {
  const value = process.env.POSTGRES_URL?.trim()
  if (value == null || value === '') return null

  return ['127.0.0.1', 'localhost'].includes(new URL(value).hostname) ? value : null
})()

describe.skipIf(url == null)('viable-test-kit — rows of before a change', () => {
  const schema = `test_up_${Math.random().toString(36).slice(2, 10)}`
  const starts: string[] = []
  let refuse: string | null = null
  const kit = createTestDataKit({
    url: url ?? '', schema,
    server: { once: async start => {
      starts.push(start.schema)
      if (refuse != null) throw new TestUpgradeFailed(refuse)
      await kit.query("UPDATE note SET topic = 'Home' WHERE topic NOT IN ('Work', 'Home')")
      await kit.query("INSERT INTO _owlmeans_migrations VALUES ('note', '0001-topics')")
    } },
  })
  const old = async (query: (sql: string, params?: readonly unknown[]) => Promise<unknown>): Promise<void> => {
    await query('ALTER TABLE note DROP CONSTRAINT note_topic')
    await query("INSERT INTO note (id, topic) VALUES (1, 'Garden'), (2, 'Work')")
  }

  beforeEach(async () => {
    starts.length = 0
    refuse = null
    await kit.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`)
    await kit.query(`CREATE SCHEMA "${schema}"`)
    await kit.query("CREATE TABLE note (id int PRIMARY KEY, topic text NOT NULL, CONSTRAINT note_topic CHECK (topic IN ('Work', 'Home')))")
    await kit.query('CREATE TABLE _owlmeans_migrations (alias text, name text)')
    await kit.query("INSERT INTO _owlmeans_migrations VALUES ('note', '0001-topics')")
  })
  afterAll(async () => {
    await kit.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`)
    await kit.close()
  })

  test('the old rows are written over the old tables, and the start brings them over', async () => {
    await kit.upgrade({ migrations: ['0001-topics'], before: async ({ query }) => { await old(query) } })

    expect(starts).toEqual([schema])
    expect((await kit.query('SELECT id, topic FROM note ORDER BY id')).rows).toEqual([{ id: 1, topic: 'Home' }, { id: 2, topic: 'Work' }])
  })

  test('a migration that was never applied is named with those that were, and nothing changes', async () => {
    await expect(kit.upgrade({ migrations: ['0001-topics', '0002-none'], before: async () => {} })).rejects.toThrow(/"0002-none".*0001-topics/)

    expect(starts).toEqual([])
    expect((await kit.query('SELECT name FROM _owlmeans_migrations')).rowCount).toBe(1)
  })

  test('what `before` could not finish is taken back whole, and nothing is started', async () => {
    await expect(kit.upgrade({ migrations: ['0001-topics'], before: async ({ query }) => { await old(query); await query('SELECT 1/0') } })).rejects.toThrow(/division/)

    expect(starts).toEqual([])
    expect((await kit.query('SELECT id FROM note')).rowCount).toBe(0)
    await expect(kit.query("INSERT INTO note VALUES (3, 'Garden')")).rejects.toThrow(/note_topic/)
  })

  test('an application that does not start is told with its reason', async () => {
    refuse = 'check constraint "note_topic" is violated by some row'

    await expect(kit.upgrade({ migrations: ['0001-topics'], before: async ({ query }) => { await old(query) } })).rejects.toThrow(/violated by some row/)
  })
})
