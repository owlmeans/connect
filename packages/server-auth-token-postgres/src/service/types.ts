import type { AbstractRequest } from '@owlmeans/entrypoint'

import type { PresentedClient } from '../secret/types.js'

/** What a request to the token endpoint says, whichever of the two standard ways it says it. */
export interface TokenRequestReader {
  /** `null` — no pair of an id and a secret, or another grant than the one answered. */
  (request: AbstractRequest): PresentedClient | null
}
