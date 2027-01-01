import type { BasicConfig, BasicContext, InitializedService } from '@owlmeans/context'
import type { AbstractRequest } from '@owlmeans/entrypoint'
import type { PostgresResource } from '@owlmeans/postgres-resource'
import type { ResourceRecord } from '@owlmeans/resource'

/** A program of an outside party that may call this application, as stored. The secret is never here, its hash is. */
export interface ApiClientRecord extends ResourceRecord {
  id?: string
  /** The public half, unique: what the party names itself by. */
  clientId: string
  /** What the person who made it calls it. */
  name: string
  /** The organization it acts in, by its stable key. */
  entityId: string
  /** The organization's name when the client was made. */
  entitySlug: string
  /** The application's own permissions it holds. */
  permissions: string[]
  /** The records those permissions are limited to; absent — every record of its organization. */
  resources?: string[]
  secretHash: string
  /** The secret's first characters: enough to tell two apart, useless as a credential. */
  secretDisplay: string
  /** Whoever made it, by their profile id. */
  createdBy: string
  createdAt: Date
  updatedAt?: Date
  lastUsedAt?: Date
  expiresAt?: Date
  /** Set once. A revoked client is kept, so what it did stays explainable. */
  revokedAt?: Date
}

/** A short-lived token a client got for its secret. */
export interface ApiTokenRecord extends ResourceRecord {
  id?: string
  hash: string
  display: string
  /** The client's record id. */
  client: string
  createdAt: Date
  expiresAt: Date
}

/** What a person may see of a client. */
export interface ApiClientView extends Omit<ApiClientRecord, 'secretHash' | 'id'> {
  id: string
}

/** The one moment the secret exists outside the party's own system. */
export interface IssuedApiClient {
  client: ApiClientView
  secret: string
}

/** Who a client is made, listed or revoked for: the signed-in person and the organization they act in. */
export interface ApiClientOwner {
  entityId: string
  entitySlug: string
  profileId: string
}

export interface CreateApiClient {
  name: string
  permissions: string[]
  resources?: string[]
  /** Lifetime in seconds; absent — until it is revoked. */
  expiresIn?: number
}

/** The exchange's answer, as RFC 6749 §5.1 spells it. */
export interface ApiTokenGrant {
  access_token: string
  token_type: 'Bearer'
  expires_in: number
  scope: string
}

/** A credential that was accepted: whose it is, and what of it may be shown. */
export interface ApiIdentity {
  client: ApiClientView
  display: string
  expiresAt?: Date
}

/**
 * The application as the issuer of its own credentials. Nobody is asked for one: the application generates them, a person
 * of an organization hands them to the outside party, and every one of them can be replaced or taken back.
 */
export interface ApiClientService extends InitializedService {
  /** A new client and its secret, which is answered here and never again. */
  create: (owner: ApiClientOwner, input: CreateApiClient) => Promise<IssuedApiClient>
  /** The clients of the owner's organization, newest first, revoked ones included. */
  list: (owner: ApiClientOwner) => Promise<ApiClientView[]>
  /** A new secret for the client: the old one and every token got for it stop working at once. */
  rotate: (owner: ApiClientOwner, id: string) => Promise<IssuedApiClient>
  /** The client is over, with every token of it. Revoking twice changes nothing. */
  revoke: (owner: ApiClientOwner, id: string) => Promise<ApiClientView>
  /**
   * The handler of a token endpoint: `{ grant_type: 'client_credentials', client_id, client_secret }` in the JSON body, or
   * the two in an `Authorization: Basic` header, for a token that lives an hour.
   */
  exchange: (request: AbstractRequest) => Promise<ApiTokenGrant>
  /** Whose credential it is — a client's secret or an exchanged token; `null` for anything not accepted now. */
  identify: (credential: string) => Promise<ApiIdentity | null>
}

export interface ApiClientOptions {
  /** What every credential starts with; letters, digits and `_`, ending with `_`. Default `app_`. */
  prefix?: string
  /** The permissions a client may be given. Named — any other is refused; absent — the application checks them itself. */
  permissions?: readonly string[]
  /** How long an exchanged token lives, in seconds. Default an hour. */
  tokenTtl?: number
}

export interface ApiClientAppendOptions extends ApiClientOptions {
  /** The `cfg.dbs` entry the two tables live in — default `postgres`. */
  dbAlias?: string
  /** The Postgres connection service — default `postgres`. */
  serviceAlias?: string
}

export interface ApiClientResource extends PostgresResource<ApiClientRecord> {}

export interface ApiTokenResource extends PostgresResource<ApiTokenRecord> {}

export interface ApiClientContext extends BasicContext<BasicConfig> {}
