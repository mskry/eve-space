import { readPlatformApiResponse } from '@eve-space/platform-module-nuxt/runtime'
import type { MarketGroup, MarketType } from './market-catalogue-types'

/** Current catalogue tree, shared by the Market page and the preset editor under one cache key. */
export const marketCatalogueTreeQuery = () => {
  const api = usePlatformApi()
  return {
    key: ['market', 'catalogue', 'current-tree'],
    staleTime: 30_000,
    query: async ({ signal }: { signal: AbortSignal }) => {
      const discovered = await readPlatformApiResponse(
        await api.api.modules.market.catalogue.revision.$get({}, { init: { signal } }),
        'Market catalogue revision is unavailable.',
      )
      const tree = await readPlatformApiResponse(
        await api.api.modules.market.catalogue.body[':revision'].tree.$get(
          { param: { revision: discovered.key } },
          { init: { signal } },
        ),
        'Market categories are unavailable.',
      )
      if (tree.kind !== 'tree' || tree.revision.ingestedAt !== discovered.revision.ingestedAt) {
        throw new Error('Market tree does not match the current revision')
      }
      return { key: discovered.key, tree }
    },
  }
}

/** Every published type with its market group for one catalogue revision. */
export const marketCatalogueSearchIndexQuery = () => {
  const api = usePlatformApi()
  return (revisionKey: string, enabled: boolean) => ({
    key: ['market', 'catalogue', revisionKey, 'search-index'],
    enabled: import.meta.client && Boolean(revisionKey) && enabled,
    query: async ({ signal }: { signal: AbortSignal }) => {
      const result = await readPlatformApiResponse(
        await api.api.modules.market.catalogue.body[':revision']['search-index'].$get(
          { param: { revision: revisionKey } },
          { init: { signal } },
        ),
        'Market search index is unavailable.',
      )
      if (result.kind !== 'search-index') throw new Error('Invalid market search index')
      performance.mark('market-index-decoded')
      return result
    },
  })
}

const ancestry = (groupId: number, groups: ReadonlyMap<number, MarketGroup>) => {
  const path: number[] = []
  for (let id: number | null = groupId; id !== null && !path.includes(id);) {
    const group = groups.get(id)
    if (!group) break
    path.unshift(id)
    id = group.parentId
  }
  return path
}

/**
 * Names the deepest market group shared by every selected item and group, e.g. "Minerals" for
 * the eight minerals. Returns null when nothing is selected or the selection spans market roots.
 */
export const marketCategoryName = (
  typeIds: readonly number[],
  groupIds: readonly number[],
  groups: readonly MarketGroup[],
  types: readonly MarketType[],
) => {
  const byId = new Map(groups.map((group) => [group.id, group]))
  const typeGroups = new Map(types.map((type) => [type.id, type.groupId]))
  const selected = [...typeIds.map((id) => typeGroups.get(id)), ...groupIds]
  if (!selected.length || selected.some((id) => id === undefined || !byId.has(id))) return null
  const paths = selected.map((id) => ancestry(id!, byId))
  let common: number | null = null
  for (let depth = 0; paths.every((path) => path[depth] === paths[0]![depth]); depth++) {
    const id = paths[0]![depth]
    if (id === undefined) break
    common = id
  }
  return common === null ? null : (byId.get(common)?.name ?? null)
}
