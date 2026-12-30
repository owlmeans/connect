import { brokerHelper } from './broker.js'
import { TestKitMisconfigured, TestKitUnavailable } from './errors.js'
import { TEST_VALKEY_ANSWER_MS, TEST_VALKEY_NEEDS, TEST_VALKEY_SCAN } from './valkey/consts.local.js'
import { TEST_VALKEY_COMMANDS, TEST_VALKEY_SERVICE } from './valkey/consts.js'
import type { TestValkeyClient, TestValkeyConnect, TestValkeyKit, TestValkeyOptions } from './valkey/types.js'
import type { TestValkeyService } from './valkey/types.local.js'

/**
 * The store part: direct commands on the key-value store the test stack's processes use, under the stack's key prefix.
 * The client puts the prefix on every key a command names, and only the commands that name their keys are run, so no
 * test reaches another prefix or the server itself. The packages load on the first use only.
 */
export const createTestValkeyKit = (opts: TestValkeyOptions = {}): TestValkeyKit => {
  let opened: Promise<TestValkeyClient> | null = null

  const prefix: TestValkeyKit['prefix'] = () => brokerHelper.namespaceOf(opts, TEST_VALKEY_NEEDS)

  const answers = async (client: TestValkeyClient): Promise<boolean> => {
    let timer: NodeJS.Timeout | undefined
    const late = new Promise<boolean>(resolve => { timer = setTimeout(() => { resolve(false) }, TEST_VALKEY_ANSWER_MS) })
    try {
      return await Promise.race([client.call('ping').then(() => true), late])
    } finally {
      clearTimeout(timer)
    }
  }

  /** The redis service of the stack's own processes, on their address: its client, copied with the prefix on every key. */
  const connect: TestValkeyConnect = async keyPrefix => {
    const [{ config, makeServerContext }, { appendRedis, DEFAULT_ALIAS: alias }] =
      await Promise.all([import('@owlmeans/server-context'), import('@owlmeans/redis')])
    const context = makeServerContext(config(TEST_VALKEY_SERVICE, { dbs: [brokerHelper.dbOf(alias, opts, TEST_VALKEY_NEEDS)] }))
    appendRedis(context)
    context.configure()
    await context.init()
    const service = context.service(alias) as unknown as TestValkeyService
    const client = (await service.client(alias)).duplicate({ keyPrefix })
    if (!await answers(client)) {
      client.disconnect()
      brokerHelper.drop(service)
      throw new TestKitUnavailable(`the key-value store of the test stack did not answer within ${TEST_VALKEY_ANSWER_MS / 1000} s`)
    }

    return {
      call: async (name, ...args) => await client.call(name, ...args),
      quit: async () => {
        await client.quit().catch(() => undefined)
        await brokerHelper.release(service)
      },
    }
  }

  const clientOf = async (): Promise<TestValkeyClient> => {
    const keyPrefix = prefix()
    opened ??= (opts.connect ?? connect)(keyPrefix)
    try {
      return await opened
    } catch (error) {
      // A store that never answered: the next call connects afresh.
      opened = null
      throw error
    }
  }

  const command: TestValkeyKit['command'] = async (name, ...args) => {
    const asked = String(name).trim().toLowerCase()
    if (!TEST_VALKEY_COMMANDS.includes(asked)) {
      throw new TestKitMisconfigured(`kit.valkey runs no "${name}": only commands on the stack's own keys (${TEST_VALKEY_COMMANDS.join(', ')})`)
    }
    const wrong = args.findIndex(argument => typeof argument !== 'string' && typeof argument !== 'number')
    if (wrong >= 0) {
      throw new TestKitMisconfigured(`argument ${wrong + 1} of kit.valkey's "${asked}" is neither text nor a number — a record goes as JSON.stringify(record)`)
    }

    return await (await clientOf()).call(asked, ...args)
  }

  const get: TestValkeyKit['get'] = async key => await command('get', key) as string | null

  const set: TestValkeyKit['set'] = async (key, value, setOpts = {}) => {
    const text = typeof value === 'string' ? value : JSON.stringify(value)
    if (text === undefined) throw new TestKitMisconfigured(`kit.valkey.set("${key}") was given no value`)
    await command('set', key, text, ...(setOpts.seconds != null ? ['EX', setOpts.seconds] : []))
  }

  const del: TestValkeyKit['del'] = async (...keys) => keys.length === 0 ? 0 : Number(await command('del', ...keys))

  /** A walk, never `KEYS`: it is over the whole server, so the pattern carries the prefix itself — no key argument does. */
  const keys: TestValkeyKit['keys'] = async (pattern = '*') => {
    const [client, own] = [await clientOf(), prefix()]
    const found = new Set<string>()
    let cursor = '0'
    do {
      const [next, batch] = await client.call('scan', cursor, 'MATCH', `${own}${pattern}`, 'COUNT', TEST_VALKEY_SCAN) as [string, string[]]
      cursor = String(next)
      for (const key of batch) found.add(key.slice(own.length))
    } while (cursor !== '0')

    return [...found].sort()
  }

  const close: TestValkeyKit['close'] = async () => {
    const open = opened
    opened = null
    await (await open?.catch(() => null))?.quit().catch(() => undefined)
  }

  return { prefix, get, set, del, keys, command, close }
}
