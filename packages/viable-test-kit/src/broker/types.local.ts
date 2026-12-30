/** The connection fields the redis service configures a connection from (the template's `parseValkeyUrl`). */
export interface BrokerAddress {
  host: string
  port: number
  user?: string
  secret?: string
  dbIndex?: string
}

/** The store's address and key prefix as a caller gave them; the environment's when absent. */
export interface BrokerSettings {
  url?: string
  prefix?: string
}

/** What the caller needs each setting for: said after the variable's name when it is missing. */
export interface BrokerNeeds {
  url: string
  prefix: string
}

/** The redis service's connection record of the test stack's store. */
export interface BrokerDb extends Omit<BrokerAddress, 'dbIndex'> {
  service: string
  alias: string
  /** The key prefix as the stack's processes are given it. */
  schema: string
  meta?: { dbIndex: string }
}

/** One client of the redis service, as the kit ends it. */
export interface BrokerClient {
  /** After the commands on their way. */
  quit: () => Promise<unknown>
  /** At once: a server that never answered has nothing on its way, and a `quit` would wait for it. */
  disconnect: () => void
}

/** The part of the redis service the kit releases: its pooled clients. */
export interface BrokerClients {
  clients: Record<string, BrokerClient | undefined>
}

/** The store and queue broker the test stack's own processes use, read one way by every part of the kit. */
export interface BrokerHelper {
  /**
   * The connection record under a redis service's alias. Throws `TestKitMisconfigured` naming the variable that is
   * missing (`VALKEY_URL`, `VALKEY_PREFIX`) and what it is needed for.
   */
  dbOf: (alias: string, settings: BrokerSettings, needs: BrokerNeeds) => BrokerDb
  /**
   * What every key of the stack starts with: `redis-resource` and the queues join the prefix, cut to word characters,
   * with a dash. Throws as `dbOf` does where there is no prefix.
   */
  namespaceOf: (settings: BrokerSettings, needs: BrokerNeeds) => string
  /** Release a redis service's pooled clients. */
  release: (service: BrokerClients) => Promise<void>
  /** Drop a redis service's pooled clients: their server never answered. */
  drop: (service: BrokerClients) => void
}
