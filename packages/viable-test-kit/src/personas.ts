import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  ADMIN_PERMISSION, AREA_DEFAULT_LABELS, appMapHelper, NO_TENANCY, OPERATOR_PERMISSION, ProjectArea,
  projectStructureHelper, tenancyHelper,
} from '@owlmeans/viable-common'
import type { AppDescriptor, AppMap, AreaDescriptor, ProjectTenancy } from '@owlmeans/viable-common'
import { TestKitMisconfigured } from './errors.js'
import { probeHelper } from './probe.js'
import { PROBE_ENTITY_PREFIX, PROBE_OTHER_ENTITY } from './probe/consts.js'
import {
  GUEST_PERSONA, OTHER_ORG_PERSONA, OWNER_PERSONA, PERSONA_AUDIENCE_MAX, PERSONA_KEY_PATTERN, PERSONA_PEER_KINDS,
  PERSONA_PEER_LABEL, PERSONA_PEER_SUFFIX, PERSONA_SOURCE_DIR, PERSONA_SOURCE_FILE, PERSONA_TENANCY_ENV, PLATFORM_PERMISSION_PREFIX,
} from './personas/consts.js'
import type { PersonaHelper, PersonaSource, TestPersona } from './personas/types.js'

export const createPersonaHelper = (): PersonaHelper => {
  const mapOf = (source?: PersonaSource | null): AppMap => {
    if (source?.apps != null) return appMapHelper.of({ apps: source.apps })
    if (source?.structure != null) return projectStructureHelper.appMapOf(source.structure)

    return appMapHelper.legacy()
  }

  const slug = (text: string): string => text.toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, PERSONA_AUDIENCE_MAX).replace(/-+$/, '')

  const homeOf = (map: AppMap, area: AreaDescriptor): AppDescriptor | null => {
    try {
      return appMapHelper.homeAppOf(map, area.key)
    } catch {
      return null
    }
  }

  const markerOf = (area: AreaDescriptor): string[] => {
    if (area.marker != null && area.marker !== '') return [area.marker]
    if (area.kind === ProjectArea.Admin) return [ADMIN_PERMISSION]
    if (area.kind === ProjectArea.Operator) return [OPERATOR_PERMISSION]

    return []
  }

  const labelOf = (map: AppMap, area: AreaDescriptor, app: AppDescriptor, audience?: string): string => {
    const base = area.label ?? AREA_DEFAULT_LABELS[area.kind] ?? area.key
    const who = audience != null ? `${base} — ${audience}` : base

    return appMapHelper.isMain(app) || map.apps.length < 2 ? who : `${who} (${app.name})`
  }

  const derive: PersonaHelper['derive'] = source => {
    const map = mapOf(source)
    const tenancy: ProjectTenancy = source?.tenancy ?? NO_TENANCY
    const taken = new Set<string>()
    const claim = (base: string): string => {
      let key = base
      for (let n = 2; taken.has(key); n++) key = `${base}-${n}`
      taken.add(key)

      return key
    }
    const extras = (scope: string): string[] => [...(source?.permissions?.[scope] ?? [])]
    const located = map.areas
      .map(area => ({ area, app: homeOf(map, area) }))
      .filter((entry): entry is { area: AreaDescriptor, app: AppDescriptor } => entry.app != null)
    const persona = (
      key: string, label: string, area: AreaDescriptor, app: AppDescriptor, rest: Partial<TestPersona>,
    ): TestPersona => ({
      key: rest.key ?? claim(key),
      label,
      app: app.name,
      area: area.key,
      kind: area.kind,
      organization: PROBE_ENTITY_PREFIX,
      organizationKey: probeHelper.organizationKeyOf(PROBE_ENTITY_PREFIX),
      tenanted: false,
      permissions: [],
      signedIn: true,
      path: appMapHelper.areaUrlOf(map, area.key),
      ...rest,
    })

    taken.add(OWNER_PERSONA)
    taken.add(GUEST_PERSONA)
    taken.add(OTHER_ORG_PERSONA)

    const signedIn = located.filter(entry => entry.area.kind !== ProjectArea.Guest)
    const areaPersonas = signedIn.flatMap(({ area, app }) => {
      const tenanted = tenancyHelper.tenantedAreaOf(area, tenancy)
      const audiences = (source?.audiences?.[area.key] ?? []).filter(audience => slug(audience) !== '')
      const base = slug(area.key) !== '' ? slug(area.key) : 'area'
      if (audiences.length === 0) {
        return [persona(base, labelOf(map, area, app), area, app, {
          tenanted, permissions: [...new Set([...markerOf(area), ...extras(area.key)])],
        })]
      }

      return audiences.map(audience => persona(`${base}-${slug(audience)}`, labelOf(map, area, app, audience), area, app, {
        audience,
        tenanted,
        permissions: [...new Set([...markerOf(area), ...extras(area.key), ...extras(`${area.key}/${audience}`)])],
      }))
    })

    // Claimed after every area's own person: a second one never takes the key an area of the project has by itself.
    const peers = areaPersonas.filter(first => PERSONA_PEER_KINDS.includes(first.kind)).map((first): TestPersona => ({
      ...first,
      key: claim(`${first.key}${PERSONA_PEER_SUFFIX}`),
      label: `${first.label}${PERSONA_PEER_LABEL}`,
      peerOf: first.key,
    }))

    const fallback = located[0]
    if (fallback == null) return []
    const ownerHome = located.find(entry => entry.area.kind === ProjectArea.Admin) ?? signedIn[0] ?? fallback
    const owner = persona(OWNER_PERSONA, 'Owner', ownerHome.area, ownerHome.app, {
      key: OWNER_PERSONA, permissions: [ADMIN_PERMISSION],
    })
    const member = areaPersonas.find(entry => entry.tenanted)
    const other: TestPersona[] = member == null ? [] : [{
      ...member,
      key: OTHER_ORG_PERSONA,
      label: 'Member of another organization',
      organization: PROBE_OTHER_ENTITY,
      organizationKey: probeHelper.organizationKeyOf(PROBE_OTHER_ENTITY),
    }]
    const guestHome = located.find(entry => entry.area.kind === ProjectArea.Guest) ?? fallback
    const guest = persona(GUEST_PERSONA, 'Guest', guestHome.area, guestHome.app, {
      key: GUEST_PERSONA, signedIn: false,
    })
    // The second people follow everybody who was there before them: the sign-in service names its people in this order,
    // so the name a test already knows a person by stays that person's.
    const all = [owner, ...areaPersonas, ...other, ...peers, guest]
    const malformed = all.find(entry => !PERSONA_KEY_PATTERN.test(entry.key))
    if (malformed != null) {
      throw new TestKitMisconfigured(`persona key "${malformed.key}" is not ${PERSONA_KEY_PATTERN.source}`)
    }

    return all
  }

  const stringLists = (value: unknown, what: string): { [key: string]: string[] } | undefined => {
    if (value == null) return undefined
    if (typeof value !== 'object' || Array.isArray(value)) {
      throw new TestKitMisconfigured(`persona source: ${what} must be an object of string lists`)
    }
    const out: { [key: string]: string[] } = {}
    for (const [key, list] of Object.entries(value as Record<string, unknown>)) {
      if (!Array.isArray(list) || !list.every(item => typeof item === 'string')) {
        throw new TestKitMisconfigured(`persona source: ${what}.${key} must be a list of strings`)
      }
      out[key] = list
    }

    return out
  }

  const parse: PersonaHelper['parse'] = raw => {
    let data: unknown
    try {
      data = JSON.parse(raw)
    } catch {
      throw new TestKitMisconfigured('persona source is not JSON')
    }
    if (data == null || typeof data !== 'object' || Array.isArray(data)) {
      throw new TestKitMisconfigured('persona source must be a JSON object')
    }
    const record = data as Record<string, unknown>
    const apps = record.apps == null ? null : appMapHelper.narrow(record.apps)
    if (record.apps != null && apps == null) throw new TestKitMisconfigured('persona source: apps is not an app map')
    const structure = record.structure == null ? null : projectStructureHelper.narrow(record.structure)
    if (record.structure != null && structure == null) {
      throw new TestKitMisconfigured('persona source: structure is not a project structure')
    }
    const tenancy = record.tenancy as Partial<ProjectTenancy> | undefined
    const audiences = stringLists(record.audiences, 'audiences')
    const permissions = stringLists(record.permissions, 'permissions')

    return {
      ...(apps != null ? { apps } : {}),
      ...(structure != null ? { structure } : {}),
      ...(tenancy != null ? { tenancy: { operators: tenancy.operators === true, users: tenancy.users === true } } : {}),
      ...(audiences != null ? { audiences } : {}),
      ...(permissions != null ? { permissions } : {}),
    }
  }

  /** The source without the platform's own permission names — no persona holds one. */
  const withoutPlatform = (source: PersonaSource): PersonaSource => {
    if (source.permissions == null) return source
    const permissions = Object.fromEntries(Object.entries(source.permissions)
      .map(([scope, names]) => [scope, names.filter(name => !name.startsWith(PLATFORM_PERMISSION_PREFIX))]))

    return { ...source, permissions }
  }

  const read: PersonaHelper['read'] = (dir = PERSONA_SOURCE_DIR, env = process.env) => {
    const file = resolve(dir, PERSONA_SOURCE_FILE)
    let raw: string | null = null
    if (existsSync(file)) {
      try {
        raw = readFileSync(file, 'utf8')
      } catch {
        throw new TestKitMisconfigured(`persona source ${file} could not be read`)
      }
    }
    const source = withoutPlatform(raw == null ? {} : parse(raw))
    if (source.tenancy != null) return source
    const flags = (env[PERSONA_TENANCY_ENV] ?? '').split(/[\s,]+/)
    const tenancy = { users: flags.includes('users'), operators: flags.includes('operators') }

    return tenancy.users || tenancy.operators ? { ...source, tenancy } : source
  }

  const find: PersonaHelper['find'] = (personas, key) => {
    const found = personas.find(entry => entry.key === key)
    if (found == null) {
      throw new TestKitMisconfigured(`no persona "${key}" (${personas.map(entry => entry.key).join(', ') || 'none'})`)
    }

    return found
  }

  const lookup: PersonaHelper['lookup'] = (personas, persona) => typeof persona === 'string'
    ? personas.find(entry => entry.key === persona) ?? null
    : persona

  return { derive, parse, read, find, lookup }
}

export const personaHelper = createPersonaHelper()
