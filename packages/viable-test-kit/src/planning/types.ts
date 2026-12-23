import type { PlanningProtocols, PlanningReply, StatusFlowSchema, Workcard } from '@owlmeans/planning'
import type { TestApiClient } from '../api/types.js'

/** A card as the planning api answers it — the record without its organization metadata. */
// A mapped type (`PlanningReply`): an interface cannot name it.
export type TestPlanningCard = PlanningReply<Workcard>

/**
 * The stock planning tree a project mounts (`appProtocols.api.planning`, `makePlanningProtocols({ definitions: true })`
 * of `@owlmeans/planning`) — the members the kit calls.
 */
export interface TestPlanningProtocols {
  schema: Pick<PlanningProtocols['schema'], 'list' | 'define'>
  card: Pick<PlanningProtocols['card'], 'list' | 'get'>
  execute: PlanningProtocols['execute']
}

export interface TestPlanningContainerOptions {
  /** The container's (project) type; the one project type the planning schemas declare when absent. */
  type?: string
  /** Its type's own fields. */
  fields?: Record<string, unknown>
}

export interface TestPlanningStagesOptions {
  /** The card type that runs the stages in this container (its primary flow there). */
  type: string
}

export interface TestPlanningCardInput {
  /** The card type. */
  type: string
  title: string
  /** The stage (status) it starts in — a status key, or its label; the flow's initial status when absent. */
  status?: string
  /** Its type's own fields. */
  fields?: Record<string, unknown>
}

/** One api client's calls of the stock planning tree — every write with `wait: true`, so it answers the committed card. */
export interface TestPlanningSurface {
  /** A new container: a project-kind card with no parent. */
  container: (title: string, opts?: TestPlanningContainerOptions) => Promise<TestPlanningCard>
  /**
   * The container's own stages for a card type: a status flow `<type>-stages` defined at the container's layer
   * (`schema.define` `{ project, flows, types }`) — one status per label in order (kebab-case keys of the labels; the
   * first `initial`, intrinsically planned; the last `terminal`, closed; the ones between in progress), one explicit
   * move `to-<key>` into each status from every other — and the type declared again there with that flow as its only
   * one. At least two labels. Answers the flow. The caller must be one who may define (the owner, staff).
   */
  stages: (container: string | TestPlanningCard, labels: readonly string[], opts: TestPlanningStagesOptions) => Promise<StatusFlowSchema>
  /**
   * A new card under the container; `status` puts it straight into that stage (a key, or a label of the type's flow at
   * the container's layer). Throws `TestKitMisconfigured` naming the statuses for one the flow lacks.
   */
  card: (container: string | TestPlanningCard, input: TestPlanningCardInput) => Promise<TestPlanningCard>
  /**
   * Move a card to a status (a key, or its label) by the transition of its primary flow (at its container's layer) that
   * leads there from where the card is now — an explicit one first. Throws `TestKitMisconfigured` naming the statuses it
   * can move to, and every status of the flow, when none leads there.
   */
  move: (card: string | TestPlanningCard, status: string) => Promise<TestPlanningCard>
  /** The cards directly under the container (kind card), every page. */
  cards: (container: string | TestPlanningCard) => Promise<TestPlanningCard[]>
}

/** Planning records under test, through the project's stock planning mount. */
export interface TestPlanningKit {
  /** The planning surface of `tree` (`appProtocols.api.planning`), called through an api client (`kit.api.as`, `signedIn`). */
  through: (client: TestApiClient, tree: TestPlanningProtocols) => TestPlanningSurface
}
