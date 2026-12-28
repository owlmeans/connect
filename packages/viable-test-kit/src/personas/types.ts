import type { AppMap, AreaKey, ProjectArea, ProjectTenancy, StructureRef } from '@owlmeans/viable-common'
import type { TestEnvSource } from '../env/types.js'

/**
 * What personas are derived from — the project's own records, as a test author or the platform
 * hands them over (JSON-safe). The app map wins over the structure; neither gives the legacy map.
 */
export interface PersonaSource {
  /** The app map (`fields.apps`). */
  apps?: AppMap | null
  /** The project structure — its pairs give the app map; the static site part gets no persona. */
  structure?: StructureRef | null
  /** Which audiences act inside a tenant organization. None when absent. */
  tenancy?: ProjectTenancy | null
  /** The audiences of an area, by area key — one persona per audience instead of one per area. */
  audiences?: { [area: string]: readonly string[] }
  /**
   * Extra permission names, by area key (every persona of the area) or `<area key>/<audience>`
   * (that audience's persona alone) — the project's registered permissions a persona should hold.
   */
  permissions?: { [scope: string]: readonly string[] }
}

/** One person a test acts as. */
export interface TestPersona {
  /** Unique, `PERSONA_KEY_PATTERN` — the probe profile is `email-otp:probe-<key>`. */
  key: string
  /** A person-readable name — what an IAM picker's button reads. */
  label: string
  /** The app whose area it lands in. */
  app: string
  /** The area it lands in. */
  area: AreaKey
  /** That area's kind. */
  kind: ProjectArea
  /** The audience of the area it stands for, as given. */
  audience?: string
  /**
   * Set on the SECOND person of an area of ordinary people alone: the key of the first one. The same area, app,
   * permissions and organization, another identity — whom a rule between two ordinary people is checked with.
   */
  peerOf?: string
  /** The probe organization it acts in (`probe`, or `probe-other` for the other organization's member). */
  organization: string
  /**
   * That organization's KEY, as the test api derives it (`probeHelper.organizationKeyOf`) — the value of the
   * organization column of the rows this persona writes. Always set on a derived persona.
   */
  organizationKey?: string
  /** Whether its area acts inside a tenant organization. */
  tenanted: boolean
  /** The permission names it holds — the area's marker plus the extras given. */
  permissions: string[]
  /** False for the guest alone. */
  signedIn: boolean
  /** The area's path in its app (`appMapHelper.areaUrlOf`). */
  path: string
}

/** Derives a project's personas and finds one by key. */
export interface PersonaHelper {
  /**
   * The personas of a project, in this order: the owner; one per area that needs a sign-in, served by
   * its home app (one per audience where the area has audiences); `other-org-member` when an area is
   * tenanted; the second person of each persona of an area of kind `user` (`<key>-2`, `peerOf`); the guest.
   * Guest areas and the static site part get none of their own.
   */
  derive: (source?: PersonaSource | null) => TestPersona[]
  /** A persona source read from JSON text. Throws `TestKitMisconfigured` for text that is not one. */
  parse: (raw: string) => PersonaSource
  /**
   * The tree's persona source: `<dir>/personas.json` (`dir` resolved against the cwd — the tree's root in a test run —
   * `tests/kit` when absent) parsed as `parse` reads it, every `viable--*` permission name dropped (the platform's own:
   * no persona holds one), and — when the file names no tenancy — the tenancy of `env`'s `IAM_TENANCY` (`users`,
   * `operators`; `process.env` when absent). No file reads as `{}` plus that tenancy. Throws `TestKitMisconfigured` for
   * a file it cannot read or parse. What `derive` takes: `personaHelper.derive(personaHelper.read())`.
   */
  read: (dir?: string, env?: TestEnvSource) => PersonaSource
  /** The persona with `key`. Throws `TestKitMisconfigured` naming the keys there are. */
  find: (personas: readonly TestPersona[], key: string) => TestPersona
  /** A persona given as itself or by key; null for a key none has. */
  lookup: (personas: readonly TestPersona[], persona: string | TestPersona) => TestPersona | null
}
