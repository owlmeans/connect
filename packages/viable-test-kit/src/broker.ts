import type { BrokerAddress, BrokerDb, BrokerHelper, BrokerNeeds, BrokerSettings } from './broker/types.local.js'
import { TestKitMisconfigured } from './errors.js'
import { TEST_VALKEY_PREFIX_ENV, TEST_VALKEY_URL_ENV } from './jobs/consts.js'

/** See {@link BrokerHelper}. */
export const createBrokerHelper = (): BrokerHelper => {
  const settingOf = (given: string | undefined, name: string, need: string): string => {
    const value = given ?? process.env[name]?.trim()
    if (value == null || value === '') throw new TestKitMisconfigured(`${name} is not set — ${need}`)

    return value
  }

  const addressOf = (url: string): BrokerAddress => {
    let parsed: URL
    try {
      parsed = new URL(url)
    } catch {
      throw new TestKitMisconfigured(`${TEST_VALKEY_URL_ENV} is not a URL`)
    }
    const dbIndex = parsed.pathname.replace(/^\//, '')

    return {
      host: parsed.hostname,
      port: parsed.port !== '' ? Number(parsed.port) : 6379,
      ...(parsed.username !== '' ? { user: decodeURIComponent(parsed.username) } : {}),
      ...(parsed.password !== '' ? { secret: decodeURIComponent(parsed.password) } : {}),
      ...(dbIndex !== '' ? { dbIndex } : {}),
    }
  }

  const prefixOf = (settings: BrokerSettings, needs: BrokerNeeds): string =>
    settingOf(settings.prefix, TEST_VALKEY_PREFIX_ENV, needs.prefix)

  const dbOf: BrokerHelper['dbOf'] = (alias, settings, needs) => {
    const url = settingOf(settings.url, TEST_VALKEY_URL_ENV, needs.url)
    const schema = prefixOf(settings, needs)
    const { dbIndex, ...address } = addressOf(url)
    const db: BrokerDb = { service: alias, alias, ...address, schema, ...(dbIndex != null ? { meta: { dbIndex } } : {}) }

    return db
  }

  const namespaceOf: BrokerHelper['namespaceOf'] = (settings, needs) =>
    `${prefixOf(settings, needs).replaceAll(/\W+/g, '_')}-`

  const release: BrokerHelper['release'] = async service => {
    for (const client of Object.values(service.clients)) await client?.quit().catch(() => undefined)
  }

  const drop: BrokerHelper['drop'] = service => {
    for (const client of Object.values(service.clients)) client?.disconnect()
  }

  return { dbOf, namespaceOf, release, drop }
}

export const brokerHelper = createBrokerHelper()
