import { z } from 'zod'
import {
  intelligenceMetricId,
  intelligencePresetParameters,
  intelligenceQuery,
} from './intelligence-query.js'
import {
  intelligenceId,
  intelligenceTime,
  intelligenceGeneration,
  intelligenceRow,
} from './intelligence-report.js'
import { intelligenceQuantity, intelligenceMetrics } from './intelligence-representation.js'
import { intelligenceDecimal } from './intelligence-arithmetic.js'
import { parsePriceCents } from './order-depth.js'

export const marketWidgetBounds = { presets: 24, entries: 24, dashboards: 8 } as const
const unique = <Value>(values: readonly Value[]) => new Set(values).size === values.length
const columnSet = z
  .array(intelligenceMetricId)
  .min(1)
  .max(21)
  .refine(unique, 'Columns must be unique')
export const rankedWidgetParameters = z
  .strictObject(intelligencePresetParameters.shape)
  .extend({
    availableColumns: columnSet,
    defaultColumns: columnSet,
  })
  .superRefine((parameters, context) => {
    if (parameters.defaultColumns.some((column) => !parameters.availableColumns.includes(column)))
      context.addIssue({
        code: 'custom',
        message: 'Default columns must be available',
        path: ['defaultColumns'],
      })
  })
const title = z.string().trim().min(1).max(120)
const common = { profileId: z.uuid(), title: title, enabled: z.boolean() }
export const marketWidgetDefinition = z
  .discriminatedUnion('kind', [
    z.strictObject({
      profileId: common.profileId,
      title: common.title,
      enabled: common.enabled,
      kind: z.literal('ranked-report'),
      parameters: rankedWidgetParameters,
    }),
    z.strictObject({
      profileId: common.profileId,
      title: common.title,
      enabled: common.enabled,
      kind: z.literal('item-watch'),
      parameters: z.strictObject({ typeId: intelligenceId }),
    }),
    z.strictObject({
      profileId: common.profileId,
      title: common.title,
      enabled: common.enabled,
      kind: z.literal('order-book'),
      parameters: z.strictObject({
        typeId: intelligenceId,
        rowsPerSide: z.number().int().min(1).max(25),
      }),
    }),
  ])
  .superRefine((definition, context) => {
    if (definition.kind !== 'ranked-report') return
    const {
      availableColumns: _available,
      defaultColumns: _defaults,
      ...query
    } = definition.parameters
    try {
      intelligenceQuery({
        ...query,
        typeIds: query.typeIds.map(String),
        groupIds: query.groupIds.map(String),
        profileId: definition.profileId,
      })
    } catch {
      context.addIssue({
        code: 'custom',
        message: 'Baseline coverage exceeds the sort metric window',
        path: ['parameters', 'minimumBaselineDays'],
      })
    }
  })
export const marketWidgetPreset = z.strictObject({
  presetId: z.uuid(),
  revision: z.number().int().positive().safe(),
  definition: marketWidgetDefinition,
})
export const marketWidgetDashboardEntries = z
  .array(z.uuid())
  .max(marketWidgetBounds.entries)
  .refine(unique, 'Dashboard entries must be unique')
export const marketWidgetDefaultDashboard = z.strictObject({
  revision: z.number().int().nonnegative().safe(),
  entries: marketWidgetDashboardEntries,
})
export type MarketWidgetDefinition = z.infer<typeof marketWidgetDefinition>
export type MarketWidgetPreset = z.infer<typeof marketWidgetPreset>

export const marketWidgetRankedRow = z.strictObject(intelligenceRow.shape).extend({
  groupIds: z.array(intelligenceId).max(4000),
})
export const marketWidgetRankedResult = z.strictObject({
  generation: intelligenceGeneration,
  total: z.number().int().min(0).max(32000),
  omittedNullSortCount: z.number().int().min(0).max(32000),
  rows: z.array(marketWidgetRankedRow).max(100),
})
export const marketWidgetResultEnvelope = z.strictObject({
  presetId: z.uuid(),
  status: z.enum(['unavailable', 'generation-unavailable', 'pending', 'ready']),
  currentPresetRevision: z.number().int().positive().safe().nullable(),
  presetRevision: z.number().int().positive().safe().nullable(),
  definition: z.nullable(marketWidgetDefinition),
  generation: z.nullable(intelligenceGeneration),
  result: z.nullable(marketWidgetRankedResult),
})
export const marketWidgetBookInput = z.strictObject({
  observationId: z.uuid(),
  profileId: z.uuid(),
  typeId: intelligenceId,
  observedAt: intelligenceTime,
  validatedAt: intelligenceTime,
  bestAskIsk: intelligenceMetrics.shape.bestAskIsk.shape.value,
  bestBidIsk: intelligenceMetrics.shape.bestBidIsk.shape.value,
  sellUnits5Percent: intelligenceQuantity,
  buyUnits5Percent: intelligenceQuantity,
})
export const marketWidgetBookSummary = z.strictObject(marketWidgetBookInput.shape).extend({
  spreadIsk: intelligenceMetrics.shape.spreadIsk.shape.value,
  spreadPercent: intelligenceMetrics.shape.spreadPercent.shape.value,
  nullReason: z.enum(['NO_ASK', 'NO_BID', 'ZERO_DENOMINATOR']).nullable(),
})

export const summarizeMarketWidgetBook = (
  input: z.infer<typeof marketWidgetBookInput>,
): z.infer<typeof marketWidgetBookSummary> => {
  if (input.bestAskIsk === null)
    return { ...input, spreadIsk: null, spreadPercent: null, nullReason: 'NO_ASK' }
  if (input.bestBidIsk === null)
    return { ...input, spreadIsk: null, spreadPercent: null, nullReason: 'NO_BID' }
  const ask = parsePriceCents(input.bestAskIsk)
  const difference = ask - parsePriceCents(input.bestBidIsk)
  return {
    ...input,
    spreadIsk: intelligenceDecimal({ numerator: difference, denominator: 100n }),
    spreadPercent:
      ask === 0n ? null : intelligenceDecimal({ numerator: difference * 100n, denominator: ask }),
    nullReason: ask === 0n ? 'ZERO_DENOMINATOR' : null,
  }
}

export const assertMarketWidgetReference = (
  definition: MarketWidgetDefinition,
  profiles: readonly { readonly profileId: string }[],
  publishedTypeIds: readonly number[],
  previous?: MarketWidgetDefinition,
) => {
  if (!profiles.some(({ profileId }) => profileId === definition.profileId))
    throw new TypeError('Unknown Market profile')
  if (
    previous &&
    (previous.kind !== definition.kind || previous.profileId !== definition.profileId)
  )
    throw new TypeError('Widget kind and profile cannot change')
  if (
    definition.kind !== 'ranked-report' &&
    !publishedTypeIds.includes(definition.parameters.typeId)
  )
    throw new TypeError('Widget type must be published and marketable')
}
