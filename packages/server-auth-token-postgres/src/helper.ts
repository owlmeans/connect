import type { BasicContext } from '@owlmeans/context'

import { API_CLIENT_RESOURCE, API_CLIENTS, API_TOKEN_RESOURCE, GATE_API_CLIENT, GUARD_API_CLIENT } from './consts.js'
import { makeApiClientGate } from './gate.js'
import { makeApiClientGuard } from './guard.js'
import { makeApiClientResource, makeApiTokenResource } from './resource.js'
import { createApiClientService } from './service.js'
import type { ApiClientAppendOptions } from './types.js'

/**
 * Registers everything the application needs to issue its own credentials: two tables, the service, the guard and the gate
 * — each only while its alias is free, and with one prefix for all of them.
 */
export const appendApiClients = (ctx: BasicContext<any>, { dbAlias, serviceAlias, ...options }: ApiClientAppendOptions = {}): void => {
  if (!ctx.hasResource(API_CLIENT_RESOURCE)) ctx.registerResource(makeApiClientResource(dbAlias, serviceAlias))
  if (!ctx.hasResource(API_TOKEN_RESOURCE)) ctx.registerResource(makeApiTokenResource(dbAlias, serviceAlias))
  if (!ctx.hasService(API_CLIENTS)) ctx.registerService(createApiClientService(API_CLIENTS, options))
  if (!ctx.hasService(GUARD_API_CLIENT)) ctx.registerService(makeApiClientGuard(GUARD_API_CLIENT, options))
  if (!ctx.hasService(GATE_API_CLIENT)) ctx.registerService(makeApiClientGate())
}
