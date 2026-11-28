import { afterAll, describe, expect, test } from 'bun:test'
import { ensurePackageInspectorService, PackagePolicy, PackageReason, PackageVerdictKind } from '@owlmeans/package-inspector'
import { appendNpmRegistry, NPM_REGISTRY } from '../src/index.js'
import { makeTestCtx, startStandIn } from './context.js'

const standIn = startStandIn()
afterAll(() => standIn.stop())

describe('@owlmeans/package-registry-npm — appendNpmRegistry', () => {
  test('registers an npm inspector in the context\'s host; its verdicts come from the registry', async () => {
    const context = appendNpmRegistry(makeTestCtx(), { ...standIn.options, concurrency: 2, now: () => Date.parse('2026-11-12T12:00:00Z') })
    const inspector = ensurePackageInspectorService(context).get(NPM_REGISTRY)
    expect(inspector?.registry).toBe(NPM_REGISTRY)

    const [dayjs, loadsh, momnet, scripts, missing] = await inspector!.inspectAll(['dayjs', 'loadsh', 'momnet', 'acme-scripts', 'lodsah'])
    expect([dayjs.verdict, dayjs.reasons]).toEqual([PackageVerdictKind.Genuine, [PackageReason.Provenance, PackageReason.Popular]])
    expect(dayjs.docs).toEqual({ homepage: 'https://day.js.org', repository: 'https://github.com/iamkun/dayjs', page: 'https://www.npmjs.com/package/dayjs', readme: true })
    expect([loadsh.verdict, loadsh.lookalikeOf]).toEqual([PackageVerdictKind.Suspicious, 'lodash'])
    expect(loadsh.reasons.slice(0, 3)).toEqual([PackageReason.Lookalike, PackageReason.CopiedDescription, PackageReason.RepositoryMismatch])
    expect([momnet.verdict, momnet.reasons[0]]).toEqual([PackageVerdictKind.Suspicious, PackageReason.Holding])
    expect([scripts.verdict, scripts.reasons]).toEqual([
      PackageVerdictKind.Suspicious, [PackageReason.Young, PackageReason.LowDownloads, PackageReason.InstallScripts, PackageReason.NoRepository],
    ])
    expect([missing.verdict, missing.reasons, missing.lookalikeOf]).toEqual([PackageVerdictKind.Unknown, [PackageReason.NotFound], 'lodash'])
  })

  test('the install policy passes through: the registry\'s own advisories and version list feed it', async () => {
    const context = appendNpmRegistry(makeTestCtx(), {
      ...standIn.options, policy: 'install', minReleaseAgeDays: 7, now: () => Date.parse('2026-11-27T12:00:00Z'),
    })
    const inspector = ensurePackageInspectorService(context).get(NPM_REGISTRY)
    expect(inspector?.policy).toBe(PackagePolicy.Install)

    const verdict = await inspector!.inspect('acme-releases')
    // 1.1.0 carries a moderate advisory, 1.0.1 is deprecated, 1.0.0 a malware advisory; the undated
    // 1.2.0–1.4.0 are above the latest and never considered.
    expect(verdict.verdict).toBe(PackageVerdictKind.Suspicious)
    expect(verdict.reasons.slice(0, 2)).toEqual([PackageReason.Malicious, PackageReason.Vulnerable])
    expect(verdict.install?.considered).toEqual([
      { version: '1.1.0', published: '2026-11-20T00:00:00.000Z', advisories: ['npm:43'] },
      { version: '1.0.0', published: '2024-01-01T00:00:00.000Z', advisories: ['GHSA-mmmm-2222-3333'] },
    ])
  })
})
