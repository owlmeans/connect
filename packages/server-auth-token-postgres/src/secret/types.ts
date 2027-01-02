import type { ApiCredentialKind } from '../consts.js'

/** One generated credential: the value itself, its stored form and the form a list shows. */
export interface MintedCredential {
  value: string
  hash: string
  display: string
}

/** The two halves a caller presented: which client it is, and its secret. */
export interface PresentedClient {
  clientId: string
  secret: string
}

/** The credential a call came with. */
export interface PresentedCredential {
  value: string
  /** The client the caller says it is — named by a Basic header alone, and then the secret has to be that client's. */
  clientId?: string
}

/** The credentials of one application: how they are made, recognised and compared. */
export interface ApiCredentials {
  /** 192 random bits behind `<prefix><kind>_`. */
  mint: (kind: ApiCredentialKind) => MintedCredential
  hashOf: (value: string) => string
  /** Which of the three a value is; `null` for one this application never made. */
  kindOf: (value: string) => ApiCredentialKind | null
  /** Whether a value is the one a hash was made of, in constant time. */
  matches: (value: string, hash: string) => boolean
  /**
   * The credential of an `Authorization` header — `Bearer` (or `AUTH-TOKEN`) with a secret or a token, `Basic` with a client's
   * id and secret; `null` when it is not this application's.
   */
  presented: (header: string | string[] | undefined) => PresentedCredential | null
}
