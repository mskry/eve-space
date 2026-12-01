import type {
  MarketWidgetLibraryQuery,
  MarketWidgetResultQuery,
  MarketWidgetBookQuery,
  MarketWidgetDefinitionFieldsFragment,
} from './market-graphql'
import { marketKnownState, marketSafeInteger } from './market-graphql-values'

export type MarketWidgetDefinition = MarketWidgetDefinitionFieldsFragment
export type MarketWidgetResult = NonNullable<
  MarketWidgetResultQuery['market']
>['widgetPresetResult']
export type MarketWidgetBook = NonNullable<NonNullable<MarketWidgetBookQuery['market']>['book']>
export type MarketWidgetPreset = NonNullable<
  MarketWidgetLibraryQuery['market']
>['widgetPresets'][number]
export const adaptMarketWidgetLibrary = (
  value: NonNullable<MarketWidgetLibraryQuery['market']>,
) => {
  if (
    value.widgetPresets.length > 24 ||
    value.widgetDefaultDashboard.entries.length > 24 ||
    new Set(value.widgetPresets.map((preset) => preset.presetId)).size !==
      value.widgetPresets.length ||
    new Set(value.widgetDefaultDashboard.entries).size !==
      value.widgetDefaultDashboard.entries.length
  )
    throw new Error('Invalid widget library bounds')
  value.widgetPresets.forEach((preset) => {
    marketSafeInteger(preset.revision)
    marketKnownState(preset.definition.kind, ['ranked-report', 'item-watch', 'order-book'])
  })
  return value
}
export const adaptMarketWidgetResult = (value: MarketWidgetResult): MarketWidgetResult => {
  marketKnownState(value.status, ['ready', 'pending', 'unavailable', 'generation-unavailable'])
  if (
    value.result &&
    (!value.definition ||
      value.presetRevision === null ||
      !Number.isInteger(value.result.rowCount) ||
      value.result.rowCount < 0 ||
      value.result.rowCount > 100 ||
      value.result.rows.length > value.result.rowCount ||
      value.result.rows.length > 100 ||
      value.result.generation.generationId !== value.generation?.generationId)
  )
    throw new Error('Widget result does not match its immutable definition')
  return value
}
