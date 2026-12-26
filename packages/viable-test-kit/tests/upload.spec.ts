import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import type { AddressInfo, Server } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DEFAULT_GUARD, makeEntityScope } from '@owlmeans/auth-common'
import { AppType } from '@owlmeans/context'
import { createDirectorySink, createWorkspace } from '@owlmeans/file-streams'
import { configureLog, logConfig } from '@owlmeans/log'
import { appendApiServer } from '@owlmeans/server-api'
import { config, makeServerContext } from '@owlmeans/server-context'
import type { ServerConfig, ServerContext } from '@owlmeans/server-context'
import { appendUploadService, createResourceSessionStore, makeUploadHandlers, treeReceiver } from '@owlmeans/server-upload'
import type { StoredUploadSession } from '@owlmeans/server-upload'
import { createStaticResource } from '@owlmeans/static-resource'
import { makeMockGuard, USER } from '@owlmeans/test-auth'
import { makeUploadProtocols, UploadedFileStatus, UploadSessionStatus } from '@owlmeans/upload'
import { TestLevel } from '@owlmeans/viable-common'
import { TestKitMisconfigured } from '../src/errors.js'
import { makeTestKit } from '../src/kit.js'
import type { TestKit } from '../src/kit/types.js'
import { createRelayModel } from '../src/model/relay.js'

/**
 * `kit.upload.through(...).send` against the stock upload handlers of `@owlmeans/server-upload` (a static-resource
 * session store, a tree receiver into a folder) served by a real loopback API server. Offline.
 */

const ORG = 'kit-upload-org'
const MiB = 1024 * 1024
const uploads = makeUploadProtocols({ alias: 'api:uploads', path: '/uploads', guards: DEFAULT_GUARD, maxFileBytes: MiB })
const unbound = makeUploadProtocols({ alias: 'api:other-uploads', path: '/other-uploads', guards: DEFAULT_GUARD, maxFileBytes: MiB })

const dir = mkdtempSync(join(tmpdir(), 'viable-test-kit-upload-'))
const delivered = join(dir, 'delivered')
const local = join(dir, 'local')
let server: { listen: (options: { port: number, host: string }) => Promise<unknown>, close: () => Promise<unknown>, server: Server }
let kit: TestKit
let apiUrl = ''
let ticket = ''
let level: ReturnType<typeof logConfig>['level']

beforeAll(async () => {
  level = logConfig().level
  configureLog({ level: 'silent' })
  const service = 'kit-upload-api'
  const context = makeServerContext(config<ServerConfig>(service, {
    services: { [service]: { service, type: AppType.Backend, host: '127.0.0.1', default: true } },
    security: { unsecure: true },
  } as Partial<ServerConfig>)) as ServerContext<ServerConfig>
  appendApiServer(context)
  context.registerService(makeMockGuard({
    alias: DEFAULT_GUARD, auth: { ...USER, entitySlug: ORG },
    allow: request => typeof request.headers?.authorization === 'string' && request.headers.authorization !== '',
  }))
  const uploadService = appendUploadService(context, {
    alias: 'kit-upload',
    sessions: createResourceSessionStore(createStaticResource<StoredUploadSession>('kit-upload', 'kit-upload-sessions')),
    receiver: treeReceiver(session => createDirectorySink(join(delivered, session.id), { onConflict: 'overwrite' })),
    workspace: createWorkspace({ root: join(dir, 'workspace') }),
  })
  context.registerEntrypoints(makeUploadHandlers(uploadService, {
    scopeOf: (request, session) => ({ organization: makeEntityScope(request).entityKeyOf() ?? 'guest', purpose: `upload-${session.id}` }),
  }).serve(uploads))
  context.configure()
  await context.init()
  server = (context as ServerContext<ServerConfig> & { getApiServer: () => { server: typeof server } }).getApiServer().server
  await server.listen({ port: 0, host: '127.0.0.1' })
  apiUrl = `http://127.0.0.1:${(server.server.address() as AddressInfo).port}`

  ticket = join(dir, 'viable-probe.json')
  writeFileSync(ticket, JSON.stringify({ secret: 'u'.repeat(40), expiresAt: Date.now() + 3_600_000 }))
  kit = makeTestKit({
    level: TestLevel.Integration,
    env: {
      level: TestLevel.Integration,
      apps: [{ name: 'main', webUrl: 'http://127.0.0.1:1', apiUrl }],
      probeTicket: ticket, chromiumArgs: [], missing: [],
    },
    model: createRelayModel('', 'not used'),
    protocols: uploads,
  })

  mkdirSync(join(local, 'brief', 'notes'), { recursive: true })
  writeFileSync(join(local, 'brief', 'readme.md'), '# The brief\n\nWhat the app is for.\n')
  writeFileSync(join(local, 'brief', 'notes', 'todo.txt'), 'call the client\n')
  // An executable is refused by the default policy even under an honest name.
  writeFileSync(join(local, 'tool.bin'), Buffer.concat([Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01, 0x01, 0x00]), Buffer.alloc(120)]))
})
afterAll(async () => {
  await server.close()
  rmSync(dir, { recursive: true, force: true })
  configureLog({ level })
})

describe('viable-test-kit — upload', () => {
  test('local paths: a folder sends every file under it; the session is sealed; refs name the accepted ones', async () => {
    const sent = await kit.upload.through(kit.api.as('owner'), uploads).send([join(local, 'brief'), join(local, 'tool.bin')])

    expect(sent.session.status).toBe(UploadSessionStatus.Sealed)
    expect(sent.files.map(file => [file.path, file.status])).toEqual([
      ['brief/notes/todo.txt', UploadedFileStatus.Accepted],
      ['brief/readme.md', UploadedFileStatus.Accepted],
      ['tool.bin', UploadedFileStatus.Rejected],
    ])
    expect(sent.files[2]!.reason).toBeDefined()
    const accepted = sent.files.filter(file => file.status === UploadedFileStatus.Accepted)
    expect(sent.refs).toEqual(accepted.map(file => ({ session: sent.session.id, file: file.id })))
    expect(readFileSync(join(delivered, sent.session.id, 'brief', 'readme.md'), 'utf8')).toContain('The brief')
  })

  test('ready inputs and an open request', async () => {
    const body = new TextEncoder().encode('id,name\n1,Ada\n')
    const sent = await kit.upload.through(kit.api.as('owner'), uploads)
      .send([{ path: 'people.csv', body, size: body.byteLength, type: 'text/csv' }], { open: { expect: { files: 1, bytes: body.byteLength } } })

    expect(sent.files.map(file => [file.path, file.status])).toEqual([['people.csv', UploadedFileStatus.Accepted]])
    expect(sent.refs).toEqual([{ session: sent.session.id, file: sent.files[0]!.id }])
  })

  test('a document of the kit in each format is a file the stock handlers accept as what it says it is', async () => {
    const documents = (['md', 'txt', 'html', 'docx', 'doc', 'pdf'] as const).map(format => kit.documents.sample(format))
    const sent = await kit.upload.through(kit.api.as('owner'), uploads).send(documents.map(document => document.upload))

    expect(sent.files.map(file => [file.path, file.status, file.reason])).toEqual(documents.map(document => [document.name, UploadedFileStatus.Accepted, undefined]))
    expect(sent.refs).toHaveLength(documents.length)
  })

  test('a tree the kit was not given is refused naming the entrypoint', async () => {
    await expect(kit.upload.through(kit.api.as('owner'), unbound).send([join(local, 'tool.bin')]))
      .rejects.toBeInstanceOf(TestKitMisconfigured)
  })

  test('a tree one other app serves is sent to that app, as a call of it is', async () => {
    const two = makeTestKit({
      level: TestLevel.Integration,
      env: {
        level: TestLevel.Integration,
        // The persona's own app listens nowhere: only the app that serves the tree can answer.
        apps: [{ name: 'main', webUrl: 'http://127.0.0.1:1', apiUrl: 'http://127.0.0.1:1' }, { name: 'papers', webUrl: 'http://127.0.0.1:1', apiUrl }],
        probeTicket: ticket, chromiumArgs: [], missing: [],
      },
      model: createRelayModel('', 'not used'),
    })
    two.api.use(uploads, 'papers')
    const sent = await two.upload.through(two.api.as('owner'), uploads).send([join(local, 'brief', 'readme.md')])

    expect(sent.refs).toHaveLength(1)
  })

  test('a session the app refuses to open fails the send', async () => {
    await expect(kit.upload.through(kit.api.guest(), uploads).send([join(local, 'brief', 'readme.md')]))
      .rejects.toThrow('opening an upload session (api:uploads:open, as a guest signed in to app main)')
  })
})
