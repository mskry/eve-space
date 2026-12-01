import { useQuery, useQueryCache } from '@pinia/colada'
import { computed, type Ref } from 'vue'
import {
  MarketMineralHistoryPairDocument,
  type MarketMineralHistoryFieldsFragment,
} from './market-graphql'
import { marketField } from './market-graphql-adapters'
import { marketKnownState } from './market-graphql-values'
import {
  marketGraphQLKey,
  marketQueryOptions,
  marketRelease,
  marketSourceStaleTime,
} from './market-query-options'

const minerals = [
  { typeId: 34, name: 'Tritanium' },
  { typeId: 35, name: 'Pyerite' },
  { typeId: 36, name: 'Mexallon' },
  { typeId: 37, name: 'Isogen' },
  { typeId: 38, name: 'Nocxium' },
  { typeId: 39, name: 'Zydrine' },
  { typeId: 40, name: 'Megacyte' },
  { typeId: 11399, name: 'Morphite' },
] as const
const dayMilliseconds = 86_400_000

type HistoryRange = MarketMineralHistoryFieldsFragment
export interface MineralMarketProfile {
  readonly profileId: string
  readonly revision: number
  readonly regionId: number
  readonly mode: 'region' | 'watched-types'
  readonly watchedTypeIds: readonly number[]
  readonly label: string
}
interface MineralResource {
  readonly selected: readonly (string | number)[]
  readonly histories: readonly HistoryRange[]
}

const completedWindow = () => {
  const now = Date.now()
  const today = Math.floor(now / dayMilliseconds) * dayMilliseconds
  return {
    from: new Date(today - 30 * dayMilliseconds).toISOString().slice(0, 10),
    through: new Date(today - dayMilliseconds).toISOString().slice(0, 10),
    evaluatedAt: now,
  }
}
const recordedVolume = (history: HistoryRange) => {
  const state = marketKnownState(history.source?.state ?? 'uncollected', [
    'uncollected',
    'legacy',
    'supplied',
    'empty',
  ])
  const recorded = new Map<string, bigint>()
  for (const day of history.days) {
    if (
      day.date < history.from ||
      day.date > history.through ||
      recorded.has(day.date) ||
      !/^(0|[1-9]\d*)$/.test(day.volume)
    )
      throw new Error('Invalid recorded mineral history.')
    recorded.set(day.date, BigInt(day.volume))
  }
  const retainedLegacy = state === 'legacy' && history.retainedEvidence
  const rankable = recorded.size > 0 && (state === 'supplied' || retainedLegacy)
  const total = rankable
    ? [...recorded.values()].reduce((sum, volume) => sum + volume, 0n).toString()
    : null
  return { state, total, recordedDays: recorded.size }
}
const sortVolumes = (
  left: { total: string | null; typeId: number },
  right: { total: string | null; typeId: number },
) => {
  if (left.total === null) return right.total === null ? left.typeId - right.typeId : 1
  if (right.total === null) return -1
  const first = BigInt(left.total)
  const second = BigInt(right.total)
  if (first === second) return left.typeId - right.typeId
  return first > second ? -1 : 1
}

export const useMarketMineralVolumes = (profile: Readonly<Ref<MineralMarketProfile | null>>) => {
  const execute = usePlatformGraphQL()
  const queryCache = useQueryCache()
  const window = useState('market-mineral-completed-window', completedWindow)
  const evaluatedAt = computed(() => window.value.evaluatedAt)
  const updateWindow = () => {
    const next = completedWindow()
    const changed = next.from !== window.value.from || next.through !== window.value.through
    window.value = next
    return changed
  }
  onMounted(updateWindow)
  const supported = computed(() =>
    minerals.filter(
      (mineral) =>
        profile.value?.mode === 'region' || profile.value?.watchedTypeIds.includes(mineral.typeId),
    ),
  )
  const selection = () => [
    profile.value?.profileId ?? '',
    profile.value?.revision ?? 0,
    window.value.from,
    window.value.through,
    ...supported.value.map((mineral) => mineral.typeId),
  ]
  const query = useQuery(() => {
    const selected = selection()
    const selectedProfile = profile.value
    const selectedMinerals = supported.value
    const key = marketGraphQLKey('MarketMineralHistoryPair', selected)
    const previous = queryCache.getQueryData<MineralResource>(key)
    const staleTime = Math.min(
      60_000,
      ...(previous?.histories ?? []).map((history) =>
        marketSourceStaleTime(queryCache, key, 60_000, history.source?.freshUntil),
      ),
    )
    const options = marketQueryOptions(
      key,
      Boolean(selectedProfile && selectedMinerals.length),
      staleTime,
      async ({ signal }): Promise<MineralResource> => {
        if (!selectedProfile) throw new Error('No regional market selected.')
        const histories: HistoryRange[] = []
        for (let index = 0; index < selectedMinerals.length; index += 2) {
          marketRelease(signal, selected, selection())
          const firstTypeId = selectedMinerals[index]!.typeId
          const secondTypeId = selectedMinerals[index + 1]?.typeId ?? firstTypeId
          // eslint-disable-next-line no-await-in-loop -- Bound backend concurrency to one and recheck selection between pairs.
          const envelope = await execute(
            MarketMineralHistoryPairDocument,
            {
              profileId: selectedProfile.profileId,
              firstTypeId: String(firstTypeId),
              secondTypeId: String(secondTypeId),
              from: window.value.from,
              through: window.value.through,
            },
            signal,
          )
          marketRelease(signal, selected, selection())
          for (const [alias, typeId] of [
            ['first', firstTypeId],
            ['second', secondTypeId],
          ] as const) {
            const history = marketField(envelope, ['market', alias], envelope.data?.market?.[alias])
            marketRelease(
              signal,
              [
                selectedProfile.profileId,
                String(selectedProfile.revision),
                String(selectedProfile.regionId),
                String(typeId),
                selected[2],
                selected[3],
              ],
              [
                history.profileId,
                history.profileRevision,
                history.regionId,
                history.typeId,
                history.from,
                history.through,
              ],
            )
            recordedVolume(history)
            if (!histories.some((value) => value.typeId === history.typeId)) histories.push(history)
          }
        }
        marketRelease(signal, selected, selection())
        window.value.evaluatedAt = Date.now()
        return { selected, histories }
      },
    )
    return { ...options, ssrCatchError: true }
  })
  onScopeDispose(() => {
    queryCache.cancelQueries({
      key: marketGraphQLKey('MarketMineralHistoryPair', selection()),
      exact: true,
    })
  })
  const resource = computed(() => {
    const value = query.data.value
    return value && JSON.stringify(value.selected) === JSON.stringify(selection()) ? value : null
  })
  const rows = computed(() =>
    minerals
      .map((mineral) => {
        const history = resource.value?.histories.find(
          (value) => value.typeId === String(mineral.typeId),
        )
        if (!history)
          return Object.assign({}, mineral, {
            total: null,
            recordedDays: 0,
            evidence: null,
            status: supported.value.includes(mineral)
              ? 'History unavailable'
              : 'Not watched by this profile',
          })
        const volume = recordedVolume(history)
        const freshUntil = history.source?.freshUntil
        const stale =
          history.retainedEvidence || !freshUntil || Date.parse(freshUntil) <= evaluatedAt.value
        let status = 'History unavailable'
        if (volume.state === 'empty') status = 'No recorded trades in supplied source · unranked'
        if (volume.total !== null)
          status =
            volume.recordedDays === 30 ? 'Complete recorded coverage' : 'Partial recorded total'
        if (volume.state === 'legacy')
          status =
            volume.total === null
              ? 'Legacy history · no validated source'
              : `${status} · Legacy history · no validated source`
        if (history.source && stale) status += ' · stale'
        if (history.retainedEvidence) status += ' · retained evidence'
        return Object.assign({}, mineral, volume, { evidence: history.source, status })
      })
      .toSorted(sortVolumes),
  )
  const retry = () => {
    const changed = updateWindow()
    if (!changed && profile.value && supported.value.length) void query.refetch()
  }
  return { query, rows, window, supported, resource, retry }
}
