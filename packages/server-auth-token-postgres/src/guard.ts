import { AUTH_HEADER, AuthRole, AuthroizationType } from '@owlmeans/auth'
import type { Auth } from '@owlmeans/auth'
import { createService } from '@owlmeans/context'
import type { BasicConfig } from '@owlmeans/context'
import type { AbstractRequest, AbstractResponse, GuardService } from '@owlmeans/entrypoint'
import { logger, logThrottle } from '@owlmeans/log'

import { API_CLIENTS, GUARD_API_CLIENT } from './consts.js'
import type { ApiClientGuardOptions } from './guard/types.js'
import type { PresentedCredential } from './secret/types.js'
import { createApiCredentials } from './secret.js'
import type { ApiClientContext, ApiClientService } from './types.js'

const log = logger('api-clients')

/**
 * Lets a program of an outside party in by its own credential: `Authorization: Bearer <secret or token>`, or `Authorization:
 * Basic` with its client id and secret — "by its id and secret" is as often sent that way, and the pair has to belong together.
 *
 * It claims only what this application made, so it stands beside the sign-in's guard without either shadowing the other:
 * an endpoint that names this guard alone is refused to a signed-in person, and one that names the sign-in's alone to a
 * program. The request it lets through acts in the client's organization, under the client's id as its profile: owner and
 * organization checks below it run as they do for a person. What the client may do is judged by its own gate.
 */
export const makeApiClientGuard = (alias: string = GUARD_API_CLIENT, options: ApiClientGuardOptions = {}): GuardService => {
  const credentials = createApiCredentials(options.prefix)
  const presented = (request?: Partial<AbstractRequest>): PresentedCredential | null => credentials.presented(request?.headers?.[AUTH_HEADER])

  const service: GuardService = createService<GuardService>(alias, {
    match: async request => presented(request) != null,

    handle: async <T>(request: AbstractRequest, response: AbstractResponse<Auth>) => {
      const context = service.assertCtx<BasicConfig, ApiClientContext>()
      const credential = presented(request)
      const identity = credential == null ? null : await context.service<ApiClientService>(options.clients ?? API_CLIENTS).identify(credential.value)
      if (identity == null || (credential?.clientId != null && credential.clientId !== identity.client.clientId)) {
        // Never the credential, nor a part of it. A client retrying a revoked one calls every second.
        if (logThrottle('api-client:refused', 60_000)) log.warn('An API credential was refused', {}, { event: 'auth.refused' })

        return false as T
      }
      const { client, display, expiresAt } = identity
      request.entity = { id: client.entityId, slug: client.entitySlug, iamKey: client.entityId }
      response.resolve({
        token: display, type: AuthroizationType.AuthToken, role: AuthRole.Service, isUser: false, source: context.cfg.service,
        userId: client.clientId, profileId: client.clientId, entitySlug: client.entitySlug, scopes: client.permissions, permissioned: true,
        permissions: [{
          scope: alias, permissions: Object.fromEntries(client.permissions.map(permission => [permission, true])),
          ...(client.resources != null ? { resources: client.resources } : {}),
        }],
        createdAt: new Date(client.createdAt), ...(expiresAt != null ? { expiresAt } : {}),
      })

      return true as T
    },

    /** It checks what arrives; it never makes a credential for a request of its own. */
    authenticated: async () => null,
  })

  return service
}
