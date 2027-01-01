import { makePostgresResource, pgDeclarationHelper, pgNameHelper } from '@owlmeans/postgres-resource'
import type { PostgresResource } from '@owlmeans/postgres-resource'
import type { ResourceRecord } from '@owlmeans/resource'

import { API_CLIENT_RESOURCE, API_TOKEN_RESOURCE } from './consts.js'
import { ApiClientRecordSchema, ApiTokenRecordSchema } from './schemas.js'
import type { ApiClientRecord, ApiClientResource, ApiTokenRecord, ApiTokenResource } from './types.js'
import type { IndexList } from './types.local.js'

/** Each index once: declarations are kept per alias at module scope, and a maker may run twice. */
const declareIndexes = <T extends ResourceRecord>(resource: PostgresResource<T>, alias: string, indexes: IndexList): void => {
  const table = pgNameHelper.pgIdentifier(alias)
  const declared = pgDeclarationHelper.getDeclaration(alias).indexes
  for (const [suffix, spec] of indexes) {
    const name = `${table}_${suffix}`
    if (!declared.some(index => index.name === name)) resource.index(name, spec)
  }
}

/** `api-client` — the clients of every organization. Both the public id and the secret's hash answer one row at most. */
export const makeApiClientResource = (dbAlias?: string, serviceAlias?: string): ApiClientResource => {
  const resource = makePostgresResource<ApiClientRecord, ApiClientResource>(API_CLIENT_RESOURCE, dbAlias, serviceAlias)
  resource.schema = ApiClientRecordSchema
  declareIndexes(resource, API_CLIENT_RESOURCE, [
    ['client_id', { columns: ['clientId'], unique: true }],
    ['secret', { columns: ['secretHash'], unique: true }],
    ['entity_created', { columns: ['entityId', 'createdAt'] }],
  ])

  return resource
}

/** `api-token` — the short-lived tokens clients exchanged their secrets for. */
export const makeApiTokenResource = (dbAlias?: string, serviceAlias?: string): ApiTokenResource => {
  const resource = makePostgresResource<ApiTokenRecord, ApiTokenResource>(API_TOKEN_RESOURCE, dbAlias, serviceAlias)
  resource.schema = ApiTokenRecordSchema
  declareIndexes(resource, API_TOKEN_RESOURCE, [
    ['hash', { columns: ['hash'], unique: true }],
    ['client_expires', { columns: ['client', 'expiresAt'] }],
  ])

  return resource
}
