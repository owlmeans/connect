import { makeGates } from '@owlmeans/test'
import type { DepsDevInsightsOptions } from '../src/index.js'
import { PROJECTS, VERSIONS } from './fixtures.js'

export const gates = makeGates({ live: ['PACKAGE_INSIGHTS_DEPSDEV_LIVE'] })

export interface StandIn {
  options: DepsDevInsightsOptions
  /** Every request served, as its raw (still encoded) path. */
  calls: string[]
  stop: () => void
}

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/**
 * A real local HTTP server answering like deps.dev v3 from the fixtures — names, versions and ids
 * must arrive encoded as ONE path segment each, as deps.dev requires. `flaky` answers 503.
 */
export const startStandIn = (): StandIn => {
  const calls: string[] = []
  const server = Bun.serve({
    port: 0,
    fetch: request => {
      const raw = new URL(request.url).pathname
      calls.push(raw)
      const version = /^\/v3\/systems\/([^/]+)\/packages\/([^/]+)\/versions\/([^/]+)$/.exec(raw)
      if (version != null) {
        const [system, name, wanted] = version.slice(1).map(decodeURIComponent)
        if (name === 'flaky') return json({ error: 'unavailable' }, 503)
        const body = VERSIONS[`${system}/${name}@${wanted}`]
        return body != null ? json(body) : json({ code: 5, message: 'version not found' }, 404)
      }
      const project = /^\/v3\/projects\/([^/]+)$/.exec(raw)
      if (project != null) {
        const body = PROJECTS[decodeURIComponent(project[1])]
        return body != null ? json(body) : json({ code: 5, message: 'project not found' }, 404)
      }
      return json({ code: 12, message: 'unknown path' }, 404)
    },
  })

  return {
    options: { apiUrl: `http://127.0.0.1:${server.port}`, timeoutMs: 2_000, retries: 0 },
    calls,
    stop: () => { void server.stop(true) },
  }
}
