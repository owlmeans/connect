import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import pg from 'pg'
import { configureLog, logConfig } from '@owlmeans/log'
import { createTestDataKit } from '../src/data.js'
import { TestKitMisconfigured } from '../src/errors.js'

/**
 * `reset()` against the local test Postgres container. Env-gated: runs only when the viable checkout's
 * `tmp/e2e/host.env` exists and names `POSTGRES_URL` (its value is read, never printed).
 */

/** `tmp/e2e/host.env` of the nearest checkout above the working directory (logical or physical). */
const hostEnv = (): string | null => {
  for (const start of [process.env.PWD, process.cwd(), import.meta.dir]) {
    for (let dir = start != null ? resolve(start) : null; dir != null; dir = dirname(dir) === dir ? null : dirname(dir)) {
      const candidate = join(dir, 'tmp', 'e2e', 'host.env')
      if (existsSync(candidate)) return candidate
    }
  }

  return null
}

const postgresUrl = (): string | null => {
  const path = hostEnv()
  if (path == null) return null
  const line = readFileSync(path, 'utf8').split('\n').find(entry => entry.startsWith('POSTGRES_URL='))
  const value = line?.slice('POSTGRES_URL='.length).trim().replace(/^["']|["']$/g, '')
  if (value == null || value === '') return null
  try {
    // Only the loopback test container — never a database elsewhere.
    const parsed = new URL(value)

    return ['127.0.0.1', 'localhost'].includes(parsed.hostname) ? value : null
  } catch {
    return null
  }
}

const url = postgresUrl()

if (url == null) {
  describe('viable-test-kit — data reset', () => {
    test.skip('skipped: tmp/e2e/host.env with POSTGRES_URL is not present', () => {})
  })
} else {
  const schema = `test_kit_${Math.random().toString(36).slice(2, 10)}`
  const admin = createTestDataKit({ url, schema })
  let level: ReturnType<typeof logConfig>['level']

  beforeAll(async () => {
    level = logConfig().level
    configureLog({ level: 'silent' })
    // The schema is created through a kit whose search_path names it before it exists — harmless.
    await admin.query(`CREATE SCHEMA "${schema}"`)
    await admin.query(`CREATE TABLE "${schema}".task (id serial PRIMARY KEY, title text NOT NULL)`)
    await admin.query(`CREATE TABLE "${schema}".note (id serial PRIMARY KEY, task_id int REFERENCES "${schema}".task(id), body text)`)
    await admin.query(`CREATE TABLE "${schema}"._owlmeans_migrations (name text PRIMARY KEY)`)
    await admin.query(`CREATE TABLE "${schema}".country (code text PRIMARY KEY)`)
    // The running api's own sign-in state (the template's auth session registry and auth cache).
    await admin.query(`CREATE TABLE "${schema}".owl_auth_session (id text PRIMARY KEY)`)
    await admin.query(`CREATE TABLE "${schema}".owl_auth_cache (id text PRIMARY KEY)`)
  })
  afterAll(async () => {
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`).catch(() => undefined)
    await admin.close()
    configureLog({ level })
  })

  describe('viable-test-kit — data reset', () => {
    test('empties the scratch schema, restarts identities, keeps the ledger, the auth tables and `keep`, then re-seeds', async () => {
      await admin.query("INSERT INTO task (title) VALUES ('a'), ('b')")
      await admin.query("INSERT INTO note (task_id, body) VALUES (1, 'n')")
      await admin.query("INSERT INTO _owlmeans_migrations (name) VALUES ('0001-init')")
      await admin.query("INSERT INTO country (code) VALUES ('NL')")
      await admin.query("INSERT INTO owl_auth_session (id) VALUES ('session-1')")
      await admin.query("INSERT INTO owl_auth_cache (id) VALUES ('cache-1')")

      const data = createTestDataKit({ url, schema, keep: ['country'] })
      data.seed(async ({ query, schema: seeded }) => {
        expect(seeded).toBe(schema)
        await query('INSERT INTO task (title) VALUES ($1)', ['seeded'])
      })
      try {
        const result = await data.reset()

        expect(result.schema).toBe(schema)
        expect(result.truncated.sort()).toEqual(['note', 'task'])
        expect(result.seeded).toBe(1)
        expect((await data.query('SELECT id, title FROM task')).rows).toEqual([{ id: 1, title: 'seeded' }])
        expect((await data.query('SELECT count(*)::int AS n FROM note')).rows).toEqual([{ n: 0 }])
        expect((await data.query('SELECT name FROM _owlmeans_migrations')).rows).toEqual([{ name: '0001-init' }])
        expect((await data.query('SELECT code FROM country')).rows).toEqual([{ code: 'NL' }])
        // A signed-in page keeps its session across a reset under a live stack.
        expect((await data.query('SELECT id FROM owl_auth_session')).rows).toEqual([{ id: 'session-1' }])
        expect((await data.query('SELECT id FROM owl_auth_cache')).rows).toEqual([{ id: 'cache-1' }])
        expect((await data.tables()).sort()).toEqual(['_owlmeans_migrations', 'country', 'note', 'owl_auth_cache', 'owl_auth_session', 'task'])
      } finally {
        await data.close()
      }
    })

    test('runs its truncate again when the server ends it for a deadlock with the running stack', async () => {
      // The app's side of the deadlock: a transaction that holds `task` and then asks for `country` — while the reset,
      // which takes its tables in name order, holds `country` and waits for `task`.
      const rival = new pg.Client({ connectionString: url })
      await rival.connect()
      const data = createTestDataKit({ url, schema })
      try {
        await rival.query('BEGIN')
        await rival.query(`LOCK TABLE "${schema}".task IN ACCESS EXCLUSIVE MODE`)
        const resetting = data.reset()
        await new Promise(resolve => { setTimeout(resolve, 300) })
        // Whichever the server ends, the other goes on: the rival releases what it holds either way.
        const asked = await rival.query(`LOCK TABLE "${schema}".country IN ACCESS EXCLUSIVE MODE`).then(() => 'granted', () => 'ended')
        await rival.query(asked === 'granted' ? 'COMMIT' : 'ROLLBACK')

        const result = await resetting
        expect(result.truncated.sort()).toEqual(['country', 'note', 'task'])
        // The reset waited longest, so the server ended it — and it went through on its next run.
        expect(asked).toBe('granted')
      } finally {
        await rival.end().catch(() => undefined)
        await data.close()
      }
    }, 30_000)

    test('refuses a schema that is not a scratch schema: nothing is emptied, read or written there', async () => {
      const data = createTestDataKit({ url, schema: 'app' })
      await expect(data.reset()).rejects.toBeInstanceOf(TestKitMisconfigured)
      await expect(data.insert('task', { title: 'x' })).rejects.toThrow('a scratch schema starts with "test_"')
      await expect(data.columns('task')).rejects.toBeInstanceOf(TestKitMisconfigured)
      await data.close()
    })

    describe('rows written directly', () => {
      beforeAll(async () => {
        await admin.query(`CREATE TYPE "${schema}".visit_state AS ENUM ('open', 'closed')`)
        await admin.query(`CREATE TABLE "${schema}".visit (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "openedAt" timestamptz NOT NULL DEFAULT now(), day date, details jsonb, lines json,
          labels text[], state "${schema}".visit_state NOT NULL DEFAULT 'open', note varchar(20))`)
      })

      test('`columns` tells the shape of a table: names, types, what may be empty, the defaults', async () => {
        const data = createTestDataKit({ url, schema })
        try {
          const columns = await data.columns('visit')
          expect(columns.map(({ name, type, nullable }) => ({ name, type, nullable }))).toEqual([
            { name: 'id', type: 'uuid', nullable: false },
            { name: 'openedAt', type: 'timestamp with time zone', nullable: false },
            { name: 'day', type: 'date', nullable: true },
            { name: 'details', type: 'jsonb', nullable: true },
            { name: 'lines', type: 'json', nullable: true },
            { name: 'labels', type: 'text[]', nullable: true },
            { name: 'state', type: 'visit_state', nullable: false },
            { name: 'note', type: 'character varying(20)', nullable: true },
          ])
          expect(columns.map(column => column.default)).toEqual(
            ['gen_random_uuid()', 'now()', null, null, null, null, expect.stringContaining("'open'"), null])
          // A table that is not there is told with the ones that are.
          await expect(data.columns('visits')).rejects.toThrow(/no table "visits" in the scratch schema: .*note, .*task, visit/)
        } finally {
          await data.close()
        }
      }, 30_000)

      test('`insert` writes a row as it is given and answers it as it is stored', async () => {
        const data = createTestDataKit({ url, schema })
        try {
          const openedAt = new Date('2026-03-02T09:30:00.000Z')
          const [row] = await data.insert('visit', {
            openedAt, day: '2026-03-02', details: { size: 2, tags: ['a', 'b'] }, lines: [{ n: 1 }, { n: 2 }], labels: ['one', 'two'], state: 'closed',
          })
          // An earlier day, a given state, JSON objects and lists, and a Postgres list — the id is the table's own default.
          expect(row).toMatchObject({
            openedAt, details: { size: 2, tags: ['a', 'b'] }, lines: [{ n: 1 }, { n: 2 }], labels: ['one', 'two'], state: 'closed', note: null,
          })
          expect(row.id).toBeString()
          const { rows } = await data.query('SELECT details->>\'size\' AS size, json_array_length(lines) AS lines, day::text AS day FROM visit WHERE id = $1', [row.id])
          expect(rows).toEqual([{ size: '2', lines: 2, day: '2026-03-02' }])
        } finally {
          await data.close()
        }
      }, 30_000)

      test('`insert` takes several rows: a value one of them leaves out is the default, and they go in together or not at all', async () => {
        const data = createTestDataKit({ url, schema })
        try {
          const stored = await data.insert('visit', [
            { state: 'closed', note: 'first' }, { note: undefined, details: null }, { note: 'third', details: 'plain words' }, { details: '{"a":1}' }, { details: 7 },
          ])
          expect(stored.map(row => [row.state, row.note, row.details])).toEqual([
            ['closed', 'first', null], ['open', null, null], ['open', 'third', 'plain words'], ['open', null, { a: 1 }], ['open', null, 7],
          ])
          expect(new Set(stored.map(row => row.id)).size).toBe(5)
          expect(await data.insert('visit', {})).toMatchObject([{ state: 'open', note: null }])
          expect(await data.insert('visit', [])).toEqual([])

          const before = (await data.query('SELECT count(*)::int AS n FROM visit')).rows[0].n
          await expect(data.insert('visit', [{ note: 'kept?' }, { note: 'longer than the twenty characters it may have' }])).rejects.toThrow(/too long/)
          expect((await data.query('SELECT count(*)::int AS n FROM visit')).rows[0].n).toBe(before)
        } finally {
          await data.close()
        }
      }, 30_000)

      test('`insert` names what there is where a table or a column does not exist, and reads a name as a name', async () => {
        const data = createTestDataKit({ url, schema })
        try {
          await expect(data.insert('visit', { opened_at: new Date() })).rejects.toThrow('no column "opened_at" in "visit": id, openedAt, day,')
          await expect(data.insert('visit"; DROP TABLE task; --', { note: 'x' })).rejects.toThrow(/no table/)
          // Two that fail at once each answer: neither waits for the other's connection.
          const both = await Promise.allSettled([data.insert('nope', {}), data.insert('nope', {}), data.columns('nope')])
          expect(both.map(result => result.status)).toEqual(['rejected', 'rejected', 'rejected'])
          expect(await data.tables()).toContain('task')
        } finally {
          await data.close()
        }
      }, 30_000)

      test('`insert` writes more values than one statement carries', async () => {
        const data = createTestDataKit({ url, schema })
        try {
          const rows = Array.from({ length: 40_000 }, (_none, at) => ({ note: `n${at}`, state: 'open' }))
          const stored = await data.insert('visit', rows)
          expect(stored).toHaveLength(rows.length)
          expect(stored.at(-1)).toMatchObject({ note: 'n39999' })
        } finally {
          await data.close()
        }
      }, 60_000)
    })
  })
}
