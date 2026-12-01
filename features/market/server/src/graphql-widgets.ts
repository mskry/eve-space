import {
  definePlatformGraphQLRead,
  type PlatformGraphQLReadCapabilities,
  type PlatformGraphQLResolver,
} from '@eve-space/platform-module-contract/graphql'
import { z } from 'zod'
import type { MarketWidgetConfigurationReads } from './widget-persistence.js'
import type { MarketWidgetPublicReads } from './widget-materialization-persistence.js'
import { marketReadInput } from './read-input.js'

type ConfigurationCapabilities = PlatformGraphQLReadCapabilities<
  readonly [],
  MarketWidgetConfigurationReads
>
type ResultCapabilities = PlatformGraphQLReadCapabilities<readonly [], MarketWidgetPublicReads>
const resultInput = z.strictObject({
  presetId: z.uuid(),
  generationId: z
    .uuid()
    .nullish()
    .transform((value) => value ?? null),
})
const bookParent = z.object({
  profileId: z.uuid(),
  typeId: z.number().int().positive().safe(),
  observation: z.object({ observationId: z.uuid() }).nullable(),
})
const rankedParent = z.object({ rows: z.array(z.unknown()).max(100) })
const rankedPageInput = z.strictObject({
  first: z.number().int().min(1).max(25).default(25),
  offset: z.number().int().min(0).max(99).default(0),
})

export const widgetRankedRowsRead: PlatformGraphQLResolver = ({ parent, args }) => {
  const { rows } = marketReadInput(rankedParent, parent)
  const { first, offset } = marketReadInput(rankedPageInput, args)
  return rows.slice(offset, offset + first)
}
export const widgetRankedRowCountRead: PlatformGraphQLResolver = ({ parent }) =>
  marketReadInput(rankedParent, parent).rows.length

export const widgetPresetsRead = definePlatformGraphQLRead<ConfigurationCapabilities>(
  async ({ capabilities }) => {
    capabilities.cache.noStore()
    capabilities.signal.throwIfAborted()
    return capabilities.persistence.listMarketWidgetPresets({ enabledOnly: true })
  },
)
export const widgetDefaultDashboardRead = definePlatformGraphQLRead<ConfigurationCapabilities>(
  async ({ capabilities }) => {
    capabilities.cache.noStore()
    capabilities.signal.throwIfAborted()
    return capabilities.persistence.readMarketWidgetDefaultDashboard({})
  },
)
export const widgetPresetResultRead = definePlatformGraphQLRead<ResultCapabilities>(
  async ({ args, capabilities }) => {
    capabilities.cache.noStore()
    capabilities.signal.throwIfAborted()
    return capabilities.persistence.readMarketWidgetPresetResult(marketReadInput(resultInput, args))
  },
)
export const widgetBookSummaryRead = definePlatformGraphQLRead<ResultCapabilities>(
  async ({ parent, capabilities }) => {
    capabilities.cache.noStore()
    capabilities.signal.throwIfAborted()
    const { profileId, typeId, observation } = marketReadInput(bookParent, parent)
    if (!observation) return null
    return capabilities.persistence.readMarketWidgetBookSummary({
      profileId,
      typeId,
      observationId: observation.observationId,
    })
  },
)
