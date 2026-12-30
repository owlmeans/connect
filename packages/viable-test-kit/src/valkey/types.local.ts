import type { BrokerClient, BrokerClients } from '../broker/types.local.js'
import type { TestValkeyClient } from './types.js'

/** The redis client itself: the part's commands, and both ways to end it. */
export interface TestValkeyConnection extends TestValkeyClient, BrokerClient { }

/** The redis service the part connects through, and its client: a copy of it puts a prefix on every key of a command. */
export interface TestValkeyService extends BrokerClients {
  client: (alias: string) => Promise<{ duplicate: (options: { keyPrefix: string }) => TestValkeyConnection }>
}
