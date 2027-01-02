---
name: server-auth-token-postgres
description: "How to use @owlmeans/server-auth-token-postgres — an application on Postgres issuing its own API credentials: clients with a generated id and secret per organization, short-lived tokens (client_credentials), the guard and the gate of program-facing endpoints. Use when another program must call an application's API, when an application has to generate, rotate or revoke client credentials, or when choosing between this package and @owlmeans/server-auth-token (Mongo, personal access tokens)."
metadata:
  applyTo: "**/context.ts, **/entrypoints.ts"
---
<!-- AUTO-GENERATED — do not edit. Regenerate via sync-agent-meta. -->

# Using `@owlmeans/server-auth-token-postgres`

**Install:** `"@owlmeans/server-auth-token-postgres": "^0.2.9"` in `dependencies`; `ajv`, `pg` are peers

The application is the issuer. Nobody configures or is asked for a credential: a person of an organization makes a client, the
secret is generated and shown once, and the outside party's program calls with it.

| Need | Package |
|---|---|
| another program calls an application on Postgres | this one |
| a person's own access token on a platform on Mongo with stored profiles | `@owlmeans/server-auth-token` |
| people consent to a third-party app (authorization code) | `@owlmeans/server-oauth` |

## Public API surface

| Symbol | Kind | Purpose |
|--------|------|---------|
| `appendApiClients(ctx, options?)` | fn | Registers both tables, the service, the guard and the gate, with one `prefix` for all |
| `createApiClientService(alias?, options?)` | fn | `create`, `list`, `rotate`, `revoke` over an owner `{ entityId, entitySlug, profileId }`; `exchange(request)`; `identify(credential)` |
| `makeApiClientGuard` · `makeApiClientGate` | fn | The two on their own |
| `makeApiClientResource` · `makeApiTokenResource` | fn | `api_client`, `api_token` (`(dbAlias?, serviceAlias?)`) |
| `API_CLIENTS` · `GUARD_API_CLIENT` (`guard:auth-token`) · `GATE_API_CLIENT` (`gate:auth-token`) | const | Aliases; the guard's is `GUARD_AUTH_TOKEN` of `@owlmeans/auth-token`, which a browser-safe contract imports |
| `ApiClientRefused` · `ApiClientUnknown` | class | 400 and 401 |
| `ApiClientOptions` (`prefix`, `permissions`, `tokenTtl`) | interface | `permissions` named — any other is refused at `create` |

## Rules

- **The guard and the service share the prefix.** Registered apart, both are given it; a guard with another prefix claims
  nothing and every call answers 401.
- **What only programs call hangs under a parent of its own.** Guards add up along the entrypoint tree: under a parent that
  names the sign-in's guard, a signed-in person passes too.
- **Name the permission in the gate** — `{ alias: GATE_API_CLIENT, params: ['orders:write'] }`. `'order--view@orderId'` also holds
  a client limited to some `resources` to the record the route names; without a selector its handler scopes the records. The sign-in's own gate
  (`OIDC_GATE`) reads a person's session from its provider and refuses a program.
- **A program sends its credential in `Authorization`**: `Bearer <secret or token>`, or `Basic` with its client id and secret —
  the two have to belong together. No endpoint needs a check of its own for either.
- **The secret is in one answer only** (`create`, `rotate`). Never store it, log it or show it again; offer `rotate`.
- **The token endpoint has no guard** and its handler passes the request on: `exchange(request)` reads the JSON body or a Basic
  header. A form-encoded body is not parsed by an ordinary server-api route.
- `rotate` and `revoke` take effect on the next call: the client is read every time, tokens included.

## Depends on

`auth`, `auth-token` (format, guard alias), `context`, `entrypoint`, `log`, `postgres-resource`, `resource`. The database
connection (`@owlmeans/postgres`) is registered by the application.

## Related

[[auth-token]] · [[server-auth-token]] · [[postgres-resource]] · [[server-oauth]]
