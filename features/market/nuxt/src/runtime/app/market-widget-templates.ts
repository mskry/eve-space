import type { MarketIntelligenceSort } from './market-graphql'

/** Starting values for a new ranked-report preset; the admin still picks the profile and publishes. */
export interface MarketWidgetRankedTemplate {
  readonly id: string
  readonly title: string
  readonly description: string
  readonly typeIds: readonly string[]
  readonly first: number
  readonly minimumAverageDailyValueIsk: string
  readonly minimumAverageDailyOrders: string
  readonly minimumBaselineDays: number
  readonly includeStale: boolean
  readonly sort: MarketIntelligenceSort
  readonly direction: 'ASC' | 'DESC'
  readonly availableColumns: readonly MarketIntelligenceSort[]
  readonly defaultColumns: readonly MarketIntelligenceSort[]
}
export const marketWidgetTemplates: readonly MarketWidgetRankedTemplate[] = [
  {
    id: 'price-movers',
    title: 'Price movers',
    description: 'All 8 minerals, 7-date price change',
    // Tritanium, Pyerite, Mexallon, Isogen, Nocxium, Zydrine, Megacyte, Morphite.
    typeIds: ['34', '35', '36', '37', '38', '39', '40', '11399'],
    first: 8,
    minimumAverageDailyValueIsk: '0',
    minimumAverageDailyOrders: '0',
    minimumBaselineDays: 0,
    includeStale: false,
    sort: 'weekPriceChangePercent',
    direction: 'DESC',
    availableColumns: [
      'weekPriceChangePercent',
      'monthPriceChangePercent',
      'quarterPriceChangePercent',
      'yearPriceChangePercent',
      'baselineWeekIsk',
      'averageDailyValueIsk',
      'averageDailyOrders',
      'bestAskIsk',
      'bestBidIsk',
    ],
    defaultColumns: ['baselineWeekIsk', 'weekPriceChangePercent', 'averageDailyValueIsk'],
  },
]
