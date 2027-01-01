import { AuthError, AuthorizationError } from '@owlmeans/auth'

/** A client named, or asked for, in a way the application does not allow: the caller's request, answered 400. */
export class ApiClientRefused extends AuthError {
  public static override typeName: string = 'ApiClientRefused'
  public static httpStatus = 400

  constructor(message: string = 'error') {
    super(`api-client:${message}`)
    this.type = ApiClientRefused.typeName
  }
}

/** An exchange whose id, secret or grant type is not accepted: answered 401, and never says which of them it was. */
export class ApiClientUnknown extends AuthorizationError {
  public static override typeName: string = 'ApiClientUnknown'

  constructor(message: string = 'invalid_client') {
    super(message)
    this.type = ApiClientUnknown.typeName
  }
}

AuthError.registerErrorClass(ApiClientRefused)
AuthError.registerErrorClass(ApiClientUnknown)
