import type { EntrypointProtocolDeclaration } from '@owlmeans/entrypoint'
import { TestEnv } from '@owlmeans/viable-common'
import type { TestIdentity } from '@owlmeans/viable-common'
import { testIdentitiesHelper } from './browser/identities.js'
import { testEnvHelper } from './env.js'
import { TestKitMisconfigured, TestKitUnavailable } from './errors.js'
import {
  TEST_IAM_ACCESS_ENV, TEST_IAM_AREA_MARKERS, TEST_IAM_KEEP, TEST_IAM_MARKER_REFUSAL, TEST_IAM_NO_PLAIN_PERSONA, TEST_IAM_OTHER_OWNER,
  TEST_IAM_OWNER_PERSONA, TEST_IAM_SEED_ALIASES,
} from './iam/consts.js'
import type {
  TestIamAccessAnswer, TestIamAccessChange, TestIamGrant, TestIamKit, TestIamKitOptions, TestIamMember, TestIamMemberList, TestIamOrganization,
  TestIamOrganizationList, TestIamProtocols, TestIamSurface,
} from './iam/types.js'
import { OTHER_ORG_PERSONA, PLATFORM_PERMISSION_PREFIX } from './personas/consts.js'
import type { TestPersona } from './personas/types.js'

/**
 * The IAM part: the organization a signed-in owner acts in, changed through the seed's own `api.iam.*` handlers as that
 * owner — the app asks the test stack's sign-in service with the owner's own token, and the service decides. A right of
 * a persona whose area has no organizations is the platform's owner console's to give: the stack's sign-in service is
 * asked for that one itself, on the loopback, and the app has no part in it.
 */
export const createTestIamKit = (opts: TestIamKitOptions): TestIamKit => {
  const through: TestIamKit['through'] = (owner, iam = {}): TestIamSurface => {
    if (typeof (owner as { profileId?: unknown }).profileId !== 'string') {
      throw new TestKitMisconfigured('kit.iam.through needs a person signed in for real — kit.api.signedIn(\'owner\'), never a probe client')
    }

    /** The identities file, or the reason none can be reached here. */
    const identities = (): TestIdentity[] => {
      const path = opts.identities?.() ?? testEnvHelper.value(TestEnv.Identities)
      if (path == null || path === '') {
        throw new TestKitUnavailable(`this run hands out no sign-in identities (${TestEnv.Identities} is not set): no test sign-in`
          + ' service runs beside the app here (a production-mode slot or a local run), so its people cannot be changed')
      }

      return testIdentitiesHelper.read(path)
    }

    const keyOf = (persona: string | TestPersona): string => typeof persona === 'string' ? persona : persona.key

    /** The persona's sign-in e-mail — how the organization's members name it. */
    const emailOf = (persona: string | TestPersona): string => {
      const key = keyOf(persona)
      const identity = identities().find(entry => entry.persona === key)
      if (identity == null) {
        throw new TestKitMisconfigured(`no sign-in identity for persona "${key}" (${TestEnv.Identities}) — only the stack's own personas are reached`)
      }
      if (identity.email == null || identity.email.trim() === '') {
        throw new TestKitMisconfigured(`the sign-in identity of persona "${key}" names no e-mail`)
      }

      return identity.email.trim()
    }

    const protocolOf = (member: keyof TestIamProtocols): EntrypointProtocolDeclaration => {
      const given = iam[member]
      if (given != null) return given
      const alias = TEST_IAM_SEED_ALIASES[member]
      const found = opts.declaration(alias, owner.app)
      if (found == null) {
        throw new TestKitMisconfigured(`entrypoint ${alias} is not in the protocols the kit was given for app ${owner.app}`
          + ' — kit.api.use(appProtocols), or pass the tree: kit.iam.through(owner, appProtocols.api.iam)')
      }

      return found
    }

    const mine = async (): Promise<TestIamOrganizationList> => {
      identities()

      return await owner.call(protocolOf('mine')) as TestIamOrganizationList
    }

    /** The organization the owner acts in: the one its session names, else the one the seed marks acting. */
    const organizationOf = async (): Promise<string> => {
      identities()
      if (owner.organization != null && owner.organization !== '') return owner.organization
      const acting = (await mine()).items.find(item => item.acting)
      if (acting == null) throw new TestKitMisconfigured(`persona "${owner.persona}" acts in no organization of app ${owner.app}`)

      return acting.entitySlug
    }

    const members: TestIamSurface['members'] = async () => {
      const entitySlug = await organizationOf()

      return (await owner.call(protocolOf('members'), { params: { entitySlug } }) as TestIamMemberList).items
    }

    const memberOf: TestIamSurface['memberOf'] = async persona => {
      const email = emailOf(persona).toLowerCase()

      return (await members()).find(member => member.email?.trim().toLowerCase() === email) ?? null
    }

    const required = async (persona: string | TestPersona): Promise<TestIamMember> => {
      const found = await memberOf(persona)
      if (found == null) {
        throw new TestKitMisconfigured(`persona "${keyOf(persona)}" is not a member of the organization persona "${owner.persona}" acts in`
          + ` — add it first: kit.iam.through(owner).add('${keyOf(persona)}')`)
      }

      return found
    }

    /** The project's own signed-in people who hold no marker — the only ones a refusal may send an author to. */
    const plainPeople = (): string => {
      const named = opts.personas()
        .filter(each => each.signedIn && !each.permissions.some(name => TEST_IAM_AREA_MARKERS.includes(name)))
        .map(each => each.key === OTHER_ORG_PERSONA ? `\`${each.key}\` (${TEST_IAM_OTHER_OWNER})` : `\`${each.key}\``)

      return named.length > 0 ? `: ${named.join(', ')}` : `, ${TEST_IAM_NO_PLAIN_PERSONA}`
    }

    const admitted = (permission: string): void => {
      if (permission.startsWith(PLATFORM_PERMISSION_PREFIX)) {
        throw new TestKitMisconfigured(`"${permission}" is the platform's own permission: no test grants or revokes it`)
      }
      if (TEST_IAM_AREA_MARKERS.includes(permission)) throw new TestKitMisconfigured(`"${permission}" ${TEST_IAM_MARKER_REFUSAL}${plainPeople()}`)
    }

    /**
     * A persona whose rights the platform's owner console gives: nobody of the product works in organizations, or the
     * people of its area do not where others do. A source naming no tenancy says nothing about its areas.
     */
    const isConsoleGiven = async (persona: string | TestPersona): Promise<boolean> => {
      if ((await mine()).tenanted !== true) return true
      const personas = opts.personas()
      const known = typeof persona === 'string' ? personas.find(each => each.key === persona) : persona

      return known?.tenanted === false && known.key !== TEST_IAM_OWNER_PERSONA && personas.some(each => each.tenanted)
    }

    /** The change asked of the stack's sign-in service, as the owner console makes it — for the product's owner only. */
    const consoleChange = async (change: Omit<TestIamAccessChange, 'email'>, persona: string | TestPersona): Promise<TestIamAccessAnswer> => {
      const email = emailOf(persona)
      if ((await mine()).items.find(item => item.acting)?.owner !== true) {
        throw new TestKitMisconfigured(`persona "${owner.persona}" does not own the product: only its owner gives and takes rights`
          + ' — kit.iam.through(await kit.api.signedIn(\'owner\'))')
      }
      const url = opts.access?.() ?? process.env[TEST_IAM_ACCESS_ENV]
      if (url == null || url === '') {
        throw new TestKitUnavailable(`the rights of persona "${keyOf(persona)}" are given in the platform's owner console, and this run's`
          + ` sign-in service takes no such change (${TEST_IAM_ACCESS_ENV} is not set)`)
      }
      const answer = await fetch(url, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...change, email } satisfies TestIamAccessChange),
      })
      const said = await answer.json().catch(() => null) as (TestIamAccessAnswer & { error?: string }) | null
      if (!answer.ok || said?.access !== true) {
        throw new TestKitMisconfigured(`the test sign-in service did not ${change.action} "${change.permission}" for persona "${keyOf(persona)}"`
          + ` (HTTP ${answer.status}${said?.error != null ? `: ${said.error}` : ''})`)
      }

      return said
    }

    const changeOf = async (persona: string | TestPersona, permission: string, resources?: readonly string[]) => {
      const member = await required(persona)

      return {
        params: { entitySlug: await organizationOf() },
        body: { profileId: member.profileId, permission, ...(resources != null ? { resources: [...resources] } : {}) },
      }
    }

    const grant: TestIamSurface['grant'] = async (persona, permission, resources) => {
      identities()
      admitted(permission)
      if (await isConsoleGiven(persona)) {
        const { grant: given } = await consoleChange({ action: 'grant', permission, ...(resources != null ? { resources: [...resources] } : {}) }, persona)

        return given!
      }

      return await owner.call(protocolOf('grant'), await changeOf(persona, permission, resources)) as TestIamGrant
    }

    const revoke: TestIamSurface['revoke'] = async (persona, permission, resources) => {
      identities()
      admitted(permission)
      if (await isConsoleGiven(persona)) {
        await consoleChange({ action: 'revoke', permission, ...(resources != null ? { resources: [...resources] } : {}) }, persona)

        return
      }
      await owner.call(protocolOf('revoke'), await changeOf(persona, permission, resources))
    }

    const add: TestIamSurface['add'] = async (persona, addOpts = {}) => {
      const email = emailOf(persona)

      return await owner.call(protocolOf('invite'), {
        params: { entitySlug: await organizationOf() },
        body: { email, ...(addOpts.owner != null ? { owner: addOpts.owner } : {}) },
      }) as TestIamMember
    }

    const organization: TestIamSurface['organization'] = async title => {
      if ((await mine()).tenanted !== true) {
        throw new TestKitUnavailable(`app ${owner.app}'s people do not work inside organizations (api.iam.mine answers tenanted: false),`
          + ' so nobody creates one of their own')
      }

      return await owner.call(protocolOf('create'), { body: { title } }) as TestIamOrganization
    }

    return { members, memberOf, grant, revoke, add, organization }
  }

  const keep: TestIamKit['keep'] = () => { (globalThis as Record<symbol, unknown>)[TEST_IAM_KEEP] = true }

  return { through, keep }
}
