import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import type { AddressInfo, Server } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DEFAULT_GUARD } from '@owlmeans/auth-common'
import { AppType } from '@owlmeans/context'
import { configureLog, logConfig } from '@owlmeans/log'
import { IntrinsicStatus, makePlanningProtocols, WorkcardKind } from '@owlmeans/planning'
import type { AnyTypeSchema, PlanningPlugin, StatusFlowSchema } from '@owlmeans/planning'
import { appendApiServer } from '@owlmeans/server-api'
import { config, makeServerContext } from '@owlmeans/server-context'
import type { ServerConfig, ServerContext } from '@owlmeans/server-context'
import { appendPlanningService, makeMemoryPlanningStore, servePlanningEntrypoints } from '@owlmeans/server-planning'
import { makeMockGuard, USER } from '@owlmeans/test-auth'
import { TestLevel } from '@owlmeans/viable-common'
import { TestKitMisconfigured } from '../src/errors.js'
import { makeTestKit } from '../src/kit.js'
import type { TestKit } from '../src/kit/types.js'
import { createRelayModel } from '../src/model/relay.js'
import type { TestPlanningSurface } from '../src/planning/types.js'

/**
 * `kit.planning.through` against the stock planning handlers of `@owlmeans/server-planning` over its memory store
 * (data-defined schemas on), served by a real loopback API server — the tree a project mounts at
 * `appProtocols.api.planning`. Offline.
 */

const ORG = 'kit-planning-org'
const BOARD = 'kit:board'
const TASK = 'kit:task'

const flows: StatusFlowSchema[] = [
  {
    id: 'kit:board', version: 1,
    statuses: [{ key: 'open', intrinsic: IntrinsicStatus.Planned, initial: true }, { key: 'closed', intrinsic: IntrinsicStatus.Closed, terminal: true }],
    transitions: [{ name: 'close', from: ['open'], to: 'closed', explicit: true }],
  },
  {
    id: 'kit:task', version: 1,
    statuses: [{ key: 'todo', intrinsic: IntrinsicStatus.Planned, initial: true }, { key: 'done', intrinsic: IntrinsicStatus.Closed, terminal: true }],
    transitions: [{ name: 'finish', from: ['todo'], to: 'done', explicit: true }],
  },
]
const types: AnyTypeSchema[] = [
  {
    type: BOARD, kind: WorkcardKind.Project, version: 1, fields: { type: 'object', additionalProperties: true },
    flows: ['kit:board'], cardTypes: [TASK], specifications: [],
  },
  {
    type: TASK, kind: WorkcardKind.Card, version: 1, overridable: true,
    fields: { type: 'object', properties: { estimate: { type: 'number' } }, additionalProperties: false },
    flows: ['kit:task'], specifications: [],
  },
]
const plugin: PlanningPlugin = { name: 'kit-fixtures', order: 0, schemas: { types, flows } }

const tree = makePlanningProtocols({ base: { alias: 'api:planning' }, guards: DEFAULT_GUARD, definitions: true })

const dir = mkdtempSync(join(tmpdir(), 'viable-test-kit-planning-'))
let server: { listen: (options: { port: number, host: string }) => Promise<unknown>, close: () => Promise<unknown>, server: Server }
let kit: TestKit
let planning: TestPlanningSurface
let level: ReturnType<typeof logConfig>['level']

beforeAll(async () => {
  level = logConfig().level
  configureLog({ level: 'silent' })
  const service = 'kit-planning-api'
  const context = makeServerContext(config<ServerConfig>(service, {
    services: { [service]: { service, type: AppType.Backend, host: '127.0.0.1', default: true } },
    security: { unsecure: true },
  } as Partial<ServerConfig>)) as ServerContext<ServerConfig>
  appendApiServer(context)
  // The app's own guard: a request with the probe's authorization is the organization's owner.
  context.registerService(makeMockGuard({
    alias: DEFAULT_GUARD, auth: { ...USER, profileId: 'profile-owner', entitySlug: ORG },
    allow: request => typeof request.headers?.authorization === 'string' && request.headers.authorization !== '',
  }))
  appendPlanningService(context, { store: makeMemoryPlanningStore({ schemas: true }), plugins: [plugin] })
  context.registerEntrypoints(servePlanningEntrypoints(tree))
  context.configure()
  await context.init()
  server = (context as ServerContext<ServerConfig> & { getApiServer: () => { server: typeof server } }).getApiServer().server
  await server.listen({ port: 0, host: '127.0.0.1' })
  const port = (server.server.address() as AddressInfo).port

  const ticket = join(dir, 'viable-probe.json')
  writeFileSync(ticket, JSON.stringify({ secret: 'k'.repeat(40), expiresAt: Date.now() + 3_600_000 }))
  kit = makeTestKit({
    level: TestLevel.Integration,
    env: {
      level: TestLevel.Integration,
      apps: [{ name: 'main', webUrl: 'http://127.0.0.1:1', apiUrl: `http://127.0.0.1:${port}` }],
      probeTicket: ticket, chromiumArgs: [], missing: [],
    },
    model: createRelayModel('', 'not used'),
    protocols: tree,
  })
  planning = kit.planning.through(kit.api.as('owner'), tree)
})
afterAll(async () => {
  await server.close()
  rmSync(dir, { recursive: true, force: true })
  configureLog({ level })
})

describe('viable-test-kit — planning', () => {
  test('a container of the one project type, a card in it, a move by the code flow', async () => {
    const board = await planning.container('Sprint 1')
    expect(board).toMatchObject({ kind: WorkcardKind.Project, type: BOARD, title: 'Sprint 1', status: 'open' })

    const card = await planning.card(board, { type: TASK, title: 'Write the brief', fields: { estimate: 3 } })
    expect(card).toMatchObject({ type: TASK, parent: board.id, status: 'todo', fields: { estimate: 3 } })
    expect((await planning.move(card, 'done')).status).toBe('done')
    expect((await planning.cards(board.id!)).map(each => each.title)).toEqual(['Write the brief'])
  })

  test('stages: a valid flow at the container\'s layer — the card lands in its stage and moves by label', async () => {
    const board = await planning.container('Hiring', { type: BOARD })
    const flow = await planning.stages(board, ['Applied', 'Phone screen', 'On site', 'Hired'], { type: TASK })

    expect(flow.id).toBe(`${TASK}-stages`)
    expect(flow.statuses.map(status => [status.key, status.intrinsic, status.initial === true, status.terminal === true])).toEqual([
      ['applied', IntrinsicStatus.Planned, true, false],
      ['phone-screen', IntrinsicStatus.InProgress, false, false],
      ['on-site', IntrinsicStatus.InProgress, false, false],
      ['hired', IntrinsicStatus.Closed, false, true],
    ])
    expect(flow.transitions.every(rule => rule.explicit === true && Array.isArray(rule.from) && !rule.from.includes(rule.to))).toBe(true)

    // The flow is the container's own: its layer resolves the type with it, the organization's keeps the code flow.
    const layer = await kit.api.as('owner').call(tree.schema.list, { query: { project: board.id! } })
    expect(layer.types.find(type => type.type === TASK)?.flows).toEqual([flow.id])
    expect(layer.flows.some(each => each.id === flow.id)).toBe(true)
    const organization = await kit.api.as('owner').call(tree.schema.list, { query: {} })
    expect(organization.types.find(type => type.type === TASK)?.flows).toEqual(['kit:task'])

    const card = await planning.card(board, { type: TASK, title: 'Ada', status: 'Phone screen' })
    expect(card.status).toBe('phone-screen')
    expect((await planning.move(card.id!, 'On site')).status).toBe('on-site')
    expect((await planning.move(card, 'hired')).status).toBe('hired')
    expect((await planning.move(card, 'applied')).status).toBe('applied')
    expect((await planning.cards(board)).map(each => [each.title, each.status])).toEqual([['Ada', 'applied']])

    // Another container keeps the code flow.
    const other = await planning.container('Elsewhere')
    expect((await planning.card(other, { type: TASK, title: 'Plain' })).status).toBe('todo')
  })

  test('a move to a status the flow cannot reach names the choices; an unknown stage names the statuses', async () => {
    const board = await planning.container('Errors')
    const card = await planning.card(board, { type: TASK, title: 'Stuck' })

    const missing = await planning.move(card, 'archived').then(() => null, (error: unknown) => error)
    expect(missing).toBeInstanceOf(TestKitMisconfigured)
    expect(String((missing as Error).message)).toContain('it moves to done')
    expect(String((missing as Error).message)).toContain('statuses: todo, done')
    await planning.move(card, 'done')
    await expect(planning.move(card, 'done')).rejects.toThrow(/from here it moves to nothing/)

    await expect(planning.card(board, { type: TASK, title: 'Nowhere', status: 'Backlog' })).rejects.toThrow(/no status "Backlog".*todo, done/)
    await expect(planning.stages(board, ['Only one'], { type: TASK })).rejects.toBeInstanceOf(TestKitMisconfigured)
    await expect(planning.stages(board, ['A', 'B'], { type: BOARD })).rejects.toThrow(/not a card type/)
    await expect(planning.container('Typed', { type: 'kit:none' })).rejects.toThrow()
  })

  test('the same label twice gets a key of its own', async () => {
    const board = await planning.container('Twice')
    const flow = await planning.stages(board, ['Review', 'Review', 'Done'], { type: TASK })

    expect(flow.statuses.map(status => status.key)).toEqual(['review', 'review-2', 'done'])
  })
})
