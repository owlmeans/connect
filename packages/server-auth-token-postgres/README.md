# @owlmeans/server-auth-token-postgres

API clients of an application on Postgres: the application issues its own credentials. A person of an organization makes a
client — a client id and a secret, generated, shown once —, hands the two to an outside party, and that party's program calls
the application with them. Nothing is configured and nobody is asked for a credential: every value is made here, kept as a hash
in two Postgres tables, and can be replaced or taken back.

`@owlmeans/server-auth-token` is the personal-access-token store of a platform on Mongo whose users live in
`@owlmeans/server-auth-identity`. This package needs neither: a client belongs to an organization, never to a stored profile.

## Installation

```bash
bun add @owlmeans/server-auth-token-postgres@^0.2.9
```

For prerelease testing, use the development environment's registry and the package version installed there.

`ajv` and `pg` are peers. The application registers the Postgres connection itself (`appendPostgres` of `@owlmeans/postgres`).

## Concepts

- **Client** — `{ clientId, name, permissions, resources? }` in one organization. Its permissions are the application's own
  names; `resources` limits them to some records.
- **Secret** — 192 random bits behind `<prefix>secret_`, answered once by `create` and `rotate`. Only its SHA-256 hash and its
  first characters are stored.
- **Token** — what a client may exchange its secret for (RFC 6749 `client_credentials`): `<prefix>token_…`, an hour long.
  A program that cannot exchange sends the secret itself as `Authorization: Bearer`.
- **Guard** — `guard:auth-token`. Claims only values of this application's prefix, so it stands beside the sign-in's guard.
- **Gate** — `gate:auth-token`. Every permission an endpoint names has to be the client's. `'order--view@orderId'`
  also holds a client limited to some records to the one the route names.

## Usage

### Register

```typescript
import { appendApiClients } from '@owlmeans/server-auth-token-postgres'

// in makeContext, beside appendPostgres
appendApiClients(context, { prefix: 'kiln_', permissions: ['orders:write', 'orders:read'] })
```

### Declare what programs call

```typescript
import { GUARD_AUTH_TOKEN } from '@owlmeans/auth-token'

const GATE_API_CLIENT = 'gate:auth-token'

orders: route('/orders', { guards: GUARD_AUTH_TOKEN, gate: { alias: GATE_API_CLIENT, params: ['orders:write'] } })
```

An endpoint under a parent that names the sign-in's guard admits people too: guards add up along the tree. What only programs
may call hangs under a parent of its own.

### Issue, replace, revoke

```typescript
import { API_CLIENTS } from '@owlmeans/server-auth-token-postgres'
import type { ApiClientService } from '@owlmeans/server-auth-token-postgres'

const clients = context.service<ApiClientService>(API_CLIENTS)
const owner = { entityId, entitySlug, profileId } // of the signed-in person

const { client, secret } = await clients.create(owner, { name: 'Workshop', permissions: ['orders:write'] })
await clients.list(owner)
await clients.rotate(owner, client.id)
await clients.revoke(owner, client.id)
```

### The token endpoint

```typescript
// an endpoint with no guard; the handler takes the request as it is
export const exchange = async (request: AbstractRequest, context: Context) =>
  await context.service<ApiClientService>(API_CLIENTS).exchange(request)
```

```bash
curl -X POST https://app.example.com/api/token -H 'content-type: application/json' \
  -d '{"grant_type":"client_credentials","client_id":"kiln_client_…","client_secret":"kiln_secret_…"}'
# {"access_token":"kiln_token_…","token_type":"Bearer","expires_in":3600,"scope":"orders:write"}
```

The body is JSON; the pair may come in an `Authorization: Basic` header instead.

## API

| Export | Description |
|---|---|
| `appendApiClients(ctx, { prefix?, permissions?, tokenTtl?, dbAlias?, serviceAlias? })` | Registers the two tables, the service, the guard and the gate, each only while its alias is free |
| `createApiClientService(alias?, options?)` | The service: `create`, `list`, `rotate`, `revoke`, `exchange`, `identify` |
| `makeApiClientGuard(alias?, { prefix?, clients? })` | The guard alone |
| `makeApiClientGate(alias?)` | The gate alone |
| `makeApiClientResource(dbAlias?, serviceAlias?)` · `makeApiTokenResource(…)` | The tables `api_client` and `api_token` |
| `ApiClientRefused` (400) · `ApiClientUnknown` (401) | What the service throws of its own |
| `API_CLIENTS` · `GUARD_API_CLIENT` · `GATE_API_CLIENT` · `API_TOKEN_TTL` | The aliases and the default lifetime |

## Behaviour worth knowing

- `rotate` and `revoke` end the old secret and every token got for it at once: the client is read on every call.
- Another organization's client answers as one that does not exist.
- A refused exchange says `invalid_client`, whichever half was wrong.
- The guard sets `request.entity` to the client's organization and the client's id as `auth.profileId`, so organization checks
  below it run as they do for a person. `auth.isUser` is `false`, `auth.token` is the displayable form.
- `lastUsedAt` is written at most every five minutes and never awaited.

## Tests

`bun test ./tests`. The suites against a database run where `POSTGRES_URL` names one and skip elsewhere; each uses a schema of
its own and drops it.

<!-- owlmeans:agent-guidance:start -->
## Agent guidance

This package ships embedded agent skills under `agent-meta/`. After installing your
`@owlmeans/*` packages, run the OwlMeans agent-skills installer to place them into
your project's skill store (`.agents/skills/`):

```sh
npx @owlmeans/agent-skills@^0.2.8
```

The embedded files are version-matched to this package release. Do not edit them
directly — they are regenerated on each publish. To contribute guidance edits,
open a PR against the source monorepo.
<!-- owlmeans:agent-guidance:end -->
