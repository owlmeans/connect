import type {
  AnyTypeSchema, PlanningReply, ScopedSchemaBundle, StatusFlowSchema, StatusTransitionRule, TransitionExecution,
} from '@owlmeans/planning'
import { TestKitMisconfigured } from './errors.js'
import {
  TEST_PLANNING_MOVE_PREFIX, TEST_PLANNING_PAGE_SIZE, TEST_PLANNING_PARENT_DEPTH, TEST_PLANNING_STAGES_SUFFIX,
} from './planning/consts.js'
import type { TestPlanningCard, TestPlanningKit, TestPlanningSurface } from './planning/types.js'

/**
 * The planning part: thin calls of the project's stock planning tree through one api client — no client-planning
 * store or feed in a test process. `@owlmeans/planning` loads on the first call only.
 */
export const createTestPlanningKit = (): TestPlanningKit => {
  const through: TestPlanningKit['through'] = (client, tree): TestPlanningSurface => {
    let loaded: Promise<typeof import('@owlmeans/planning')> | null = null
    const planning = async (): Promise<typeof import('@owlmeans/planning')> => await (loaded ??= import('@owlmeans/planning'))

    const idOf = (card: string | TestPlanningCard): string => {
      const id = typeof card === 'string' ? card : card.id
      if (id == null || id === '') throw new TestKitMisconfigured('a planning card with no id — pass the card the kit answered, or its id')

      return id
    }

    /** One write, held until its commit lands: the committed card. */
    const execute = async (execution: TransitionExecution): Promise<TestPlanningCard> => {
      const receipt = await client.call(tree.execute, { body: { ...execution, wait: true } })
      if (receipt.card == null) throw new Error(`planning ${execution.action} answered no card`)

      return receipt.card
    }

    const get = async (id: string): Promise<TestPlanningCard> => await client.call(tree.card.get, { params: { id } })

    /** The schemas of a container's layer — the organization's when no container is named. */
    const bundleOf = async (project?: string): Promise<PlanningReply<ScopedSchemaBundle>> =>
      await client.call(tree.schema.list, { query: project != null ? { project } : {} })

    /** The container (project) whose layer a card's types and flows resolve in: the card itself, or its nearest project parent. */
    const projectOf = async (card: TestPlanningCard): Promise<string> => {
      const { WorkcardKind } = await planning()
      let current = card
      for (let depth = 0; depth < TEST_PLANNING_PARENT_DEPTH; depth++) {
        if (current.kind === WorkcardKind.Project) return idOf(current)
        if (current.parent == null || current.parent === '') break
        current = await get(current.parent)
      }
      throw new TestKitMisconfigured(`card ${card.code ?? card.id} ("${card.title}") lies under no container (project) card`)
    }

    const typeOf = (bundle: PlanningReply<ScopedSchemaBundle>, type: string): AnyTypeSchema => {
      const found = bundle.types.find(entry => entry.type === type)
      if (found == null) {
        throw new TestKitMisconfigured(`no planning type "${type}" in this layer (${bundle.types.map(entry => entry.type).join(', ') || 'none'})`)
      }

      return found
    }

    const primaryFlowOf = async (bundle: PlanningReply<ScopedSchemaBundle>, type: string): Promise<StatusFlowSchema> => {
      const { statusHelper } = await planning()
      const id = statusHelper.primaryFlowOf(typeOf(bundle, type))
      const flow = bundle.flows.find(entry => entry.id === id)
      if (flow == null) throw new TestKitMisconfigured(`planning type "${type}" runs flow "${id}", which this layer does not resolve`)

      return flow
    }

    /** A status of a flow by its key, else by its label (any case); null when the flow has neither. */
    const statusIn = (flow: StatusFlowSchema, status: string): string | null =>
      flow.statuses.find(entry => entry.key === status)?.key
      ?? flow.statuses.find(entry => entry.label != null && entry.label.toLowerCase() === status.toLowerCase())?.key
      ?? null

    const statusesOf = (flow: StatusFlowSchema): string => flow.statuses.map(entry => entry.key).join(', ')

    const container: TestPlanningSurface['container'] = async (title, opts = {}) => {
      const { TransitionAction, WorkcardKind } = await planning()
      let type = opts.type
      if (type == null) {
        const projects = (await bundleOf()).types.filter(entry => entry.kind === WorkcardKind.Project).map(entry => entry.type)
        if (projects.length !== 1) {
          throw new TestKitMisconfigured(projects.length === 0
            ? 'the planning schemas declare no container (project) type'
            : `name the container's type ({ type }): the planning schemas declare ${projects.join(', ')}`)
        }
        type = projects[0]!
      }

      return await execute({
        action: TransitionAction.Create,
        card: { kind: WorkcardKind.Project, type, title, ...(opts.fields != null ? { fields: opts.fields } : {}) },
      })
    }

    const stages: TestPlanningSurface['stages'] = async (target, labels, opts) => {
      const { IntrinsicStatus, WorkcardKind } = await planning()
      if (labels.length < 2) {
        throw new TestKitMisconfigured('stages need at least two labels — the first is where a card starts, the last where it ends')
      }
      const define = tree.schema.define
      if (define == null) {
        throw new TestKitMisconfigured('the planning tree declares no schema.define — mount it with makePlanningProtocols({ definitions: true })')
      }
      const project = idOf(target)
      const declared = typeOf(await bundleOf(project), opts.type)
      if (declared.kind !== WorkcardKind.Card) throw new TestKitMisconfigured(`planning type "${opts.type}" is not a card type`)

      const taken = new Set<string>()
      const keys = labels.map((label, index) => {
        const base = label.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || `stage-${index + 1}`
        let key = base
        for (let n = 2; taken.has(key); n++) key = `${base}-${n}`
        taken.add(key)

        return key
      })
      const last = labels.length - 1
      const flow: StatusFlowSchema = {
        id: `${opts.type}-${TEST_PLANNING_STAGES_SUFFIX}`,
        version: 1,
        statuses: labels.map((label, index) => ({
          key: keys[index]!,
          label,
          intrinsic: index === 0 ? IntrinsicStatus.Planned : index === last ? IntrinsicStatus.Closed : IntrinsicStatus.InProgress,
          ...(index === 0 ? { initial: true } : {}),
          ...(index === last ? { terminal: true } : {}),
        })),
        transitions: keys.map((key, index) => ({
          name: `${TEST_PLANNING_MOVE_PREFIX}${key}`, from: keys.filter(other => other !== key), to: key, label: labels[index]!, explicit: true,
        })),
      }
      await client.call(define, { body: { project, flows: [flow], types: [{ ...declared, flows: [flow.id] }] } })

      return flow
    }

    const card: TestPlanningSurface['card'] = async (target, input) => {
      const { TransitionAction, WorkcardKind } = await planning()
      const parent = idOf(target)
      let status: string | undefined
      if (input.status != null) {
        const flow = await primaryFlowOf(await bundleOf(await projectOf(typeof target === 'string' ? await get(parent) : target)), input.type)
        status = statusIn(flow, input.status) ?? undefined
        if (status == null) {
          throw new TestKitMisconfigured(`planning type "${input.type}" has no status "${input.status}" on flow ${flow.id} (${statusesOf(flow)})`)
        }
      }

      return await execute({
        action: TransitionAction.Create,
        card: {
          kind: WorkcardKind.Card, type: input.type, parent, title: input.title,
          ...(input.fields != null ? { fields: input.fields } : {}),
          ...(status != null ? { status } : {}),
        },
      })
    }

    const move: TestPlanningSurface['move'] = async (target, status) => {
      const { TransitionAction, statusHelper } = await planning()
      // Read again: where the card stands now decides the move, never a copy the test kept.
      const record = await get(idOf(target))
      const flow = await primaryFlowOf(await bundleOf(await projectOf(record)), record.type)
      const rules: StatusTransitionRule[] = statusHelper.transitionsFrom(flow, record.status)
      const to = statusIn(flow, status)
      const leading = rules.filter(rule => rule.to === to)
      const rule = leading.find(each => each.explicit === true) ?? leading[0]
      if (to == null || rule == null) {
        const reachable = [...new Set(rules.map(each => each.to))]
        throw new TestKitMisconfigured(`card ${record.code ?? record.id} ("${record.title}") cannot move from "${record.status}" to "${status}"`
          + ` on flow ${flow.id}: from here it moves to ${reachable.join(', ') || 'nothing'} (statuses: ${statusesOf(flow)})`)
      }

      return await execute({ action: TransitionAction.Transit, card: idOf(record), transition: rule.name })
    }

    const cards: TestPlanningSurface['cards'] = async target => {
      const { WorkcardKind, wireHelper } = await planning()
      const parent = idOf(target)
      const found: TestPlanningCard[] = []
      for (let page = 0; ; page++) {
        const list = await client.call(tree.card.list, {
          query: wireHelper.encodeWorkcardQuery({ parent, kind: WorkcardKind.Card, page, size: TEST_PLANNING_PAGE_SIZE }),
        })
        found.push(...list.items)
        if (list.items.length < TEST_PLANNING_PAGE_SIZE || found.length >= list.total) return found
      }
    }

    return { container, stages, card, move, cards }
  }

  return { through }
}

export const testPlanningKit = createTestPlanningKit()
