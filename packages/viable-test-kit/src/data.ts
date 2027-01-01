import pg from 'pg'
import type { Pool, PoolClient } from 'pg'
import { logger } from '@owlmeans/log'
import { TestEnv } from '@owlmeans/viable-common'
import {
  TEST_AUTH_TABLES, TEST_DATA_POOL_SIZE, TEST_DATABASE_URL_ENV, TEST_DEADLOCK_CODE, TEST_INSERT_VALUES, TEST_JSON_TYPES,
  TEST_MIGRATIONS_TABLE, TEST_RESET_RETRIES, TEST_RESET_RETRY_MS, TEST_SCHEMA_PREFIX,
} from './data/consts.js'
import type { TestColumn, TestDataKit, TestDataOptions, TestQueryResult, TestRow, TestSeedHook } from './data/types.js'
import { testServerStarter } from './data/upgrade.js'
import { TestKitMisconfigured } from './errors.js'

const log = logger('viable-test-kit:data')

export const createTestDataKit = (opts: TestDataOptions = {}): TestDataKit => {
  const hooks: TestSeedHook[] = [...(opts.seed ?? [])]
  let pool: Pool | null = null

  const ident = (name: string): string => `"${name.replace(/"/g, '""')}"`

  const schemaOf = (): string => {
    const schema = opts.schema ?? process.env[TestEnv.DbSchema]?.trim()
    if (schema == null || schema === '') throw new TestKitMisconfigured(`${TestEnv.DbSchema} is not set`)
    if (!schema.startsWith(TEST_SCHEMA_PREFIX)) {
      throw new TestKitMisconfigured(`refusing schema "${schema}": a scratch schema starts with "${TEST_SCHEMA_PREFIX}"`)
    }

    return schema
  }

  const urlOf = (): string => {
    const url = opts.url ?? process.env[TEST_DATABASE_URL_ENV]?.trim()
    if (url == null || url === '') throw new TestKitMisconfigured(`${TEST_DATABASE_URL_ENV} is not set`)

    return url
  }

  const poolOf = (): Pool => {
    if (pool != null) return pool
    pool = new pg.Pool({ connectionString: urlOf(), max: TEST_DATA_POOL_SIZE })
    pool.on('error', error => { log.warn('An idle test database connection failed', error) })

    return pool
  }

  const inSchema = async <T>(work: (client: PoolClient, schema: string) => Promise<T>): Promise<T> => {
    const schema = schemaOf()
    const client = await poolOf().connect()
    try {
      await client.query(`SET search_path TO ${ident(schema)}, public`)

      return await work(client, schema)
    } finally {
      await client.query('RESET search_path').catch(() => undefined)
      client.release()
    }
  }

  const run = async (client: PoolClient, sql: string, params?: readonly unknown[]): Promise<TestQueryResult> => {
    const result = await client.query(sql, params != null ? [...params] : undefined)

    return { rows: result.rows as Record<string, unknown>[], rowCount: result.rowCount ?? 0 }
  }

  const tablesIn = async (client: Pool | PoolClient, schema: string): Promise<string[]> => {
    const result = await client.query<{ tablename: string }>(
      'SELECT tablename FROM pg_tables WHERE schemaname = $1 ORDER BY tablename', [schema],
    )

    return result.rows.map(row => row.tablename)
  }

  const tables: TestDataKit['tables'] = async () => {
    const schema = schemaOf()

    return await tablesIn(poolOf(), schema)
  }

  /**
   * A reset's truncate takes every table at once, under a stack that is still running: a request of the test before, or
   * a job of the worker, may hold one of them and wait for another. The server then ends one of the two for a deadlock —
   * this statement as readily as the app's — and the whole test failed on "deadlock detected" (SPEC-DYK6A admin.C6).
   * Ended so, nothing was emptied: it is run again, a little later each time.
   */
  const truncate = async (client: PoolClient, sql: string): Promise<void> => {
    for (let attempt = 0; ; attempt++) {
      try {
        await client.query(sql)

        return
      } catch (error) {
        if ((error as { code?: unknown } | null)?.code !== TEST_DEADLOCK_CODE || attempt >= TEST_RESET_RETRIES) throw error
        log.debug('A reset met a deadlock with the running stack: truncating again', { attempt: attempt + 1 })
        await new Promise(resolve => { setTimeout(resolve, TEST_RESET_RETRY_MS * (attempt + 1)) })
      }
    }
  }

  const reset: TestDataKit['reset'] = async () => {
    const kept = new Set([TEST_MIGRATIONS_TABLE, ...TEST_AUTH_TABLES, ...(opts.keep ?? [])])
    const emptied = (await tables()).filter(table => !kept.has(table))

    return await inSchema(async (client, schema) => {
      if (emptied.length > 0) {
        await truncate(client, `TRUNCATE TABLE ${emptied.map(table => `${ident(schema)}.${ident(table)}`).join(', ')} RESTART IDENTITY CASCADE`)
      }
      for (const hook of hooks) {
        await hook({ schema, query: async (sql, params) => await run(client, sql, params) })
      }

      return { schema, truncated: emptied, seeded: hooks.length }
    })
  }

  const query: TestDataKit['query'] = async (sql, params) =>
    await inSchema(async client => await run(client, sql, params))

  const columnsIn = async (client: PoolClient, schema: string, table: string): Promise<TestColumn[]> => {
    const { rows } = await client.query<TestColumn>(`
      SELECT a.attname AS name, format_type(a.atttypid, a.atttypmod) AS type, NOT a.attnotnull AS nullable, pg_get_expr(d.adbin, d.adrelid) AS default
      FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace
      LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
      WHERE n.nspname = $1 AND c.relname = $2 AND c.relkind IN ('r', 'p') AND a.attnum > 0 AND NOT a.attisdropped
      ORDER BY a.attnum`, [schema, table])
    if (rows.length === 0) {
      throw new TestKitMisconfigured(`no table "${table}" in the scratch schema: ${(await tablesIn(client, schema)).join(', ') || 'it has none'}`)
    }

    return rows
  }

  const columns: TestDataKit['columns'] = async table =>
    await inSchema(async (client, schema) => await columnsIn(client, schema, table))

  const isJson = (text: string): boolean => {
    try {
      JSON.parse(text)

      return true
    } catch {
      return false
    }
  }

  /** The driver writes a list as a Postgres array and an object as JSON: right for every column but a JSON one. */
  const valueFor = (column: TestColumn, value: unknown): unknown => {
    if (value == null || !TEST_JSON_TYPES.includes(column.type)) return value

    return typeof value === 'string' && isJson(value) ? value : JSON.stringify(value)
  }

  const insert: TestDataKit['insert'] = async (table, rows) => {
    const given: readonly TestRow[] = Array.isArray(rows) ? rows : [rows as TestRow]

    return await inSchema(async (client, schema) => {
      const known = await columnsIn(client, schema, table)
      const named = new Set(given.flatMap(row => Object.keys(row).filter(name => row[name] !== undefined)))
      const unknown = [...named].filter(name => !known.some(column => column.name === name)).map(name => `"${name}"`)
      if (unknown.length > 0) {
        throw new TestKitMisconfigured(`no column ${unknown.join(', ')} in "${table}": ${known.map(column => column.name).join(', ')}`)
      }
      if (given.length === 0) return []
      const target = `${ident(schema)}.${ident(table)}`
      const written = known.filter(column => named.has(column.name))
      const stored: Record<string, unknown>[] = []
      await client.query('BEGIN')
      try {
        // Rows that name nothing at all are their table's defaults: one statement each, the only form there is.
        const step = written.length > 0 ? Math.floor(TEST_INSERT_VALUES / written.length) : 1
        for (let at = 0; at < given.length; at += step) {
          const values: unknown[] = []
          const lines = given.slice(at, at + step).map(row => `(${written.map(column => {
            if (row[column.name] === undefined) return 'DEFAULT'
            values.push(valueFor(column, row[column.name]))

            return `$${values.length}`
          }).join(', ')})`)
          const body = written.length > 0
            ? `(${written.map(column => ident(column.name)).join(', ')}) VALUES ${lines.join(', ')}`
            : 'DEFAULT VALUES'
          stored.push(...(await run(client, `INSERT INTO ${target} ${body} RETURNING *`, values)).rows)
        }
        await client.query('COMMIT')
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined)
        throw error
      }

      return stored
    })
  }

  const upgrade: TestDataKit['upgrade'] = async ({ migrations, before }) => {
    await inSchema(async (client, schema) => {
      const ledger = `${ident(schema)}.${ident(TEST_MIGRATIONS_TABLE)}`
      await client.query('BEGIN')
      try {
        if (migrations.length > 0) {
          const applied = (await run(client, `SELECT DISTINCT name FROM ${ledger} ORDER BY name`)).rows.map(row => String(row.name))
          const unknown = migrations.filter(name => !applied.includes(name)).map(name => `"${name}"`)
          if (unknown.length > 0) {
            throw new TestKitMisconfigured(`no migration ${unknown.join(', ')} was applied here: ${applied.join(', ') || 'there is none'}`)
          }
          await run(client, `DELETE FROM ${ledger} WHERE name = ANY($1)`, [[...migrations]])
        }
        await before({ schema, query: async (sql, params) => await run(client, sql, params) })
        await client.query('COMMIT')
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined)
        throw error
      }
    })
    await (opts.server ?? testServerStarter).once({ url: urlOf(), schema: schemaOf(), apps: opts.apps?.() ?? [] })
  }

  const close: TestDataKit['close'] = async () => {
    const open = pool
    pool = null
    await open?.end()
  }

  return { seed: hook => { hooks.push(hook) }, reset, tables, query, insert, columns, upgrade, close }
}
