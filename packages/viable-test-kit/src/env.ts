import { TEST_ENV_TABLE, TestEnv } from '@owlmeans/viable-common'
import type { TestStackApp } from '@owlmeans/viable-common'
import { TestKitMisconfigured } from './errors.js'
import type { TestEnvHelper } from './env/types.js'

export const createTestEnvHelper = (): TestEnvHelper => {
  const value: TestEnvHelper['value'] = (name, source = process.env) => {
    const raw = source[name]

    return raw == null || raw.trim() === '' ? undefined : raw.trim()
  }

  const isApp = (entry: unknown): entry is TestStackApp => {
    if (entry == null || typeof entry !== 'object') return false
    const app = entry as Record<string, unknown>

    return typeof app.name === 'string' && typeof app.webUrl === 'string' && typeof app.apiUrl === 'string'
  }

  const apps: TestEnvHelper['apps'] = raw => {
    if (raw == null || raw.trim() === '') return []
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      throw new TestKitMisconfigured(`${TestEnv.Apps} is not JSON`)
    }
    const list = Array.isArray(parsed)
      ? parsed
      : (parsed != null && typeof parsed === 'object' && Array.isArray((parsed as { apps?: unknown }).apps))
        ? (parsed as { apps: unknown[] }).apps
        : null
    if (list == null || !list.every(isApp)) {
      throw new TestKitMisconfigured(`${TestEnv.Apps} must be a list of { name, webUrl, apiUrl }`)
    }

    return list.map(app => ({ name: app.name, webUrl: app.webUrl, apiUrl: app.apiUrl }))
  }

  const app: TestEnvHelper['app'] = (list, name) => {
    if (list.length === 0) {
      throw new TestKitMisconfigured(`no test stack apps: ${TestEnv.Apps} is not set`)
    }
    if (name != null && name !== '') {
      const named = list.find(entry => entry.name === name)
      if (named == null) {
        throw new TestKitMisconfigured(`the test stack has no app "${name}" (${list.map(entry => entry.name).join(', ')})`)
      }

      return named
    }

    // The stack's first app: the one the run is about (`TestStackUpArgs.app`), else the tree's first — `main`.
    return list[0]!
  }

  const args: TestEnvHelper['args'] = raw => raw == null ? [] : raw.split(/\s+/).filter(arg => arg !== '')

  const read: TestEnvHelper['read'] = (level, source = process.env) => {
    const missing = TEST_ENV_TABLE
      .filter(entry => entry.levels.includes(level) && value(entry.name, source) == null)
      .map(entry => entry.name)
    const modelUrl = value(TestEnv.ModelUrl, source)
    const modelKey = value(TestEnv.ModelKey, source)
    const probeTicket = value(TestEnv.ProbeTicket, source)
    const identities = value(TestEnv.Identities, source)
    const dbSchema = value(TestEnv.DbSchema, source)
    const artifacts = value(TestEnv.Artifacts, source)

    return {
      level,
      ...(modelUrl != null ? { modelUrl } : {}),
      ...(modelKey != null ? { modelKey } : {}),
      apps: apps(value(TestEnv.Apps, source)),
      ...(probeTicket != null ? { probeTicket } : {}),
      ...(identities != null ? { identities } : {}),
      ...(dbSchema != null ? { dbSchema } : {}),
      ...(artifacts != null ? { artifacts } : {}),
      chromiumArgs: args(value(TestEnv.ChromiumArgs, source)),
      missing,
    }
  }

  return { read, value, apps, app, args }
}

export const testEnvHelper = createTestEnvHelper()
