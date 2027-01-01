import { AuthForbidden, AuthroizationType } from '@owlmeans/auth'
import { createLazyService } from '@owlmeans/context'
import type { GateService } from '@owlmeans/entrypoint'

import { GATE_API_CLIENT } from './consts.js'

/**
 * What an API client may do: EVERY permission the endpoint names has to be the client's (`gate: { alias: GATE_API_CLIENT,
 * params: [PERMISSION] }`), and `'order--view@orderId'` holds a client limited to some records to the one the route names.
 * The sign-in's own gate asks its provider about a person's session, which a program does not have; this one reads what the
 * guard put on the request, and refuses whoever came in another way.
 */
export const makeApiClientGate = (alias: string = GATE_API_CLIENT): GateService => createLazyService<GateService>(alias, {
  assert: async (request, _response, params) => {
    const { auth } = request
    if (auth == null || auth.type !== AuthroizationType.AuthToken) throw new AuthForbidden('api-client')
    const held = (param: string): boolean => {
      const [permission, selector] = param.split('@')
      const record = selector == null ? null : (request.params as Record<string, unknown>)[selector]

      return (auth.permissions ?? []).some(set => set.permissions[permission!] === true
        && (selector == null || set.resources == null || (record != null && set.resources.includes(String(record)))))
    }
    const missing = params.filter(param => !held(param))
    if (missing.length > 0) throw new AuthForbidden(`api-client:${missing.join(',')}`)
  },
})
