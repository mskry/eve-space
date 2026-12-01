import { intelligenceQuery, intelligenceQueryFilters } from './intelligence-query.js'
import { summarizeMarketWidgetBook } from './widget-representation.js'
import type { MarketWidgetRankingReads } from './intelligence-read-persistence.js'
import type {
  MarketWidgetMaterializationReads,
  MarketWidgetMaterializationWrites,
} from './widget-materialization-persistence.js'

type Persistence = MarketWidgetMaterializationReads &
  MarketWidgetMaterializationWrites &
  MarketWidgetRankingReads
interface MaterializationContext {
  readonly profileId: string
  readonly expectedRevision: number
  readonly signal: AbortSignal
  readonly assertCurrent: () => Promise<boolean>
  readonly capabilities: { readonly persistence: Persistence }
}
type Work = NonNullable<Awaited<ReturnType<Persistence['beginMarketWidgetMaterialization']>>>
type Result = Parameters<Persistence['completeMarketWidgetMaterialization']>[0]

const rankResult = async (context: MaterializationContext, work: Work) => {
  if (work.definition?.kind !== 'ranked-report' || !work.generation) return null
  const {
    availableColumns: _available,
    defaultColumns: _defaults,
    ...parameters
  } = work.definition.parameters
  const query = intelligenceQuery({
    ...parameters,
    profileId: work.definition.profileId,
    typeIds: parameters.typeIds.map(String),
    groupIds: parameters.groupIds.map(String),
    generationId: work.generation.generationId,
  })
  context.signal.throwIfAborted()
  const page = await context.capabilities.persistence.readMarketWidgetRankingPage({
    ...intelligenceQueryFilters(query),
    profileId: context.profileId,
    generationId: work.generation.generationId,
    first: query.first,
    lastKey: null,
    lastTypeId: null,
  })
  if (!page) return null
  return {
    generation: work.generation,
    total: page.total,
    omittedNullSortCount: page.omittedNullSortCount,
    rows: page.rows.slice(0, query.first).map(({ row }) => row),
  }
}

const configuredResult = async (
  context: MaterializationContext,
  work: Work,
  attemptId: string,
): Promise<Result | null> => {
  const identity = {
    profileId: context.profileId,
    profileRevision: context.expectedRevision,
    attemptId,
    workId: work.workId,
  }
  if (work.kind === 'ranked-report') {
    const result = await rankResult(context, work)
    return result ? { ...identity, kind: 'ranked-report', result } : null
  }
  const input = await context.capabilities.persistence.readMarketWidgetBookInput({
    workId: work.workId,
  })
  return input
    ? { ...identity, kind: 'book-summary', summary: summarizeMarketWidgetBook(input) }
    : null
}

export const materializeMarketWidget = async (context: MaterializationContext) => {
  context.signal.throwIfAborted()
  if (!(await context.assertCurrent())) return 'obsolete' as const
  const attemptId = crypto.randomUUID()
  const work = await context.capabilities.persistence.beginMarketWidgetMaterialization({
    profileId: context.profileId,
    profileRevision: context.expectedRevision,
    attemptId,
  })
  if (!work) return 'obsolete' as const
  try {
    const result = await configuredResult(context, work, attemptId)
    context.signal.throwIfAborted()
    if (!result || !(await context.assertCurrent())) return 'obsolete' as const
    const persisted =
      await context.capabilities.persistence.completeMarketWidgetMaterialization(result)
    return persisted.outcome === 'completed' ? ('completed' as const) : ('obsolete' as const)
  } catch (error) {
    context.signal.throwIfAborted()
    if (!(await context.assertCurrent())) return 'obsolete' as const
    await context.capabilities.persistence.failMarketWidgetMaterialization({
      workId: work.workId,
      attemptId,
      failureClass:
        error instanceof TypeError || error instanceof RangeError
          ? 'mapping-failed'
          : 'persistence-failed',
    })
    return 'completed' as const
  }
}
