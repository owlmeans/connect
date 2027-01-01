/** The guard alias of the endpoints programs call — the alias `@owlmeans/auth-token` names for a token guard. */
export { GUARD_AUTH_TOKEN as GUARD_API_CLIENT } from '@owlmeans/auth-token'

/** The gate alias those endpoints name their permissions under: `{ alias: GATE_API_CLIENT, params: [PERMISSION] }`. */
export const GATE_API_CLIENT = 'gate:auth-token'

/** The service alias. */
export const API_CLIENTS = 'api-clients'

export const API_CLIENT_RESOURCE = 'api-client'
export const API_TOKEN_RESOURCE = 'api-token'

/** What every credential starts with unless the application names its own: how the guard knows one is its to judge. */
export const API_CLIENT_DEFAULT_PREFIX = 'app_'

/** The mark after the prefix: which of the three values one is holding. */
export enum ApiCredentialKind {
  Client = 'client',
  Secret = 'secret',
  Token = 'token',
}

/** How long an exchanged token lives, in seconds. */
export const API_TOKEN_TTL = 3600

/** A `lastUsedAt` is written at most this often: a usage signal, not an access log. */
export const API_CLIENT_TOUCH_INTERVAL = 5 * 60 * 1000

export const API_CLIENT_NAME_MAX = 120

/** The one grant the exchange answers (RFC 6749 §4.4). */
export const API_CLIENT_GRANT = 'client_credentials'
