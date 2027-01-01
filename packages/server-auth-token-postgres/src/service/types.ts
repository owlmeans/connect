import type { AbstractRequest } from '@owlmeans/entrypoint'

/** The two halves a caller presented at the token endpoint. */
export interface PresentedClient {
  clientId: string
  secret: string
}

/** What a request to the token endpoint says, whichever of the two standard ways it says it. */
export interface TokenRequestReader {
  /** `null` — no pair of an id and a secret, or another grant than the one answered. */
  (request: AbstractRequest): PresentedClient | null
}
