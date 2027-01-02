import { afterAll, describe, expect, test } from 'bun:test'
import type { Auth } from '@owlmeans/auth'
import type { AbstractRequest, GateService, GuardService } from '@owlmeans/entrypoint'
import type { ServerConfig, ServerContext } from '@owlmeans/server-context'

import { API_CLIENTS, API_TOKEN_RESOURCE, GATE_API_CLIENT, GUARD_API_CLIENT } from '../src/index.js'
import type { ApiClientResource, ApiClientService, ApiTokenResource } from '../src/index.js'
import { gate, makeSuite, raw } from './context.js'

const north = { entityId: 'org-north', entitySlug: 'north', profileId: 'person-1' }
const south = { entityId: 'org-south', entitySlug: 'south', profileId: 'person-2' }

const requestOf = (authorization?: string, body?: unknown): AbstractRequest =>
  ({ alias: 'api:orders:events', params: {}, query: {}, path: '/', headers: authorization != null ? { authorization } : {}, body }) as never

describe.skipIf(gate.skip)('API clients on Postgres', () => {
  const suite = makeSuite('clients')
  let booted: Promise<ServerContext<ServerConfig>> | undefined
  const context = async (): Promise<ServerContext<ServerConfig>> => await (booted ??= suite.boot({ prefix: 'kiln_', permissions: ['orders:write', 'orders:read'] }))
  const clients = async (): Promise<ApiClientService> => (await context()).service<ApiClientService>(API_CLIENTS)

  /** What the server does with a request: the guard first, then the endpoint's gate. */
  const enter = async (authorization: string, params: string[] = [], route: Record<string, string> = {}): Promise<AbstractRequest | null> => {
    const ctx = await context()
    const guard = ctx.service<GuardService>(GUARD_API_CLIENT)
    const request = { ...requestOf(authorization), params: route } as AbstractRequest
    if (await guard.match(request, {} as never) !== true) return null
    let auth: Auth | undefined
    if (await guard.handle<boolean>(request, { resolve: (value: Auth) => { auth = value } } as never) !== true) return null
    request.auth = auth
    await ctx.service<GateService>(GATE_API_CLIENT).assert(request, {} as never, params)

    return request
  }

  const exchanged = async (clientId: string, secret: string) =>
    await (await clients()).exchange(requestOf(undefined, { grant_type: 'client_credentials', client_id: clientId, client_secret: secret }))

  afterAll(suite.teardown)

  test('a generated secret lets a program act in its own organization, with its own permissions', async () => {
    const { client, secret } = await (await clients()).create(north, { name: ' Workshop ', permissions: ['orders:write'] })
    expect(client.name).toBe('Workshop')
    expect(JSON.stringify(client)).not.toContain(secret)
    const request = await enter(`Bearer ${secret}`, ['orders:write'])
    expect(request?.entity).toEqual({ id: 'org-north', slug: 'north', iamKey: 'org-north' })
    expect(request?.auth?.profileId).toBe(client.clientId)
    expect(request?.auth?.isUser).toBe(false)
    expect(request?.auth?.token).not.toBe(secret)
    await expect(enter(`Bearer ${secret}`, ['orders:read'])).rejects.toThrow('api-client:orders:read')
  })

  test('the id and secret are taken as a Basic header too, while they belong together and the client is on', async () => {
    const basic = (id: string, secret: string): string => `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`
    const { client, secret } = await (await clients()).create(north, { name: 'Packing', permissions: ['orders:write'] })
    const other = await (await clients()).create(south, { name: 'Packing', permissions: ['orders:write'] })
    expect((await enter(basic(client.clientId, secret), ['orders:write']))?.auth?.profileId).toBe(client.clientId)
    expect(await enter(basic(other.client.clientId, secret))).toBeNull()
    expect(await enter(basic(client.clientId, `${secret}x`))).toBeNull()
    await (await clients()).revoke(north, client.id)
    expect(await enter(basic(client.clientId, secret))).toBeNull()
  })

  test('a client limited to some records passes for these alone', async () => {
    const { secret } = await (await clients()).create(north, { name: 'Limited', permissions: ['orders:read'], resources: ['a'] })
    expect(await enter(`Bearer ${secret}`, ['orders:read@orderId'], { orderId: 'a' })).not.toBeNull()
    await expect(enter(`Bearer ${secret}`, ['orders:read@orderId'], { orderId: 'b' })).rejects.toThrow('orders:read@orderId')
    await expect(enter(`Bearer ${secret}`, ['orders:read@orderId'])).rejects.toThrow('orders:read@orderId')
  })

  test('the stored rows hold no usable credential', async () => {
    const { client, secret } = await (await clients()).create(north, { name: 'Stored', permissions: [] })
    const { access_token: token } = await exchanged(client.clientId, secret)
    const rows = await raw(async pool => [
      ...(await pool.query(`select * from "${suite.schema}"."api_client"`)).rows, ...(await pool.query(`select * from "${suite.schema}"."api_token"`)).rows,
    ])
    expect(rows.length).toBeGreaterThan(1)
    expect(JSON.stringify(rows)).not.toContain(secret)
    expect(JSON.stringify(rows)).not.toContain(token)
  })

  test('the secret is exchanged for a token that lives an hour', async () => {
    const { client, secret } = await (await clients()).create(north, { name: 'Exchange', permissions: ['orders:read'] })
    const grant = await exchanged(client.clientId, secret)
    expect(grant).toMatchObject({ token_type: 'Bearer', expires_in: 3600, scope: 'orders:read' })
    expect((await enter(`Bearer ${grant.access_token}`, ['orders:read']))?.auth?.profileId).toBe(client.clientId)
  })

  test('a wrong pair is refused alike, whichever half is wrong', async () => {
    const { client, secret } = await (await clients()).create(north, { name: 'Wrong', permissions: [] })
    const said = async (id: string, value: string): Promise<string> => await exchanged(id, value).then(() => 'accepted', error => String(error.message))
    expect(await said(client.clientId, `${secret}x`)).toBe(await said('kiln_client_nobody', secret))
    expect(await said(client.clientId, `${secret}x`)).not.toBe('accepted')
  })

  test('a new secret ends the old one and every token got for it', async () => {
    const { client, secret } = await (await clients()).create(north, { name: 'Rotate', permissions: [] })
    const { access_token: token } = await exchanged(client.clientId, secret)
    const next = await (await clients()).rotate(north, client.id)
    expect(next.client.clientId).toBe(client.clientId)
    expect(await enter(`Bearer ${secret}`)).toBeNull()
    expect(await enter(`Bearer ${token}`)).toBeNull()
    expect(await enter(`Bearer ${next.secret}`)).not.toBeNull()
  })

  test('a revoked client is over at once, stays in the list and gets no new secret', async () => {
    const { client, secret } = await (await clients()).create(north, { name: 'Revoke', permissions: [] })
    const { access_token: token } = await exchanged(client.clientId, secret)
    const service = await clients()
    expect((await service.revoke(north, client.id)).revokedAt).toBeInstanceOf(Date)
    await service.revoke(north, client.id)
    expect(await enter(`Bearer ${secret}`)).toBeNull()
    expect(await enter(`Bearer ${token}`)).toBeNull()
    await expect(exchanged(client.clientId, secret)).rejects.toThrow()
    await expect(service.rotate(north, client.id)).rejects.toThrow('revoked')
    expect((await service.list(north)).some(each => each.id === client.id)).toBe(true)
  })

  test('another organization neither sees a client nor touches it', async () => {
    const service = await clients()
    const { client, secret } = await service.create(north, { name: 'Foreign', permissions: [] })
    expect((await service.list(south)).some(each => each.id === client.id)).toBe(false)
    await expect(service.revoke(south, client.id)).rejects.toThrow()
    await expect(service.rotate(south, client.id)).rejects.toThrow()
    expect(await enter(`Bearer ${secret}`)).not.toBeNull()
  })

  test('a credential whose time is over admits nothing, and an exchange never outlives its client', async () => {
    const ctx = await context()
    const { client, secret } = await (await clients()).create(north, { name: 'Ends', permissions: [], expiresIn: 60 })
    expect((await exchanged(client.clientId, secret)).expires_in).toBeLessThanOrEqual(60)
    const long = await (await clients()).create(north, { name: 'Token ends', permissions: [] })
    const { access_token: token } = await exchanged(long.client.clientId, long.secret)
    const tokens = ctx.resource<ApiTokenResource>(API_TOKEN_RESOURCE)
    const row = await tokens.load({ client: long.client.id })
    await tokens.patch({ id: row!.id!, expiresAt: new Date(Date.now() - 1000) })
    expect(await enter(`Bearer ${token}`)).toBeNull()
    await ctx.resource<ApiClientResource>('api-client').patch({ id: client.id, expiresAt: new Date(Date.now() - 1000) })
    expect(await enter(`Bearer ${secret}`)).toBeNull()
    // The expired token of a client goes with its next exchange.
    await exchanged(long.client.clientId, long.secret)
    expect(await tokens.count({ client: long.client.id })).toBe(1)
  })

  test('a permission the application does not have, and a client with no name, are refused', async () => {
    const service = await clients()
    await expect(service.create(north, { name: 'Odd', permissions: ['orders:delete'] })).rejects.toThrow('permission:orders:delete')
    await expect(service.create(north, { name: '  ', permissions: [] })).rejects.toThrow('name')
  })

  test('a person signed in another way is not a program', async () => {
    const ctx = await context()
    expect(await ctx.service<GuardService>(GUARD_API_CLIENT).match(requestOf('OIDC-WRAPPED-TOKEN abc'), {} as never)).toBe(false)
    const person = { ...requestOf(), auth: { type: 'oidc', permissions: [{ scope: 'x', permissions: { 'orders:write': true } }] } } as never
    await expect(ctx.service<GateService>(GATE_API_CLIENT).assert(person, {} as never, ['orders:write'])).rejects.toThrow('api-client')
  })

  test('a second boot finds the tables as they are', async () => {
    await (await clients()).list(north)
    const again = await suite.boot({ prefix: 'kiln_' })
    expect((await again.service<ApiClientService>(API_CLIENTS).list(north)).length).toBeGreaterThan(5)
  })
})
