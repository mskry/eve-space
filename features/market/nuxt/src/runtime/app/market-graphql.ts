import type { GraphQLDocument } from '@eve-space/platform-module-nuxt/runtime'
export const marketGraphQLIdentity = [
  '6963f4991aaee37ea5cfb5ea34dc59abc5b55debf6dec3a4b9467fd0bac66c05',
  '62f116be61a8daa054aa00c32226eaf4a907ab640b5ee5792c45e96af49d148c',
] as const
/** Internal type. DO NOT USE DIRECTLY. */
type Exact<T extends { [key: string]: unknown }> = { [K in keyof T]: T[K] }
/** Internal type. DO NOT USE DIRECTLY. */
export type Incremental<T> =
  | T
  | { [P in keyof T]?: P extends ' $fragmentName' | '__typename' ? T[P] : never }
export type MarketIntelligenceDirection = 'ASC' | 'DESC'

export type MarketIntelligenceInput = {
  readonly after: string | null | undefined
  readonly direction: MarketIntelligenceDirection | null | undefined
  readonly first: number | null | undefined
  readonly generationId: string | null | undefined
  readonly groupIds: ReadonlyArray<string> | null | undefined
  readonly includeStale: boolean | null | undefined
  readonly minimumAverageDailyOrders: string | null | undefined
  readonly minimumAverageDailyValueIsk: string | null | undefined
  readonly minimumBaselineDays: number | null | undefined
  readonly profileId: string
  readonly sort: MarketIntelligenceSort | null | undefined
  readonly typeIds: ReadonlyArray<string> | null | undefined
}

export type MarketIntelligenceSort =
  | 'anchorTradedValueIsk'
  | 'anchorVolumeSpike'
  | 'averageDailyOrders'
  | 'averageDailyValueIsk'
  | 'baselineMonthIsk'
  | 'baselineWeekIsk'
  | 'baselineYearIsk'
  | 'bestAskIsk'
  | 'bestBidIsk'
  | 'daysSupply'
  | 'daysSupply10Percent'
  | 'monthPriceChangePercent'
  | 'quarterPriceChangePercent'
  | 'sellDepth'
  | 'sellDepth5Percent'
  | 'sellDepth10Percent'
  | 'spreadIsk'
  | 'spreadPercent'
  | 'underpriceMonthPercent'
  | 'underpriceYearPercent'
  | 'weekPriceChangePercent'
  | 'weekTradedValueIsk'
  | 'weekVolumeSpike'
  | 'yearPriceChangePercent'

export type MarketOrderSide = 'buy' | 'sell'

export type MarketItemQueryVariables = Exact<{
  revision: string
  typeId: string
}>

export type MarketItemQuery = {
  readonly market: {
    readonly catalogueType: {
      readonly revision: string
      readonly item: { readonly id: string; readonly groupId: string; readonly name: string }
    } | null
  } | null
}

export type MarketProfilesQueryVariables = Exact<{ [key: string]: never }>

export type MarketProfilesQuery = {
  readonly market: {
    readonly profiles: ReadonlyArray<{
      readonly profileId: string
      readonly revision: string
      readonly regionId: string
      readonly marketScope: string
      readonly mode: string
      readonly stationIds: ReadonlyArray<string>
      readonly watchedTypeIds: ReadonlyArray<string>
    }> | null
  } | null
}

export type MarketObservationFieldsFragment = {
  readonly observationId: string
  readonly profileId: string
  readonly regionId: string
  readonly typeId: string
  readonly observedAt: string
  readonly validatedAt: string
  readonly freshUntil: string
  readonly expectedPages: number
  readonly totalBookOrders: string
}

export type MarketOrderPageFieldsFragment = {
  readonly observationId: string
  readonly profileRevision: string
  readonly hasMore: boolean
  readonly nextCursor: string | null
  readonly labelsComplete: boolean
  readonly observation: {
    readonly observationId: string
    readonly profileId: string
    readonly regionId: string
    readonly typeId: string
    readonly observedAt: string
    readonly validatedAt: string
    readonly freshUntil: string
    readonly expectedPages: number
    readonly totalBookOrders: string
  }
  readonly rows: ReadonlyArray<{
    readonly orderId: string
    readonly side: MarketOrderSide
    readonly price: string
    readonly volumeRemain: string
    readonly locationId: string
    readonly solarSystemId: string | null
    readonly locationName: string | null
    readonly solarSystemSecurityStatus: number | null
    readonly issuedAt: string
    readonly durationDays: number
    readonly expiryAt: string
    readonly minimumVolume: string
    readonly range: string
  }>
}

export type MarketBookQueryVariables = Exact<{
  profileId: string
  typeId: string
}>

export type MarketBookQuery = {
  readonly market: {
    readonly book: {
      readonly profileId: string
      readonly profileRevision: string
      readonly typeId: string
      readonly status: string
      readonly collectionStatus: string
      readonly replacement: { readonly status: string; readonly attemptedAt: string } | null
      readonly observation: {
        readonly observationId: string
        readonly profileId: string
        readonly regionId: string
        readonly typeId: string
        readonly observedAt: string
        readonly validatedAt: string
        readonly freshUntil: string
        readonly expectedPages: number
        readonly totalBookOrders: string
      } | null
    } | null
  } | null
}

export type MarketInitialOrdersQueryVariables = Exact<{
  profileId: string
  typeId: string
  observationId: string
}>

export type MarketInitialOrdersQuery = {
  readonly market: {
    readonly sellers: {
      readonly observationId: string
      readonly profileRevision: string
      readonly hasMore: boolean
      readonly nextCursor: string | null
      readonly labelsComplete: boolean
      readonly observation: {
        readonly observationId: string
        readonly profileId: string
        readonly regionId: string
        readonly typeId: string
        readonly observedAt: string
        readonly validatedAt: string
        readonly freshUntil: string
        readonly expectedPages: number
        readonly totalBookOrders: string
      }
      readonly rows: ReadonlyArray<{
        readonly orderId: string
        readonly side: MarketOrderSide
        readonly price: string
        readonly volumeRemain: string
        readonly locationId: string
        readonly solarSystemId: string | null
        readonly locationName: string | null
        readonly solarSystemSecurityStatus: number | null
        readonly issuedAt: string
        readonly durationDays: number
        readonly expiryAt: string
        readonly minimumVolume: string
        readonly range: string
      }>
    } | null
    readonly buyers: {
      readonly observationId: string
      readonly profileRevision: string
      readonly hasMore: boolean
      readonly nextCursor: string | null
      readonly labelsComplete: boolean
      readonly observation: {
        readonly observationId: string
        readonly profileId: string
        readonly regionId: string
        readonly typeId: string
        readonly observedAt: string
        readonly validatedAt: string
        readonly freshUntil: string
        readonly expectedPages: number
        readonly totalBookOrders: string
      }
      readonly rows: ReadonlyArray<{
        readonly orderId: string
        readonly side: MarketOrderSide
        readonly price: string
        readonly volumeRemain: string
        readonly locationId: string
        readonly solarSystemId: string | null
        readonly locationName: string | null
        readonly solarSystemSecurityStatus: number | null
        readonly issuedAt: string
        readonly durationDays: number
        readonly expiryAt: string
        readonly minimumVolume: string
        readonly range: string
      }>
    } | null
  } | null
}

export type MarketOrderContinuationQueryVariables = Exact<{
  profileId: string
  typeId: string
  observationId: string
  side: MarketOrderSide
  after: string
}>

export type MarketOrderContinuationQuery = {
  readonly market: {
    readonly orders: {
      readonly observationId: string
      readonly profileRevision: string
      readonly hasMore: boolean
      readonly nextCursor: string | null
      readonly labelsComplete: boolean
      readonly observation: {
        readonly observationId: string
        readonly profileId: string
        readonly regionId: string
        readonly typeId: string
        readonly observedAt: string
        readonly validatedAt: string
        readonly freshUntil: string
        readonly expectedPages: number
        readonly totalBookOrders: string
      }
      readonly rows: ReadonlyArray<{
        readonly orderId: string
        readonly side: MarketOrderSide
        readonly price: string
        readonly volumeRemain: string
        readonly locationId: string
        readonly solarSystemId: string | null
        readonly locationName: string | null
        readonly solarSystemSecurityStatus: number | null
        readonly issuedAt: string
        readonly durationDays: number
        readonly expiryAt: string
        readonly minimumVolume: string
        readonly range: string
      }>
    } | null
  } | null
}

export type MarketHistoryQueryVariables = Exact<{
  profileId: string
  typeId: string
}>

export type MarketHistoryQuery = {
  readonly market: {
    readonly history: {
      readonly profileId: string
      readonly profileRevision: string
      readonly regionId: string
      readonly typeId: string
      readonly status: string
      readonly freshness: string
      readonly validatedAt: string | null
      readonly freshUntil: string | null
      readonly days: ReadonlyArray<{
        readonly date: string
        readonly averageIsk: string
        readonly highIsk: string
        readonly lowIsk: string
        readonly volume: string
        readonly orderCount: string
      }>
    } | null
  } | null
}

export type MarketMineralHistoryFieldsFragment = {
  readonly profileId: string
  readonly profileRevision: string
  readonly regionId: string
  readonly typeId: string
  readonly from: string
  readonly through: string
  readonly retainedEvidence: boolean
  readonly source: {
    readonly state: string
    readonly validatedAt: string | null
    readonly freshUntil: string | null
  } | null
  readonly days: ReadonlyArray<{ readonly date: string; readonly volume: string }>
}

export type MarketMineralHistoryPairQueryVariables = Exact<{
  profileId: string
  firstTypeId: string
  secondTypeId: string
  from: string
  through: string
}>

export type MarketMineralHistoryPairQuery = {
  readonly market: {
    readonly first: {
      readonly profileId: string
      readonly profileRevision: string
      readonly regionId: string
      readonly typeId: string
      readonly from: string
      readonly through: string
      readonly retainedEvidence: boolean
      readonly source: {
        readonly state: string
        readonly validatedAt: string | null
        readonly freshUntil: string | null
      } | null
      readonly days: ReadonlyArray<{ readonly date: string; readonly volume: string }>
    } | null
    readonly second: {
      readonly profileId: string
      readonly profileRevision: string
      readonly regionId: string
      readonly typeId: string
      readonly from: string
      readonly through: string
      readonly retainedEvidence: boolean
      readonly source: {
        readonly state: string
        readonly validatedAt: string | null
        readonly freshUntil: string | null
      } | null
      readonly days: ReadonlyArray<{ readonly date: string; readonly volume: string }>
    } | null
  } | null
}

export type MarketIntelligenceGenerationFieldsFragment = {
  readonly generationId: string
  readonly profileRevision: string
  readonly policyRevision: string
  readonly formulaVersion: number
  readonly anchorDate: string
  readonly bookScope: string
  readonly historyScope: string
  readonly publishedAt: string
  readonly expiresAt: string | null
  readonly catalogueRevision: {
    readonly buildNumber: string
    readonly ingestVersion: number
    readonly ingestedAt: string
  }
}

export type MarketIntelligenceMetricFieldsFragment = {
  readonly value: string | null
  readonly nullReason: string | null
  readonly observedDays: number | null
  readonly windowDays: number | null
  readonly complete: boolean | null
}

export type MarketPriceMoversQueryVariables = Exact<{
  profileId: string
  after: string | null | undefined
}>

export type MarketPriceMoversQuery = {
  readonly market: {
    readonly intelligence: {
      readonly total: number
      readonly omittedNullSortCount: number
      readonly nextCursor: string | null
      readonly generation: {
        readonly generationId: string
        readonly profileRevision: string
        readonly policyRevision: string
        readonly formulaVersion: number
        readonly anchorDate: string
        readonly bookScope: string
        readonly historyScope: string
        readonly publishedAt: string
        readonly expiresAt: string | null
        readonly catalogueRevision: {
          readonly buildNumber: string
          readonly ingestVersion: number
          readonly ingestedAt: string
        }
      }
      readonly rows: ReadonlyArray<{
        readonly typeId: string
        readonly name: string
        readonly historySource: {
          readonly validatedAt: string | null
          readonly freshUntil: string | null
        }
        readonly metrics: {
          readonly weekPriceChangePercent: {
            readonly value: string | null
            readonly nullReason: string | null
            readonly observedDays: number | null
            readonly windowDays: number | null
            readonly complete: boolean | null
          }
        }
      }>
    } | null
  } | null
}

export type MarketSupplyQueryVariables = Exact<{
  profileId: string
  after: string | null | undefined
}>

export type MarketSupplyQuery = {
  readonly market: {
    readonly intelligence: {
      readonly total: number
      readonly omittedNullSortCount: number
      readonly nextCursor: string | null
      readonly generation: {
        readonly generationId: string
        readonly profileRevision: string
        readonly policyRevision: string
        readonly formulaVersion: number
        readonly anchorDate: string
        readonly bookScope: string
        readonly historyScope: string
        readonly publishedAt: string
        readonly expiresAt: string | null
        readonly catalogueRevision: {
          readonly buildNumber: string
          readonly ingestVersion: number
          readonly ingestedAt: string
        }
      }
      readonly rows: ReadonlyArray<{
        readonly typeId: string
        readonly name: string
        readonly historySource: {
          readonly validatedAt: string | null
          readonly freshUntil: string | null
        }
        readonly bookSource: {
          readonly observationId: string
          readonly validatedAt: string
          readonly freshUntil: string
        } | null
        readonly metrics: {
          readonly daysSupply10Percent: {
            readonly value: string | null
            readonly nullReason: string | null
            readonly observedDays: number | null
            readonly windowDays: number | null
            readonly complete: boolean | null
          }
        }
      }>
    } | null
  } | null
}

export type MarketUnderpricingQueryVariables = Exact<{
  profileId: string
  after: string | null | undefined
}>

export type MarketUnderpricingQuery = {
  readonly market: {
    readonly intelligence: {
      readonly total: number
      readonly omittedNullSortCount: number
      readonly nextCursor: string | null
      readonly generation: {
        readonly generationId: string
        readonly profileRevision: string
        readonly policyRevision: string
        readonly formulaVersion: number
        readonly anchorDate: string
        readonly bookScope: string
        readonly historyScope: string
        readonly publishedAt: string
        readonly expiresAt: string | null
        readonly catalogueRevision: {
          readonly buildNumber: string
          readonly ingestVersion: number
          readonly ingestedAt: string
        }
      }
      readonly rows: ReadonlyArray<{
        readonly typeId: string
        readonly name: string
        readonly historySource: {
          readonly validatedAt: string | null
          readonly freshUntil: string | null
        }
        readonly bookSource: {
          readonly observationId: string
          readonly validatedAt: string
          readonly freshUntil: string
        } | null
        readonly metrics: {
          readonly underpriceMonthPercent: {
            readonly value: string | null
            readonly nullReason: string | null
            readonly observedDays: number | null
            readonly windowDays: number | null
            readonly complete: boolean | null
          }
        }
      }>
    } | null
  } | null
}

export type MarketTradedValueQueryVariables = Exact<{
  profileId: string
  after: string | null | undefined
}>

export type MarketTradedValueQuery = {
  readonly market: {
    readonly intelligence: {
      readonly total: number
      readonly omittedNullSortCount: number
      readonly nextCursor: string | null
      readonly generation: {
        readonly generationId: string
        readonly profileRevision: string
        readonly policyRevision: string
        readonly formulaVersion: number
        readonly anchorDate: string
        readonly bookScope: string
        readonly historyScope: string
        readonly publishedAt: string
        readonly expiresAt: string | null
        readonly catalogueRevision: {
          readonly buildNumber: string
          readonly ingestVersion: number
          readonly ingestedAt: string
        }
      }
      readonly rows: ReadonlyArray<{
        readonly typeId: string
        readonly name: string
        readonly historySource: {
          readonly validatedAt: string | null
          readonly freshUntil: string | null
        }
        readonly metrics: {
          readonly anchorTradedValueIsk: {
            readonly value: string | null
            readonly nullReason: string | null
            readonly observedDays: number | null
            readonly windowDays: number | null
            readonly complete: boolean | null
          }
        }
      }>
    } | null
  } | null
}

export type MarketVolumeSpikesQueryVariables = Exact<{
  profileId: string
  after: string | null | undefined
}>

export type MarketVolumeSpikesQuery = {
  readonly market: {
    readonly intelligence: {
      readonly total: number
      readonly omittedNullSortCount: number
      readonly nextCursor: string | null
      readonly generation: {
        readonly generationId: string
        readonly profileRevision: string
        readonly policyRevision: string
        readonly formulaVersion: number
        readonly anchorDate: string
        readonly bookScope: string
        readonly historyScope: string
        readonly publishedAt: string
        readonly expiresAt: string | null
        readonly catalogueRevision: {
          readonly buildNumber: string
          readonly ingestVersion: number
          readonly ingestedAt: string
        }
      }
      readonly rows: ReadonlyArray<{
        readonly typeId: string
        readonly name: string
        readonly historySource: {
          readonly validatedAt: string | null
          readonly freshUntil: string | null
        }
        readonly metrics: {
          readonly anchorVolumeSpike: {
            readonly value: string | null
            readonly nullReason: string | null
            readonly observedDays: number | null
            readonly windowDays: number | null
            readonly complete: boolean | null
          }
        }
      }>
    } | null
  } | null
}

export type MarketWidgetDefinitionFieldsFragment = {
  readonly profileId: string
  readonly title: string
  readonly kind: string
  readonly enabled: boolean
  readonly parameters: {
    readonly typeId: string | null
    readonly rowsPerSide: number | null
    readonly typeIds: ReadonlyArray<string> | null
    readonly groupIds: ReadonlyArray<string> | null
    readonly first: number | null
    readonly minimumAverageDailyValueIsk: string | null
    readonly minimumAverageDailyOrders: string | null
    readonly minimumBaselineDays: number | null
    readonly includeStale: boolean | null
    readonly sort: MarketIntelligenceSort | null
    readonly direction: MarketIntelligenceDirection | null
    readonly availableColumns: ReadonlyArray<MarketIntelligenceSort> | null
    readonly defaultColumns: ReadonlyArray<MarketIntelligenceSort> | null
  }
}

export type MarketWidgetLibraryQueryVariables = Exact<{ [key: string]: never }>

export type MarketWidgetLibraryQuery = {
  readonly market: {
    readonly widgetPresets: ReadonlyArray<{
      readonly presetId: string
      readonly revision: string
      readonly definition: {
        readonly profileId: string
        readonly title: string
        readonly kind: string
        readonly enabled: boolean
      }
    }>
    readonly widgetDefaultDashboard: {
      readonly revision: string
      readonly entries: ReadonlyArray<string>
    }
  } | null
}

export type MarketWidgetResultQueryVariables = Exact<{
  presetId: string
  generationId: string | null | undefined
  offset?: number | null | undefined
}>

export type MarketWidgetResultQuery = {
  readonly market: {
    readonly widgetPresetResult: {
      readonly presetId: string
      readonly status: string
      readonly currentPresetRevision: string | null
      readonly presetRevision: string | null
      readonly definition: {
        readonly profileId: string
        readonly title: string
        readonly kind: string
        readonly enabled: boolean
        readonly parameters: {
          readonly typeId: string | null
          readonly rowsPerSide: number | null
          readonly typeIds: ReadonlyArray<string> | null
          readonly groupIds: ReadonlyArray<string> | null
          readonly first: number | null
          readonly minimumAverageDailyValueIsk: string | null
          readonly minimumAverageDailyOrders: string | null
          readonly minimumBaselineDays: number | null
          readonly includeStale: boolean | null
          readonly sort: MarketIntelligenceSort | null
          readonly direction: MarketIntelligenceDirection | null
          readonly availableColumns: ReadonlyArray<MarketIntelligenceSort> | null
          readonly defaultColumns: ReadonlyArray<MarketIntelligenceSort> | null
        }
      } | null
      readonly generation: {
        readonly generationId: string
        readonly profileRevision: string
        readonly policyRevision: string
        readonly formulaVersion: number
        readonly anchorDate: string
        readonly bookScope: string
        readonly historyScope: string
        readonly publishedAt: string
        readonly expiresAt: string | null
        readonly catalogueRevision: {
          readonly buildNumber: string
          readonly ingestVersion: number
          readonly ingestedAt: string
        }
      } | null
      readonly result: {
        readonly total: number
        readonly omittedNullSortCount: number
        readonly rowCount: number
        readonly generation: {
          readonly generationId: string
          readonly profileRevision: string
          readonly policyRevision: string
          readonly formulaVersion: number
          readonly anchorDate: string
          readonly bookScope: string
          readonly historyScope: string
          readonly publishedAt: string
          readonly expiresAt: string | null
          readonly catalogueRevision: {
            readonly buildNumber: string
            readonly ingestVersion: number
            readonly ingestedAt: string
          }
        }
        readonly rows: ReadonlyArray<{
          readonly typeId: string
          readonly groupId: string
          readonly name: string
          readonly historySource: {
            readonly state: string
            readonly validatedAt: string | null
            readonly freshUntil: string | null
            readonly contentRevision: string
            readonly lastAttemptAt: string | null
            readonly lastFailureClass: string | null
          }
          readonly bookSource: {
            readonly observationId: string
            readonly observedAt: string
            readonly validatedAt: string
            readonly freshUntil: string
          } | null
          readonly metrics: {
            readonly baselineWeekIsk: {
              readonly value: string | null
              readonly nullReason: string | null
              readonly observedDays: number | null
              readonly windowDays: number | null
              readonly complete: boolean | null
            }
            readonly baselineMonthIsk: {
              readonly value: string | null
              readonly nullReason: string | null
              readonly observedDays: number | null
              readonly windowDays: number | null
              readonly complete: boolean | null
            }
            readonly baselineYearIsk: {
              readonly value: string | null
              readonly nullReason: string | null
              readonly observedDays: number | null
              readonly windowDays: number | null
              readonly complete: boolean | null
            }
            readonly weekPriceChangePercent: {
              readonly value: string | null
              readonly nullReason: string | null
              readonly observedDays: number | null
              readonly windowDays: number | null
              readonly complete: boolean | null
            }
            readonly monthPriceChangePercent: {
              readonly value: string | null
              readonly nullReason: string | null
              readonly observedDays: number | null
              readonly windowDays: number | null
              readonly complete: boolean | null
            }
            readonly quarterPriceChangePercent: {
              readonly value: string | null
              readonly nullReason: string | null
              readonly observedDays: number | null
              readonly windowDays: number | null
              readonly complete: boolean | null
            }
            readonly yearPriceChangePercent: {
              readonly value: string | null
              readonly nullReason: string | null
              readonly observedDays: number | null
              readonly windowDays: number | null
              readonly complete: boolean | null
            }
            readonly underpriceMonthPercent: {
              readonly value: string | null
              readonly nullReason: string | null
              readonly observedDays: number | null
              readonly windowDays: number | null
              readonly complete: boolean | null
            }
            readonly underpriceYearPercent: {
              readonly value: string | null
              readonly nullReason: string | null
              readonly observedDays: number | null
              readonly windowDays: number | null
              readonly complete: boolean | null
            }
            readonly anchorTradedValueIsk: {
              readonly value: string | null
              readonly nullReason: string | null
              readonly observedDays: number | null
              readonly windowDays: number | null
              readonly complete: boolean | null
            }
            readonly weekTradedValueIsk: {
              readonly value: string | null
              readonly nullReason: string | null
              readonly observedDays: number | null
              readonly windowDays: number | null
              readonly complete: boolean | null
            }
            readonly averageDailyValueIsk: {
              readonly value: string | null
              readonly nullReason: string | null
              readonly observedDays: number | null
              readonly windowDays: number | null
              readonly complete: boolean | null
            }
            readonly averageDailyOrders: {
              readonly value: string | null
              readonly nullReason: string | null
              readonly observedDays: number | null
              readonly windowDays: number | null
              readonly complete: boolean | null
            }
            readonly anchorVolumeSpike: {
              readonly value: string | null
              readonly nullReason: string | null
              readonly observedDays: number | null
              readonly windowDays: number | null
              readonly complete: boolean | null
            }
            readonly weekVolumeSpike: {
              readonly value: string | null
              readonly nullReason: string | null
              readonly observedDays: number | null
              readonly windowDays: number | null
              readonly complete: boolean | null
            }
            readonly bestBidIsk: {
              readonly value: string | null
              readonly nullReason: string | null
              readonly observedDays: number | null
              readonly windowDays: number | null
              readonly complete: boolean | null
            }
            readonly bestAskIsk: {
              readonly value: string | null
              readonly nullReason: string | null
              readonly observedDays: number | null
              readonly windowDays: number | null
              readonly complete: boolean | null
            }
            readonly spreadIsk: {
              readonly value: string | null
              readonly nullReason: string | null
              readonly observedDays: number | null
              readonly windowDays: number | null
              readonly complete: boolean | null
            }
            readonly spreadPercent: {
              readonly value: string | null
              readonly nullReason: string | null
              readonly observedDays: number | null
              readonly windowDays: number | null
              readonly complete: boolean | null
            }
            readonly sellDepth: {
              readonly value: string | null
              readonly nullReason: string | null
              readonly observedDays: number | null
              readonly windowDays: number | null
              readonly complete: boolean | null
            }
            readonly sellDepth5Percent: {
              readonly value: string | null
              readonly nullReason: string | null
              readonly observedDays: number | null
              readonly windowDays: number | null
              readonly complete: boolean | null
            }
            readonly sellDepth10Percent: {
              readonly value: string | null
              readonly nullReason: string | null
              readonly observedDays: number | null
              readonly windowDays: number | null
              readonly complete: boolean | null
            }
            readonly daysSupply: {
              readonly value: string | null
              readonly nullReason: string | null
              readonly observedDays: number | null
              readonly windowDays: number | null
              readonly complete: boolean | null
            }
            readonly daysSupply10Percent: {
              readonly value: string | null
              readonly nullReason: string | null
              readonly observedDays: number | null
              readonly windowDays: number | null
              readonly complete: boolean | null
            }
          }
        }>
      } | null
    }
  } | null
}

export type MarketWidgetBookQueryVariables = Exact<{
  profileId: string
  typeId: string
}>

export type MarketWidgetBookQuery = {
  readonly market: {
    readonly book: {
      readonly profileId: string
      readonly typeId: string
      readonly profileRevision: string
      readonly status: string
      readonly observation: {
        readonly observationId: string
        readonly profileId: string
        readonly regionId: string
        readonly typeId: string
        readonly observedAt: string
        readonly validatedAt: string
        readonly freshUntil: string
        readonly expectedPages: number
        readonly totalBookOrders: string
      } | null
      readonly summary: {
        readonly observationId: string
        readonly profileId: string
        readonly typeId: string
        readonly observedAt: string
        readonly validatedAt: string
        readonly bestAskIsk: string | null
        readonly bestBidIsk: string | null
        readonly spreadIsk: string | null
        readonly spreadPercent: string | null
        readonly sellUnits5Percent: string
        readonly buyUnits5Percent: string
        readonly nullReason: string | null
      } | null
    } | null
  } | null
}

export type MarketWidgetOrdersQueryVariables = Exact<{
  profileId: string
  typeId: string
  observationId: string
  first: number
}>

export type MarketWidgetOrdersQuery = {
  readonly market: {
    readonly sell: {
      readonly observationId: string
      readonly profileRevision: string
      readonly hasMore: boolean
      readonly nextCursor: string | null
      readonly labelsComplete: boolean
      readonly observation: {
        readonly observationId: string
        readonly profileId: string
        readonly regionId: string
        readonly typeId: string
        readonly observedAt: string
        readonly validatedAt: string
        readonly freshUntil: string
        readonly expectedPages: number
        readonly totalBookOrders: string
      }
      readonly rows: ReadonlyArray<{
        readonly orderId: string
        readonly side: MarketOrderSide
        readonly price: string
        readonly volumeRemain: string
        readonly locationId: string
        readonly solarSystemId: string | null
        readonly locationName: string | null
        readonly solarSystemSecurityStatus: number | null
        readonly issuedAt: string
        readonly durationDays: number
        readonly expiryAt: string
        readonly minimumVolume: string
        readonly range: string
      }>
    } | null
    readonly buy: {
      readonly observationId: string
      readonly profileRevision: string
      readonly hasMore: boolean
      readonly nextCursor: string | null
      readonly labelsComplete: boolean
      readonly observation: {
        readonly observationId: string
        readonly profileId: string
        readonly regionId: string
        readonly typeId: string
        readonly observedAt: string
        readonly validatedAt: string
        readonly freshUntil: string
        readonly expectedPages: number
        readonly totalBookOrders: string
      }
      readonly rows: ReadonlyArray<{
        readonly orderId: string
        readonly side: MarketOrderSide
        readonly price: string
        readonly volumeRemain: string
        readonly locationId: string
        readonly solarSystemId: string | null
        readonly locationName: string | null
        readonly solarSystemSecurityStatus: number | null
        readonly issuedAt: string
        readonly durationDays: number
        readonly expiryAt: string
        readonly minimumVolume: string
        readonly range: string
      }>
    } | null
  } | null
}

export type MarketWidgetItemQueryVariables = Exact<{
  profileId: string
  typeId: string
}>

export type MarketWidgetItemQuery = {
  readonly market: {
    readonly intelligenceItem: {
      readonly status: string
      readonly generation: {
        readonly generationId: string
        readonly profileRevision: string
        readonly policyRevision: string
        readonly formulaVersion: number
        readonly anchorDate: string
        readonly bookScope: string
        readonly historyScope: string
        readonly publishedAt: string
        readonly expiresAt: string | null
        readonly catalogueRevision: {
          readonly buildNumber: string
          readonly ingestVersion: number
          readonly ingestedAt: string
        }
      } | null
      readonly row: {
        readonly name: string
        readonly metrics: {
          readonly baselineWeekIsk: {
            readonly value: string | null
            readonly nullReason: string | null
            readonly observedDays: number | null
            readonly windowDays: number | null
            readonly complete: boolean | null
          }
          readonly baselineMonthIsk: {
            readonly value: string | null
            readonly nullReason: string | null
            readonly observedDays: number | null
            readonly windowDays: number | null
            readonly complete: boolean | null
          }
          readonly baselineYearIsk: {
            readonly value: string | null
            readonly nullReason: string | null
            readonly observedDays: number | null
            readonly windowDays: number | null
            readonly complete: boolean | null
          }
          readonly bestAskIsk: {
            readonly value: string | null
            readonly nullReason: string | null
            readonly observedDays: number | null
            readonly windowDays: number | null
            readonly complete: boolean | null
          }
          readonly bestBidIsk: {
            readonly value: string | null
            readonly nullReason: string | null
            readonly observedDays: number | null
            readonly windowDays: number | null
            readonly complete: boolean | null
          }
        }
      } | null
    } | null
    readonly history: {
      readonly profileId: string
      readonly typeId: string
      readonly days: ReadonlyArray<{
        readonly date: string
        readonly averageIsk: string
        readonly highIsk: string
        readonly lowIsk: string
        readonly volume: string
        readonly orderCount: string
      }>
    } | null
    readonly referencePrices: {
      readonly rows: ReadonlyArray<{
        readonly typeId: string
        readonly adjustedPriceIsk: string | null
        readonly averagePriceIsk: string | null
        readonly sourceHour: string
        readonly validatedAt: string
      }>
    } | null
  } | null
}

export type MarketWidgetPreviewQueryVariables = Exact<{
  input: MarketIntelligenceInput
}>

export type MarketWidgetPreviewQuery = {
  readonly market: {
    readonly intelligence: {
      readonly total: number
      readonly omittedNullSortCount: number
      readonly generation: {
        readonly generationId: string
        readonly profileRevision: string
        readonly policyRevision: string
        readonly formulaVersion: number
        readonly anchorDate: string
        readonly bookScope: string
        readonly historyScope: string
        readonly publishedAt: string
        readonly expiresAt: string | null
        readonly catalogueRevision: {
          readonly buildNumber: string
          readonly ingestVersion: number
          readonly ingestedAt: string
        }
      }
      readonly rows: ReadonlyArray<{
        readonly typeId: string
        readonly name: string
        readonly metrics: {
          readonly bestAskIsk: {
            readonly value: string | null
            readonly nullReason: string | null
            readonly observedDays: number | null
            readonly windowDays: number | null
            readonly complete: boolean | null
          }
          readonly averageDailyValueIsk: {
            readonly value: string | null
            readonly nullReason: string | null
            readonly observedDays: number | null
            readonly windowDays: number | null
            readonly complete: boolean | null
          }
          readonly averageDailyOrders: {
            readonly value: string | null
            readonly nullReason: string | null
            readonly observedDays: number | null
            readonly windowDays: number | null
            readonly complete: boolean | null
          }
        }
      }>
    } | null
  } | null
}

export type MarketWidgetDefinitionsQueryVariables = Exact<{ [key: string]: never }>

export type MarketWidgetDefinitionsQuery = {
  readonly market: {
    readonly intelligenceMetricDefinitions: ReadonlyArray<{
      readonly id: MarketIntelligenceSort
      readonly formula: string
      readonly unit: string
    }>
  } | null
}

// SAFETY: schema validation and code generation derive this document and its result/variables from the same operation.
export const MarketBookDocument =
  'fragment MarketObservationFields on MarketObservation {\n  observationId\n  profileId\n  regionId\n  typeId\n  observedAt\n  validatedAt\n  freshUntil\n  expectedPages\n  totalBookOrders\n}\n\nquery MarketBook($profileId: UUID!, $typeId: EveId!) {\n  market {\n    book(profileId: $profileId, typeId: $typeId) {\n      profileId\n      profileRevision\n      typeId\n      status\n      collectionStatus\n      replacement {\n        status\n        attemptedAt\n      }\n      observation {\n        ...MarketObservationFields\n      }\n    }\n  }\n}' as string &
    GraphQLDocument<MarketBookQuery, MarketBookQueryVariables>
// SAFETY: schema validation and code generation derive this document and its result/variables from the same operation.
export const MarketHistoryDocument =
  'query MarketHistory($profileId: UUID!, $typeId: EveId!) {\n  market {\n    history(profileId: $profileId, typeId: $typeId) {\n      profileId\n      profileRevision\n      regionId\n      typeId\n      status\n      freshness\n      validatedAt\n      freshUntil\n      days {\n        date\n        averageIsk\n        highIsk\n        lowIsk\n        volume\n        orderCount\n      }\n    }\n  }\n}' as string &
    GraphQLDocument<MarketHistoryQuery, MarketHistoryQueryVariables>
// SAFETY: schema validation and code generation derive this document and its result/variables from the same operation.
export const MarketInitialOrdersDocument =
  'fragment MarketObservationFields on MarketObservation {\n  observationId\n  profileId\n  regionId\n  typeId\n  observedAt\n  validatedAt\n  freshUntil\n  expectedPages\n  totalBookOrders\n}\n\nfragment MarketOrderPageFields on MarketOrderPage {\n  observationId\n  profileRevision\n  observation {\n    ...MarketObservationFields\n  }\n  hasMore\n  nextCursor\n  labelsComplete\n  rows {\n    orderId\n    side\n    price\n    volumeRemain\n    locationId\n    solarSystemId\n    locationName\n    solarSystemSecurityStatus\n    issuedAt\n    durationDays\n    expiryAt\n    minimumVolume\n    range\n  }\n}\n\nquery MarketInitialOrders($profileId: UUID!, $typeId: EveId!, $observationId: UUID!) {\n  market {\n    sellers: orders(\n      profileId: $profileId\n      typeId: $typeId\n      observationId: $observationId\n      side: sell\n      first: 100\n    ) {\n      ...MarketOrderPageFields\n    }\n    buyers: orders(\n      profileId: $profileId\n      typeId: $typeId\n      observationId: $observationId\n      side: buy\n      first: 100\n    ) {\n      ...MarketOrderPageFields\n    }\n  }\n}' as string &
    GraphQLDocument<MarketInitialOrdersQuery, MarketInitialOrdersQueryVariables>
// SAFETY: schema validation and code generation derive this document and its result/variables from the same operation.
export const MarketItemDocument =
  'query MarketItem($revision: String!, $typeId: EveId!) {\n  market {\n    catalogueType(revision: $revision, typeId: $typeId) {\n      revision\n      item {\n        id\n        groupId\n        name\n      }\n    }\n  }\n}' as string &
    GraphQLDocument<MarketItemQuery, MarketItemQueryVariables>
// SAFETY: schema validation and code generation derive this document and its result/variables from the same operation.
export const MarketMineralHistoryPairDocument =
  'fragment MarketMineralHistoryFields on MarketIntelligenceHistoryRange {\n  profileId\n  profileRevision\n  regionId\n  typeId\n  from\n  through\n  retainedEvidence\n  source {\n    state\n    validatedAt\n    freshUntil\n  }\n  days {\n    date\n    volume\n  }\n}\n\nquery MarketMineralHistoryPair($profileId: UUID!, $firstTypeId: EveId!, $secondTypeId: EveId!, $from: UTCDate!, $through: UTCDate!) {\n  market {\n    first: historyRange(\n      profileId: $profileId\n      typeId: $firstTypeId\n      from: $from\n      through: $through\n    ) {\n      ...MarketMineralHistoryFields\n    }\n    second: historyRange(\n      profileId: $profileId\n      typeId: $secondTypeId\n      from: $from\n      through: $through\n    ) {\n      ...MarketMineralHistoryFields\n    }\n  }\n}' as string &
    GraphQLDocument<MarketMineralHistoryPairQuery, MarketMineralHistoryPairQueryVariables>
// SAFETY: schema validation and code generation derive this document and its result/variables from the same operation.
export const MarketOrderContinuationDocument =
  'fragment MarketObservationFields on MarketObservation {\n  observationId\n  profileId\n  regionId\n  typeId\n  observedAt\n  validatedAt\n  freshUntil\n  expectedPages\n  totalBookOrders\n}\n\nfragment MarketOrderPageFields on MarketOrderPage {\n  observationId\n  profileRevision\n  observation {\n    ...MarketObservationFields\n  }\n  hasMore\n  nextCursor\n  labelsComplete\n  rows {\n    orderId\n    side\n    price\n    volumeRemain\n    locationId\n    solarSystemId\n    locationName\n    solarSystemSecurityStatus\n    issuedAt\n    durationDays\n    expiryAt\n    minimumVolume\n    range\n  }\n}\n\nquery MarketOrderContinuation($profileId: UUID!, $typeId: EveId!, $observationId: UUID!, $side: MarketOrderSide!, $after: String!) {\n  market {\n    orders(\n      profileId: $profileId\n      typeId: $typeId\n      observationId: $observationId\n      side: $side\n      first: 100\n      after: $after\n    ) {\n      ...MarketOrderPageFields\n    }\n  }\n}' as string &
    GraphQLDocument<MarketOrderContinuationQuery, MarketOrderContinuationQueryVariables>
// SAFETY: schema validation and code generation derive this document and its result/variables from the same operation.
export const MarketPriceMoversDocument =
  'fragment MarketIntelligenceGenerationFields on MarketIntelligenceGeneration {\n  generationId\n  profileRevision\n  policyRevision\n  catalogueRevision {\n    buildNumber\n    ingestVersion\n    ingestedAt\n  }\n  formulaVersion\n  anchorDate\n  bookScope\n  historyScope\n  publishedAt\n  expiresAt\n}\n\nfragment MarketIntelligenceMetricFields on MarketIntelligenceMetric {\n  value\n  nullReason\n  observedDays\n  windowDays\n  complete\n}\n\nquery MarketPriceMovers($profileId: UUID!, $after: String) {\n  market {\n    intelligence(\n      input: {profileId: $profileId, sort: weekPriceChangePercent, first: 25, after: $after}\n    ) {\n      generation {\n        ...MarketIntelligenceGenerationFields\n      }\n      total\n      omittedNullSortCount\n      nextCursor\n      rows {\n        typeId\n        name\n        historySource {\n          validatedAt\n          freshUntil\n        }\n        metrics {\n          weekPriceChangePercent {\n            ...MarketIntelligenceMetricFields\n          }\n        }\n      }\n    }\n  }\n}' as string &
    GraphQLDocument<MarketPriceMoversQuery, MarketPriceMoversQueryVariables>
// SAFETY: schema validation and code generation derive this document and its result/variables from the same operation.
export const MarketProfilesDocument =
  'query MarketProfiles {\n  market {\n    profiles {\n      profileId\n      revision\n      regionId\n      marketScope\n      mode\n      stationIds\n      watchedTypeIds\n    }\n  }\n}' as string &
    GraphQLDocument<MarketProfilesQuery, MarketProfilesQueryVariables>
// SAFETY: schema validation and code generation derive this document and its result/variables from the same operation.
export const MarketSupplyDocument =
  'fragment MarketIntelligenceGenerationFields on MarketIntelligenceGeneration {\n  generationId\n  profileRevision\n  policyRevision\n  catalogueRevision {\n    buildNumber\n    ingestVersion\n    ingestedAt\n  }\n  formulaVersion\n  anchorDate\n  bookScope\n  historyScope\n  publishedAt\n  expiresAt\n}\n\nfragment MarketIntelligenceMetricFields on MarketIntelligenceMetric {\n  value\n  nullReason\n  observedDays\n  windowDays\n  complete\n}\n\nquery MarketSupply($profileId: UUID!, $after: String) {\n  market {\n    intelligence(\n      input: {profileId: $profileId, sort: daysSupply10Percent, direction: ASC, first: 25, after: $after}\n    ) {\n      generation {\n        ...MarketIntelligenceGenerationFields\n      }\n      total\n      omittedNullSortCount\n      nextCursor\n      rows {\n        typeId\n        name\n        historySource {\n          validatedAt\n          freshUntil\n        }\n        bookSource {\n          observationId\n          validatedAt\n          freshUntil\n        }\n        metrics {\n          daysSupply10Percent {\n            ...MarketIntelligenceMetricFields\n          }\n        }\n      }\n    }\n  }\n}' as string &
    GraphQLDocument<MarketSupplyQuery, MarketSupplyQueryVariables>
// SAFETY: schema validation and code generation derive this document and its result/variables from the same operation.
export const MarketTradedValueDocument =
  'fragment MarketIntelligenceGenerationFields on MarketIntelligenceGeneration {\n  generationId\n  profileRevision\n  policyRevision\n  catalogueRevision {\n    buildNumber\n    ingestVersion\n    ingestedAt\n  }\n  formulaVersion\n  anchorDate\n  bookScope\n  historyScope\n  publishedAt\n  expiresAt\n}\n\nfragment MarketIntelligenceMetricFields on MarketIntelligenceMetric {\n  value\n  nullReason\n  observedDays\n  windowDays\n  complete\n}\n\nquery MarketTradedValue($profileId: UUID!, $after: String) {\n  market {\n    intelligence(\n      input: {profileId: $profileId, sort: anchorTradedValueIsk, first: 25, after: $after}\n    ) {\n      generation {\n        ...MarketIntelligenceGenerationFields\n      }\n      total\n      omittedNullSortCount\n      nextCursor\n      rows {\n        typeId\n        name\n        historySource {\n          validatedAt\n          freshUntil\n        }\n        metrics {\n          anchorTradedValueIsk {\n            ...MarketIntelligenceMetricFields\n          }\n        }\n      }\n    }\n  }\n}' as string &
    GraphQLDocument<MarketTradedValueQuery, MarketTradedValueQueryVariables>
// SAFETY: schema validation and code generation derive this document and its result/variables from the same operation.
export const MarketUnderpricingDocument =
  'fragment MarketIntelligenceGenerationFields on MarketIntelligenceGeneration {\n  generationId\n  profileRevision\n  policyRevision\n  catalogueRevision {\n    buildNumber\n    ingestVersion\n    ingestedAt\n  }\n  formulaVersion\n  anchorDate\n  bookScope\n  historyScope\n  publishedAt\n  expiresAt\n}\n\nfragment MarketIntelligenceMetricFields on MarketIntelligenceMetric {\n  value\n  nullReason\n  observedDays\n  windowDays\n  complete\n}\n\nquery MarketUnderpricing($profileId: UUID!, $after: String) {\n  market {\n    intelligence(\n      input: {profileId: $profileId, sort: underpriceMonthPercent, direction: ASC, first: 25, after: $after}\n    ) {\n      generation {\n        ...MarketIntelligenceGenerationFields\n      }\n      total\n      omittedNullSortCount\n      nextCursor\n      rows {\n        typeId\n        name\n        historySource {\n          validatedAt\n          freshUntil\n        }\n        bookSource {\n          observationId\n          validatedAt\n          freshUntil\n        }\n        metrics {\n          underpriceMonthPercent {\n            ...MarketIntelligenceMetricFields\n          }\n        }\n      }\n    }\n  }\n}' as string &
    GraphQLDocument<MarketUnderpricingQuery, MarketUnderpricingQueryVariables>
// SAFETY: schema validation and code generation derive this document and its result/variables from the same operation.
export const MarketVolumeSpikesDocument =
  'fragment MarketIntelligenceGenerationFields on MarketIntelligenceGeneration {\n  generationId\n  profileRevision\n  policyRevision\n  catalogueRevision {\n    buildNumber\n    ingestVersion\n    ingestedAt\n  }\n  formulaVersion\n  anchorDate\n  bookScope\n  historyScope\n  publishedAt\n  expiresAt\n}\n\nfragment MarketIntelligenceMetricFields on MarketIntelligenceMetric {\n  value\n  nullReason\n  observedDays\n  windowDays\n  complete\n}\n\nquery MarketVolumeSpikes($profileId: UUID!, $after: String) {\n  market {\n    intelligence(\n      input: {profileId: $profileId, sort: anchorVolumeSpike, first: 25, after: $after}\n    ) {\n      generation {\n        ...MarketIntelligenceGenerationFields\n      }\n      total\n      omittedNullSortCount\n      nextCursor\n      rows {\n        typeId\n        name\n        historySource {\n          validatedAt\n          freshUntil\n        }\n        metrics {\n          anchorVolumeSpike {\n            ...MarketIntelligenceMetricFields\n          }\n        }\n      }\n    }\n  }\n}' as string &
    GraphQLDocument<MarketVolumeSpikesQuery, MarketVolumeSpikesQueryVariables>
// SAFETY: schema validation and code generation derive this document and its result/variables from the same operation.
export const MarketWidgetBookDocument =
  'fragment MarketObservationFields on MarketObservation {\n  observationId\n  profileId\n  regionId\n  typeId\n  observedAt\n  validatedAt\n  freshUntil\n  expectedPages\n  totalBookOrders\n}\n\nquery MarketWidgetBook($profileId: UUID!, $typeId: EveId!) {\n  market {\n    book(profileId: $profileId, typeId: $typeId) {\n      profileId\n      typeId\n      profileRevision\n      status\n      observation {\n        ...MarketObservationFields\n      }\n      summary {\n        observationId\n        profileId\n        typeId\n        observedAt\n        validatedAt\n        bestAskIsk\n        bestBidIsk\n        spreadIsk\n        spreadPercent\n        sellUnits5Percent\n        buyUnits5Percent\n        nullReason\n      }\n    }\n  }\n}' as string &
    GraphQLDocument<MarketWidgetBookQuery, MarketWidgetBookQueryVariables>
// SAFETY: schema validation and code generation derive this document and its result/variables from the same operation.
export const MarketWidgetDefinitionsDocument =
  'query MarketWidgetDefinitions {\n  market {\n    intelligenceMetricDefinitions {\n      id\n      formula\n      unit\n    }\n  }\n}' as string &
    GraphQLDocument<MarketWidgetDefinitionsQuery, MarketWidgetDefinitionsQueryVariables>
// SAFETY: schema validation and code generation derive this document and its result/variables from the same operation.
export const MarketWidgetItemDocument =
  'fragment MarketIntelligenceGenerationFields on MarketIntelligenceGeneration {\n  generationId\n  profileRevision\n  policyRevision\n  catalogueRevision {\n    buildNumber\n    ingestVersion\n    ingestedAt\n  }\n  formulaVersion\n  anchorDate\n  bookScope\n  historyScope\n  publishedAt\n  expiresAt\n}\n\nfragment MarketIntelligenceMetricFields on MarketIntelligenceMetric {\n  value\n  nullReason\n  observedDays\n  windowDays\n  complete\n}\n\nquery MarketWidgetItem($profileId: UUID!, $typeId: EveId!) {\n  market {\n    intelligenceItem(profileId: $profileId, typeId: $typeId) {\n      status\n      generation {\n        ...MarketIntelligenceGenerationFields\n      }\n      row {\n        name\n        metrics {\n          baselineWeekIsk {\n            ...MarketIntelligenceMetricFields\n          }\n          baselineMonthIsk {\n            ...MarketIntelligenceMetricFields\n          }\n          baselineYearIsk {\n            ...MarketIntelligenceMetricFields\n          }\n          bestAskIsk {\n            ...MarketIntelligenceMetricFields\n          }\n          bestBidIsk {\n            ...MarketIntelligenceMetricFields\n          }\n        }\n      }\n    }\n    history(profileId: $profileId, typeId: $typeId) {\n      profileId\n      typeId\n      days {\n        date\n        averageIsk\n        highIsk\n        lowIsk\n        volume\n        orderCount\n      }\n    }\n    referencePrices(typeIds: [$typeId]) {\n      rows {\n        typeId\n        adjustedPriceIsk\n        averagePriceIsk\n        sourceHour\n        validatedAt\n      }\n    }\n  }\n}' as string &
    GraphQLDocument<MarketWidgetItemQuery, MarketWidgetItemQueryVariables>
// SAFETY: schema validation and code generation derive this document and its result/variables from the same operation.
export const MarketWidgetLibraryDocument =
  'query MarketWidgetLibrary {\n  market {\n    widgetPresets {\n      presetId\n      revision\n      definition {\n        profileId\n        title\n        kind\n        enabled\n      }\n    }\n    widgetDefaultDashboard {\n      revision\n      entries\n    }\n  }\n}' as string &
    GraphQLDocument<MarketWidgetLibraryQuery, MarketWidgetLibraryQueryVariables>
// SAFETY: schema validation and code generation derive this document and its result/variables from the same operation.
export const MarketWidgetOrdersDocument =
  'fragment MarketObservationFields on MarketObservation {\n  observationId\n  profileId\n  regionId\n  typeId\n  observedAt\n  validatedAt\n  freshUntil\n  expectedPages\n  totalBookOrders\n}\n\nfragment MarketOrderPageFields on MarketOrderPage {\n  observationId\n  profileRevision\n  observation {\n    ...MarketObservationFields\n  }\n  hasMore\n  nextCursor\n  labelsComplete\n  rows {\n    orderId\n    side\n    price\n    volumeRemain\n    locationId\n    solarSystemId\n    locationName\n    solarSystemSecurityStatus\n    issuedAt\n    durationDays\n    expiryAt\n    minimumVolume\n    range\n  }\n}\n\nquery MarketWidgetOrders($profileId: UUID!, $typeId: EveId!, $observationId: UUID!, $first: Int!) {\n  market {\n    sell: orders(\n      profileId: $profileId\n      typeId: $typeId\n      observationId: $observationId\n      side: sell\n      first: $first\n    ) {\n      ...MarketOrderPageFields\n    }\n    buy: orders(\n      profileId: $profileId\n      typeId: $typeId\n      observationId: $observationId\n      side: buy\n      first: $first\n    ) {\n      ...MarketOrderPageFields\n    }\n  }\n}' as string &
    GraphQLDocument<MarketWidgetOrdersQuery, MarketWidgetOrdersQueryVariables>
// SAFETY: schema validation and code generation derive this document and its result/variables from the same operation.
export const MarketWidgetPreviewDocument =
  'fragment MarketIntelligenceGenerationFields on MarketIntelligenceGeneration {\n  generationId\n  profileRevision\n  policyRevision\n  catalogueRevision {\n    buildNumber\n    ingestVersion\n    ingestedAt\n  }\n  formulaVersion\n  anchorDate\n  bookScope\n  historyScope\n  publishedAt\n  expiresAt\n}\n\nfragment MarketIntelligenceMetricFields on MarketIntelligenceMetric {\n  value\n  nullReason\n  observedDays\n  windowDays\n  complete\n}\n\nquery MarketWidgetPreview($input: MarketIntelligenceInput!) {\n  market {\n    intelligence(input: $input) {\n      generation {\n        ...MarketIntelligenceGenerationFields\n      }\n      total\n      omittedNullSortCount\n      rows {\n        typeId\n        name\n        metrics {\n          bestAskIsk {\n            ...MarketIntelligenceMetricFields\n          }\n          averageDailyValueIsk {\n            ...MarketIntelligenceMetricFields\n          }\n          averageDailyOrders {\n            ...MarketIntelligenceMetricFields\n          }\n        }\n      }\n    }\n  }\n}' as string &
    GraphQLDocument<MarketWidgetPreviewQuery, MarketWidgetPreviewQueryVariables>
// SAFETY: schema validation and code generation derive this document and its result/variables from the same operation.
export const MarketWidgetResultDocument =
  'fragment MarketIntelligenceGenerationFields on MarketIntelligenceGeneration {\n  generationId\n  profileRevision\n  policyRevision\n  catalogueRevision {\n    buildNumber\n    ingestVersion\n    ingestedAt\n  }\n  formulaVersion\n  anchorDate\n  bookScope\n  historyScope\n  publishedAt\n  expiresAt\n}\n\nfragment MarketIntelligenceMetricFields on MarketIntelligenceMetric {\n  value\n  nullReason\n  observedDays\n  windowDays\n  complete\n}\n\nfragment MarketWidgetDefinitionFields on MarketWidgetDefinition {\n  profileId\n  title\n  kind\n  enabled\n  parameters {\n    typeId\n    rowsPerSide\n    typeIds\n    groupIds\n    first\n    minimumAverageDailyValueIsk\n    minimumAverageDailyOrders\n    minimumBaselineDays\n    includeStale\n    sort\n    direction\n    availableColumns\n    defaultColumns\n  }\n}\n\nquery MarketWidgetResult($presetId: UUID!, $generationId: UUID, $offset: Int = 0) {\n  market {\n    widgetPresetResult(presetId: $presetId, generationId: $generationId) {\n      presetId\n      status\n      currentPresetRevision\n      presetRevision\n      definition {\n        ...MarketWidgetDefinitionFields\n      }\n      generation {\n        ...MarketIntelligenceGenerationFields\n      }\n      result {\n        total\n        omittedNullSortCount\n        rowCount\n        generation {\n          ...MarketIntelligenceGenerationFields\n        }\n        rows(first: 25, offset: $offset) {\n          typeId\n          groupId\n          name\n          historySource {\n            state\n            validatedAt\n            freshUntil\n            contentRevision\n            lastAttemptAt\n            lastFailureClass\n          }\n          bookSource {\n            observationId\n            observedAt\n            validatedAt\n            freshUntil\n          }\n          metrics {\n            baselineWeekIsk {\n              ...MarketIntelligenceMetricFields\n            }\n            baselineMonthIsk {\n              ...MarketIntelligenceMetricFields\n            }\n            baselineYearIsk {\n              ...MarketIntelligenceMetricFields\n            }\n            weekPriceChangePercent {\n              ...MarketIntelligenceMetricFields\n            }\n            monthPriceChangePercent {\n              ...MarketIntelligenceMetricFields\n            }\n            quarterPriceChangePercent {\n              ...MarketIntelligenceMetricFields\n            }\n            yearPriceChangePercent {\n              ...MarketIntelligenceMetricFields\n            }\n            underpriceMonthPercent {\n              ...MarketIntelligenceMetricFields\n            }\n            underpriceYearPercent {\n              ...MarketIntelligenceMetricFields\n            }\n            anchorTradedValueIsk {\n              ...MarketIntelligenceMetricFields\n            }\n            weekTradedValueIsk {\n              ...MarketIntelligenceMetricFields\n            }\n            averageDailyValueIsk {\n              ...MarketIntelligenceMetricFields\n            }\n            averageDailyOrders {\n              ...MarketIntelligenceMetricFields\n            }\n            anchorVolumeSpike {\n              ...MarketIntelligenceMetricFields\n            }\n            weekVolumeSpike {\n              ...MarketIntelligenceMetricFields\n            }\n            bestBidIsk {\n              ...MarketIntelligenceMetricFields\n            }\n            bestAskIsk {\n              ...MarketIntelligenceMetricFields\n            }\n            spreadIsk {\n              ...MarketIntelligenceMetricFields\n            }\n            spreadPercent {\n              ...MarketIntelligenceMetricFields\n            }\n            sellDepth {\n              ...MarketIntelligenceMetricFields\n            }\n            sellDepth5Percent {\n              ...MarketIntelligenceMetricFields\n            }\n            sellDepth10Percent {\n              ...MarketIntelligenceMetricFields\n            }\n            daysSupply {\n              ...MarketIntelligenceMetricFields\n            }\n            daysSupply10Percent {\n              ...MarketIntelligenceMetricFields\n            }\n          }\n        }\n      }\n    }\n  }\n}' as string &
    GraphQLDocument<MarketWidgetResultQuery, MarketWidgetResultQueryVariables>
