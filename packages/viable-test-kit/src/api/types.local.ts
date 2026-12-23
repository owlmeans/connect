import type { GuardService } from '@owlmeans/entrypoint'

/** How a signed-in client authenticates: its guard under each alias, the organization it acts in, that one's key. */
export interface TestApiClientIdentity {
  guard: (alias: string) => GuardService
  organization: string | null
  organizationKey: string | null
}
