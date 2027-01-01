import { configureLog, logger } from '@owlmeans/log'
import { appendPostgres } from '@owlmeans/postgres'
import type { PostgresService } from '@owlmeans/postgres'
import { PgAutoSync } from '@owlmeans/postgres-resource'
import { config, makeServerContext } from '@owlmeans/server-context'
import type { ServerConfig, ServerContext } from '@owlmeans/server-context'
import { gateHelper, randomNamespace } from '@owlmeans/test-integration'
import type { IntegrationGate, PostgresEnv } from '@owlmeans/test-integration'
import { Pool } from 'pg'

import { appendApiClients } from '../src/index.js'
import type { ApiClientAppendOptions } from '../src/index.js'

// Refused credentials are what half of these cases are about; `LOG_LEVEL=debug` shows them.
configureLog({ level: process.env.LOG_LEVEL ?? 'error' })

const log = logger('server-auth-token-postgres:tests')

/** Specs skip when `POSTGRES_URL` is unset or nothing answers at it. */
export const gate: IntegrationGate<PostgresEnv> = gateHelper.postgresGate()

const url = (): string => gate.env.POSTGRES_URL as string

export const raw = async <R>(fn: (pool: Pool) => Promise<R>): Promise<R> => {
  const pool = new Pool({ connectionString: url(), max: 1 })
  try {
    return await fn(pool)
  } finally {
    await pool.end().catch(() => undefined)
  }
}

export interface Suite {
  schema: string
  boot: (options?: ApiClientAppendOptions) => Promise<ServerContext<ServerConfig>>
  teardown: () => Promise<void>
}

/** A real server context per boot against a throwaway schema of this suite's own. */
export const makeSuite = (label: string): Suite => {
  const schema = randomNamespace(`${process.env.POSTGRES_TEST_DB_PREFIX ?? 'omt'}_api_${label}`)
  const pools: Pool[] = []

  const boot: Suite['boot'] = async options => {
    const cfg: ServerConfig = config('api-clients-test', {
      dbs: [{
        service: 'postgres', alias: 'postgres', host: '127.0.0.1', schema,
        meta: { url: url(), max: 4, retries: 3, retryDelayMillis: 200, autoSync: PgAutoSync.Full },
      }],
    } as Partial<ServerConfig>)
    const context = makeServerContext(cfg) as ServerContext<ServerConfig>
    appendPostgres(context)
    appendApiClients(context, options)
    context.configure()
    const pg = context.service<PostgresService>('postgres')
    try {
      await context.init()
    } finally {
      pools.push(...Object.values(pg.clients ?? {}).filter(pool => !pools.includes(pool)))
    }

    return context
  }

  const teardown: Suite['teardown'] = async () => {
    if (gate.skip) return
    await raw(async pool => { await pool.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`) })
      .catch(error => log.error('Test schema not dropped', { schema, error }))
    while (pools.length > 0) await pools.pop()?.end().catch(() => undefined)
  }

  return { schema, boot, teardown }
}
