import type { ApiClientOptions } from '../types.js'

export interface ApiClientGuardOptions extends Pick<ApiClientOptions, 'prefix'> {
  /** The service that answers whose a credential is. Default `api-clients`. */
  clients?: string
}
