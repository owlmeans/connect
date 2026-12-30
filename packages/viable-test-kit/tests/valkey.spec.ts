import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { configureLog, logConfig } from '@owlmeans/log'
import { TestKitMisconfigured } from '../src/errors.js'
import { createTestValkeyKit } from '../src/valkey.js'
import { TEST_VALKEY_COMMANDS } from '../src/valkey/consts.js'
import type { TestValkeyClient, TestValkeyKit } from '../src/valkey/types.js'

/**
 * `kit.valkey`: the store of the test stack, written and read directly under the stack's prefix. What it refuses and
 * how it connects run offline over a fake client; what really lands on the server runs against the local test store,
 * env-gated like the jobs spec: `tmp/e2e/host.env` naming a loopback `REDIS_URL` (read, never printed).
 */

const saved = { url: process.env.VALKEY_URL, prefix: process.env.VALKEY_PREFIX }
let level: ReturnType<typeof logConfig>['level']
beforeAll(() => { level = logConfig().level; configureLog({ level: 'silent' }) })
afterAll(() => {
  configureLog({ level })
  for (const [name, value] of [['VALKEY_URL', saved.url], ['VALKEY_PREFIX', saved.prefix]] as const) {
    if (value == null) delete process.env[name]
    else process.env[name] = value
  }
})

interface FakeStore {
  kit: TestValkeyKit
  calls: Array<readonly (string | number)[]>
  opened: string[]
  closed: () => number
}

const fakeStore = (answers: Record<string, unknown> = {}, prefix = 'run1:e2e:'): FakeStore => {
  const calls: FakeStore['calls'] = []
  const opened: string[] = []
  let closed = 0
  const client: TestValkeyClient = {
    call: async (name, ...args) => {
      calls.push([name, ...args])

      return answers[name] ?? null
    },
    quit: async () => { closed++ },
  }

  return { kit: createTestValkeyKit({ prefix, connect: async keyPrefix => { opened.push(keyPrefix); return client } }), calls, opened, closed: () => closed }
}

describe('viable-test-kit — valkey, over a fake client', () => {
  test('it opens one connection on the first use, with the stack\'s prefix on every key, and closes it', async () => {
    const { kit, calls, opened, closed } = fakeStore({ get: 'v', del: 2 })
    expect(kit.prefix()).toBe('run1_e2e_-')
    expect(opened).toEqual([])
    await kit.close()
    expect(closed()).toBe(0)

    await kit.set('note:1', 'text')
    await kit.set('note:2', { id: '2', tags: ['a'] }, { seconds: 60 })
    expect(await kit.get('note:1')).toBe('v')
    expect(await kit.del('note:1', 'note:2')).toBe(2)
    expect(await kit.del()).toBe(0)
    expect(await kit.command('HSET', 'hash', 'field', 1)).toBeNull()
    expect(calls).toEqual([
      ['set', 'note:1', 'text'], ['set', 'note:2', '{"id":"2","tags":["a"]}', 'EX', 60], ['get', 'note:1'], ['del', 'note:1', 'note:2'],
      ['hset', 'hash', 'field', 1],
    ])
    expect(opened).toEqual(['run1_e2e_-'])

    await kit.close()
    await kit.close()
    expect(closed()).toBe(1)
    await kit.get('note:1')
    expect(opened).toHaveLength(2)
  })

  test('it runs only commands on keys they name: none for the server, another database, a script or a pattern', async () => {
    const { kit, calls, opened } = fakeStore()
    for (const name of [
      'flushall', 'FLUSHDB', 'config', 'keys', 'scan', 'select', 'swapdb', 'move', 'copy', 'migrate', 'eval', 'evalsha', 'fcall', 'script',
      'sort', 'sort_ro', 'shutdown', 'multi', 'exec', 'subscribe', 'publish', 'client', 'acl', 'debug', 'dump', 'restore', 'blpop', 'wait', ' flushall ', '',
    ]) {
      const refused = kit.command(name)
      await expect(refused).rejects.toBeInstanceOf(TestKitMisconfigured)
      expect(TEST_VALKEY_COMMANDS).not.toContain(name.trim().toLowerCase())
    }
    await expect(kit.command('flushall')).rejects.toThrow('kit.valkey runs no "flushall": only commands on the stack\'s own keys (append, ')
    // A value that is neither text nor a number would reach the server as something else than what was meant.
    await expect(kit.command('hset', 'k', 'f', { a: 1 } as never)).rejects.toThrow('argument 3 of kit.valkey\'s "hset"')
    await expect(kit.set('k', undefined)).rejects.toThrow('was given no value')
    expect(calls).toEqual([])
    expect(opened).toEqual([])
  })

  test('a walk over the keys names the prefix itself, and answers them without it', async () => {
    const pages: Array<[string, string[]]> = [['7', ['run1_e2e_-b', 'run1_e2e_-a']], ['0', ['run1_e2e_-a']]]
    const asked: unknown[][] = []
    const kit = createTestValkeyKit({
      prefix: 'run1:e2e:',
      connect: async () => ({ call: async (...args) => { asked.push(args); return pages.shift() }, quit: async () => undefined }),
    })
    expect(await kit.keys('note:*')).toEqual(['a', 'b'])
    expect(asked.map(call => [call[0], call[1], call[3]])).toEqual([['scan', '0', 'run1_e2e_-note:*'], ['scan', '7', 'run1_e2e_-note:*']])
  })

  test('a store that never answers is said so, and nothing is left waiting for it', async () => {
    const kit = createTestValkeyKit({ url: 'redis://127.0.0.1:1', prefix: 'p' })
    await expect(kit.get('k')).rejects.toThrow('unavailable — the key-value store of the test stack did not answer')
    await kit.close()
  }, 30_000)

  test('without a store or a prefix it says which variable is missing, and a connection that failed is opened afresh', async () => {
    delete process.env.VALKEY_URL
    delete process.env.VALKEY_PREFIX
    await expect(createTestValkeyKit().get('k')).rejects.toThrow(/VALKEY_PREFIX is not set — the store is written under a test stack's prefix/)
    await expect(createTestValkeyKit({ prefix: 'p' }).get('k')).rejects.toThrow(/VALKEY_URL is not set — the project has no key-value store/)
    await expect(createTestValkeyKit({ prefix: 'p', url: 'nowhere' }).get('k')).rejects.toThrow(/VALKEY_URL is not a URL/)
    let attempts = 0
    const kit = createTestValkeyKit({
      prefix: 'p',
      connect: async () => {
        if (++attempts === 1) throw new Error('refused')

        return { call: async () => 'there', quit: async () => undefined }
      },
    })
    await expect(kit.get('k')).rejects.toThrow('refused')
    expect(await kit.get('k')).toBe('there')
  })
})

/** `tmp/e2e/host.env`'s loopback `REDIS_URL`, from the nearest checkout above the working directory. */
const redisUrl = (): string | null => {
  for (const start of [process.env.PWD, process.cwd(), import.meta.dir]) {
    for (let dir = start != null ? resolve(start) : null; dir != null; dir = dirname(dir) === dir ? null : dirname(dir)) {
      const candidate = join(dir, 'tmp', 'e2e', 'host.env')
      if (!existsSync(candidate)) continue
      const line = readFileSync(candidate, 'utf8').split('\n').find(entry => entry.startsWith('REDIS_URL='))
      const value = line?.slice('REDIS_URL='.length).trim().replace(/^["']|["']$/g, '')
      try {
        return value != null && value !== '' && ['127.0.0.1', 'localhost'].includes(new URL(value).hostname) ? value : null
      } catch {
        return null
      }
    }
  }

  return null
}

const url = redisUrl()

if (url == null) {
  describe('viable-test-kit — valkey on the store', () => {
    test.skip('skipped: tmp/e2e/host.env with a loopback REDIS_URL is not present', () => {})
  })
} else {
  const run = `vtk_store_${Math.random().toString(36).slice(2, 10)}`
  const kit = createTestValkeyKit({ url, prefix: `${run}:e2e:` })
  /** The same store under a prefix one step above: it sees what the other two wrote under their own. */
  const above = createTestValkeyKit({ url, prefix: run })
  const other = createTestValkeyKit({ url, prefix: `${run}:other:` })

  afterAll(async () => {
    for (const each of [kit, other]) await each.del(...await each.keys())
    await Promise.all([kit.close(), other.close(), above.close()])
  })

  describe('viable-test-kit — valkey on the store', () => {
    test('every key lands under the stack\'s prefix, whatever the command, and no other prefix is seen or touched', async () => {
      await other.set('note:1', 'theirs')
      await kit.set('note:1', { id: '1', title: 'Ours' })
      await kit.command('mset', 'a', '1', 'b', '2')
      await kit.command('hset', 'hash', 'field', 'value', 'count', 3)
      await kit.command('zadd', 'z1', 1, 'x', 2, 'y')
      await kit.command('zadd', 'z2', 5, 'y')
      expect(await kit.command('zunionstore', 'both', 2, 'z1', 'z2')).toBe(2)
      expect(await kit.command('zscore', 'both', 'y')).toBe('7')
      expect(await kit.command('xadd', 'stream', '*', 'k', 'v')).toBeString()
      await kit.command('rename', 'b', 'renamed')

      expect(JSON.parse(await kit.get('note:1') ?? '')).toEqual({ id: '1', title: 'Ours' })
      expect(await kit.keys()).toEqual(['a', 'both', 'hash', 'note:1', 'renamed', 'stream', 'z1', 'z2'])
      expect(await kit.keys('z*')).toEqual(['z1', 'z2'])
      expect(await kit.command('hgetall', 'hash')).toEqual({ field: 'value', count: '3' })
      expect(await other.keys()).toEqual(['note:1'])
      expect(await other.get('note:1')).toBe('theirs')
      // Seen from outside: `<run>-…` is another prefix than either, so a kit of it sees neither.
      expect(await above.keys()).toEqual([])
      expect(await kit.get(`${other.prefix()}note:1`)).toBeNull()
    }, 30_000)

    test('a key written for some seconds ends by itself', async () => {
      await kit.set('short', 'x', { seconds: 100 })
      const left = await kit.command('ttl', 'short') as number
      expect(left).toBeGreaterThan(90)
      expect(await kit.command('ttl', 'a')).toBe(-1)
    }, 30_000)
  })
}
