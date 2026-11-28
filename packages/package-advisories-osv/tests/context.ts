import { makeGates } from '@owlmeans/test'
import type { OsvAdvisoriesOptions } from '../src/index.js'
import { PAGES, QUERIES, VULNS } from './fixtures.js'

export const gates = makeGates({ live: ['PACKAGE_ADVISORIES_OSV_LIVE'] })

export interface StandIn {
  options: OsvAdvisoriesOptions
  /** Every request served: `POST <path> <query count>` or `GET <path>`. */
  calls: string[]
  stop: () => void
}

interface Query { package: { name: string, ecosystem: string }, version?: string, page_token?: string }

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/**
 * A real local HTTP server answering like OSV.dev from the fixtures: `querybatch` with OSV's shapes
 * (an empty object for no advisories, `next_page_token` for a paged query), `vulns/<id>` and 404s.
 * `flaky` answers 503, `acme-endless` pages forever, a wrong ecosystem knows nothing.
 */
export const startStandIn = (): StandIn => {
  const calls: string[] = []

  const answer = (query: Query): Record<string, unknown> => {
    if (query.package.ecosystem !== 'npm') return {}
    const key = `${query.package.name}@${query.version ?? '*'}`
    if (query.package.name === 'acme-endless') return { vulns: [{ id: 'GHSA-eeee-0000-0001' }], next_page_token: 'more' }
    const pages = PAGES[key]
    if (pages != null) {
      const page = query.page_token != null ? Number(query.page_token) : 0
      return { vulns: pages[page].map(id => ({ id, modified: '2026-01-01T00:00:00Z' })), ...(page + 1 < pages.length ? { next_page_token: String(page + 1) } : {}) }
    }
    const ids = QUERIES[key] ?? []
    return ids.length > 0 ? { vulns: ids.map(id => ({ id, modified: '2026-01-01T00:00:00Z' })) } : {}
  }

  const server = Bun.serve({
    port: 0,
    fetch: async request => {
      const path = decodeURIComponent(new URL(request.url).pathname)
      if (request.method === 'POST' && path === '/v1/querybatch') {
        const body = await request.json() as { queries: Query[] }
        calls.push(`POST ${path} ${body.queries.length}`)
        if (body.queries.some(query => query.package.name === 'flaky')) return json({ error: 'unavailable' }, 503)
        return json({ results: body.queries.map(answer) })
      }
      calls.push(`GET ${path}`)
      const id = path.replace(/^\/v1\/vulns\//, '')
      return VULNS[id] != null ? json(VULNS[id]) : json({ code: 5, message: 'Bug not found.' }, 404)
    },
  })

  return {
    options: { apiUrl: `http://127.0.0.1:${server.port}`, timeoutMs: 2_000, retries: 0 },
    calls,
    stop: () => { void server.stop(true) },
  }
}
