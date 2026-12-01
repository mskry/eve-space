import { useQuery } from '@pinia/colada'
import { computed, onBeforeUnmount, nextTick, ref, shallowReadonly, watch, type Ref } from 'vue'
import {
  MarketWidgetResultDocument,
  MarketWidgetBookDocument,
  MarketWidgetOrdersDocument,
  MarketWidgetItemDocument,
} from './market-graphql'
import { marketField } from './market-graphql-adapters'
import {
  adaptMarketWidgetResult,
  type MarketWidgetPreset,
  type MarketWidgetResult,
} from './market-widget-adapters'
import { marketWidgetQueryOptions } from './market-widget-query-options'
import { reconcileMarketWidgetEntry, type MarketWidgetEntry } from './market-widget-layout'
import { acceptMarketWidgetBookPages } from './market-widget-presentation'

type Execute = ReturnType<typeof usePlatformGraphQL>
const rankedSnapshot = (value: MarketWidgetResult) =>
  JSON.stringify({ ...value, result: { ...value.result, rows: [] } })
const loadRankedMarketWidget = async (
  execute: Execute,
  result: MarketWidgetResult,
  signal: AbortSignal,
) => {
  const ranked = result.result!
  const rows = [...ranked.rows]
  if (rows.length !== Math.min(25, ranked.rowCount))
    throw new Error('Incomplete published widget page')
  const offsets = Array.from(
    { length: Math.ceil(ranked.rowCount / 25) - Number(ranked.rowCount > 0) },
    (_, index) => (index + 1) * 25,
  )
  const pages = await Promise.all(
    offsets.map(async (offset) => {
      const envelope = await execute(
        MarketWidgetResultDocument,
        {
          presetId: result.presetId,
          generationId: result.generation!.generationId,
          offset,
        },
        signal,
      )
      signal.throwIfAborted()
      const page = adaptMarketWidgetResult(
        marketField(
          envelope,
          ['market', 'widgetPresetResult'],
          envelope.data?.market?.widgetPresetResult,
        ),
      )
      if (
        rankedSnapshot(page) !== rankedSnapshot(result) ||
        page.result?.rows.length !== Math.min(25, ranked.rowCount - offset)
      )
        throw new Error('The complete ranked replacement is unavailable')
      return page.result.rows
    }),
  )
  signal.throwIfAborted()
  rows.push(...pages.flat())
  if (new Set(rows.map((row) => row.typeId)).size !== rows.length)
    throw new Error('The ranked replacement contains duplicate rows')
  return { ...result, result: { ...ranked, rows } }
}
const loadMarketWidget = async (execute: Execute, presetId: string, signal: AbortSignal) => {
  const envelope = await execute(
    MarketWidgetResultDocument,
    { presetId, generationId: null },
    signal,
  )
  const result = adaptMarketWidgetResult(
    marketField(
      envelope,
      ['market', 'widgetPresetResult'],
      envelope.data?.market?.widgetPresetResult,
    ),
  )
  signal.throwIfAborted()
  const definition = result.definition
  if (result.status !== 'ready') return { kind: 'unresolved' as const, result }
  if (!definition || (definition.kind === 'ranked-report' && !result.result))
    throw new Error('Incomplete published widget result')
  if (definition.kind === 'ranked-report')
    return {
      kind: 'ranked-report' as const,
      result: await loadRankedMarketWidget(execute, result, signal),
    }
  const selectors = { profileId: definition.profileId, typeId: definition.parameters.typeId! }
  if (definition.kind === 'item-watch') {
    const itemEnvelope = await execute(MarketWidgetItemDocument, selectors, signal)
    const item = marketField(itemEnvelope, ['market'], itemEnvelope.data?.market)
    signal.throwIfAborted()
    return { kind: 'item-watch' as const, result, item }
  }
  const bookEnvelope = await execute(MarketWidgetBookDocument, selectors, signal)
  const book = marketField(bookEnvelope, ['market', 'book'], bookEnvelope.data?.market?.book)
  if (!book.observation || !book.summary) return { kind: 'order-book' as const, result, view: null }
  const ordersEnvelope = await execute(
    MarketWidgetOrdersDocument,
    {
      ...selectors,
      observationId: book.observation.observationId,
      first: definition.parameters.rowsPerSide!,
    },
    signal,
  )
  const orders = marketField(ordersEnvelope, ['market'], ordersEnvelope.data?.market)
  const view = acceptMarketWidgetBookPages(
    book,
    marketField(ordersEnvelope, ['market', 'sell'], orders.sell),
    marketField(ordersEnvelope, ['market', 'buy'], orders.buy),
  )
  signal.throwIfAborted()
  return { kind: 'order-book' as const, result, view }
}
export type MarketWidgetData = Awaited<ReturnType<typeof loadMarketWidget>>
const identity = (value: MarketWidgetData) =>
  JSON.stringify([
    value.result.presetRevision,
    value.result.generation?.generationId,
    value.kind === 'order-book' ? value.view?.book.observation?.observationId : null,
    value.kind === 'item-watch' ? value.item : null,
  ])
const completeView = (value: MarketWidgetData | null) =>
  value !== null &&
  value.kind !== 'unresolved' &&
  (value.kind !== 'order-book' || value.view !== null)
type PrepareMarketWidgetRefresh = () => () => Promise<void>

export const createMarketWidgetRefreshGroup = <LibraryResult>(
  refreshLibrary: () => Promise<LibraryResult>,
) => {
  const members = new Set<PrepareMarketWidgetRefresh>()
  return {
    register: (prepare: PrepareMarketWidgetRefresh) => {
      members.add(prepare)
      return () => members.delete(prepare)
    },
    refresh: async () => {
      const refreshes = [...members].map((prepare) => prepare())
      await refreshLibrary()
      await nextTick()
      await Promise.all(refreshes.map((refresh) => refresh()))
    },
  }
}
export type MarketWidgetRefreshGroup = ReturnType<typeof createMarketWidgetRefreshGroup>
export const useMarketWidgetData = (
  preset: Readonly<Ref<MarketWidgetPreset>>,
  entry: Readonly<Ref<MarketWidgetEntry>>,
  refreshGroup: MarketWidgetRefreshGroup,
  display: (entry: MarketWidgetEntry) => void,
) => {
  const execute = usePlatformGraphQL()
  const query = useQuery(() =>
    marketWidgetQueryOptions(
      'MarketWidgetData',
      [preset.value.presetId, preset.value.revision],
      import.meta.client,
      ({ signal }) => loadMarketWidget(execute, preset.value.presetId, signal),
    ),
  )
  const displayed = ref<MarketWidgetData | null>(null)
  const candidate = ref<MarketWidgetData | null>(null)
  const reconcileDisplay = () => {
    const value = displayed.value
    if (!value || !completeView(value) || !value.result.definition || !value.result.presetRevision)
      return
    const reconciled = reconcileMarketWidgetEntry(
      entry.value,
      value.result.definition,
      value.result.presetRevision,
    )
    if (reconciled !== entry.value) display(reconciled)
  }
  const present = (value: MarketWidgetData) => {
    displayed.value = value
    candidate.value = null
    reconcileDisplay()
  }
  watch(entry, reconcileDisplay)
  watch(
    query.data,
    (value) => {
      if (!value || value.result.presetId !== preset.value.presetId) return
      if (value.kind === 'unresolved') {
        candidate.value = null
        if (value.result.status !== 'pending' || !completeView(displayed.value)) present(value)
        return
      }
      const complete = value.kind !== 'order-book' || value.view !== null
      if (!complete) {
        candidate.value = null
        if (!completeView(displayed.value)) present(value)
        return
      }
      if (
        displayed.value &&
        completeView(displayed.value) &&
        identity(displayed.value) !== identity(value)
      )
        candidate.value = value
      else present(value)
    },
    { immediate: true },
  )
  watch(
    () => preset.value.presetId,
    () => {
      displayed.value = null
      candidate.value = null
    },
    { flush: 'sync' },
  )
  watch(query.error, (error) => {
    if (error) candidate.value = null
  })
  const refresh = () => query.refetch()
  let disposed = false
  const unregister = refreshGroup.register(() => {
    const presetId = preset.value.presetId
    const revision = preset.value.revision
    return async () => {
      if (!disposed && preset.value.presetId === presetId && preset.value.revision === revision)
        await refresh()
    }
  })
  const acceptReplacement = () => {
    if (candidate.value) present(candidate.value)
  }
  onBeforeUnmount(() => {
    disposed = true
    unregister()
    candidate.value = null
    displayed.value = null
  })
  const status = computed(() => {
    if (!displayed.value) return 'loading'
    if (completeView(displayed.value)) return 'ready'
    return displayed.value.result.status === 'ready' ? 'pending' : displayed.value.result.status
  })
  return {
    status,
    displayed: shallowReadonly(displayed),
    candidate: shallowReadonly(candidate),
    acceptReplacement,
    refresh,
    refreshing: computed(() => query.asyncStatus.value === 'loading'),
    error: computed(() => query.error.value),
  }
}
