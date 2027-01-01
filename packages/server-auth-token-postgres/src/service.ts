import { createService } from '@owlmeans/context'
import type { BasicConfig } from '@owlmeans/context'
import { logger } from '@owlmeans/log'
import { UnknownRecordError } from '@owlmeans/resource'

import {
  API_CLIENT_NAME_MAX, API_CLIENT_RESOURCE, API_CLIENT_TOUCH_INTERVAL, API_CLIENTS, API_TOKEN_RESOURCE, API_TOKEN_TTL, ApiCredentialKind,
} from './consts.js'
import { ApiClientRefused, ApiClientUnknown } from './errors.js'
import { createApiCredentials } from './secret.js'
import { readTokenRequest } from './service/request.js'
import type {
  ApiClientContext, ApiClientOptions, ApiClientOwner, ApiClientRecord, ApiClientResource, ApiClientService, ApiClientView, ApiTokenResource,
} from './types.js'

const log = logger('api-clients')

/** See {@link ApiClientService}. Its two resources are resolved on every call, so the order of registration is free. */
export const createApiClientService = (alias: string = API_CLIENTS, options: ApiClientOptions = {}): ApiClientService => {
  const credentials = createApiCredentials(options.prefix)
  const ttl = options.tokenTtl ?? API_TOKEN_TTL
  const clients = (): ApiClientResource => service.assertCtx<BasicConfig, ApiClientContext>().resource<ApiClientResource>(API_CLIENT_RESOURCE)
  const tokens = (): ApiTokenResource => service.assertCtx<BasicConfig, ApiClientContext>().resource<ApiTokenResource>(API_TOKEN_RESOURCE)

  const past = (at: Date | string | null | undefined): boolean => at != null && new Date(at).getTime() <= Date.now()
  const live = (record: ApiClientRecord): boolean => record.revokedAt == null && !past(record.expiresAt)

  const viewOf = ({ secretHash: _secret, ...record }: ApiClientRecord): ApiClientView => ({ ...record, id: record.id! })

  /** Another organization's client answers exactly as one that does not exist. */
  const own = async (owner: ApiClientOwner, id: string): Promise<ApiClientRecord> => {
    const record = await clients().load({ id, entityId: owner.entityId })
    if (record == null) throw new UnknownRecordError(id)

    return record
  }

  const create: ApiClientService['create'] = async (owner, input) => {
    const name = input.name.trim()
    if (name === '' || name.length > API_CLIENT_NAME_MAX) throw new ApiClientRefused('name')
    const permissions = [...new Set(input.permissions)]
    const unknown = options.permissions == null ? [] : permissions.filter(permission => !options.permissions!.includes(permission))
    if (unknown.length > 0) throw new ApiClientRefused(`permission:${unknown.join(',')}`)
    if (input.expiresIn != null && !(input.expiresIn > 0)) throw new ApiClientRefused('expires-in')
    const secret = credentials.mint(ApiCredentialKind.Secret)
    const now = new Date()
    const record = await clients().create({
      clientId: credentials.mint(ApiCredentialKind.Client).value, name, entityId: owner.entityId, entitySlug: owner.entitySlug,
      permissions, ...(input.resources != null ? { resources: [...new Set(input.resources)] } : {}),
      secretHash: secret.hash, secretDisplay: secret.display, createdBy: owner.profileId, createdAt: now,
      ...(input.expiresIn != null ? { expiresAt: new Date(now.getTime() + input.expiresIn * 1000) } : {}),
    })
    log.info('API client created', { client: record.clientId }, { event: 'api-client.created' })

    return { client: viewOf(record), secret: secret.value }
  }

  const list: ApiClientService['list'] = async owner =>
    (await clients().list({ entityId: owner.entityId }, { all: true, sort: [{ field: 'createdAt', order: 'desc' }] } as never)).items.map(viewOf)

  const rotate: ApiClientService['rotate'] = async (owner, id) => {
    const record = await own(owner, id)
    if (record.revokedAt != null) throw new ApiClientRefused('revoked')
    const secret = credentials.mint(ApiCredentialKind.Secret)
    const next = await clients().patch({ id, secretHash: secret.hash, secretDisplay: secret.display, updatedAt: new Date() })
    // After the secret: a token got between the two would outlive the one it was got for.
    await tokens().purge({ client: id })
    log.info('API client secret replaced', { client: record.clientId }, { event: 'api-client.rotated' })

    return { client: viewOf(next), secret: secret.value }
  }

  const revoke: ApiClientService['revoke'] = async (owner, id) => {
    const record = await own(owner, id)
    if (record.revokedAt != null) return viewOf(record)
    const now = new Date()
    const next = await clients().patch({ id, revokedAt: now, updatedAt: now })
    await tokens().purge({ client: id })
    log.info('API client revoked', { client: record.clientId }, { event: 'api-client.revoked' })

    return viewOf(next)
  }

  const exchange: ApiClientService['exchange'] = async request => {
    const presented = readTokenRequest(request)
    const record = presented == null ? null : await clients().load({ clientId: presented.clientId })
    if (presented == null || record == null || !credentials.matches(presented.secret, record.secretHash) || !live(record)) {
      throw new ApiClientUnknown()
    }
    const now = Date.now()
    const ends = Math.min(now + ttl * 1000, record.expiresAt != null ? new Date(record.expiresAt).getTime() : Infinity)
    const token = credentials.mint(ApiCredentialKind.Token)
    await tokens().purge({ client: record.id!, expiresAt: { $lt: new Date(now) } })
    await tokens().create({ hash: token.hash, display: token.display, client: record.id!, createdAt: new Date(now), expiresAt: new Date(ends) })

    return {
      access_token: token.value, token_type: 'Bearer', expires_in: Math.floor((ends - now) / 1000), scope: record.permissions.join(' '),
    }
  }

  /** Never awaited: a usage signal is no reason to fail a call, or to slow one. */
  const touch = (record: ApiClientRecord): void => {
    const last = record.lastUsedAt == null ? 0 : new Date(record.lastUsedAt).getTime()
    if (Date.now() - last <= API_CLIENT_TOUCH_INTERVAL) return
    void clients().patch({ id: record.id!, lastUsedAt: new Date() })
      .catch((error: unknown) => { log.warn('When an API client was last used was not saved', { client: record.clientId, error }) })
  }

  const identify: ApiClientService['identify'] = async credential => {
    const kind = credentials.kindOf(credential)
    if (kind !== ApiCredentialKind.Secret && kind !== ApiCredentialKind.Token) return null
    const token = kind === ApiCredentialKind.Token ? await tokens().load({ hash: credentials.hashOf(credential) }) : null
    if (kind === ApiCredentialKind.Token && (token == null || past(token.expiresAt))) return null
    // The client is read on every call: one revoked, or expired, takes every credential of it along.
    const record = await clients().load(token != null ? { id: token.client } : { secretHash: credentials.hashOf(credential) })
    if (record == null || !live(record)) return null
    touch(record)
    const expiresAt = token?.expiresAt ?? record.expiresAt

    return { client: viewOf(record), display: token?.display ?? record.secretDisplay, ...(expiresAt != null ? { expiresAt: new Date(expiresAt) } : {}) }
  }

  const service: ApiClientService = createService<ApiClientService>(alias, { create, list, rotate, revoke, exchange, identify })

  return service
}
