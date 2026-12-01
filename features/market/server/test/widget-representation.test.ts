import { describe, expect, test } from 'vitest'
import {
  assertMarketWidgetReference,
  marketWidgetDashboardEntries,
  marketWidgetDefinition,
} from '../src/widget-representation.js'

const profileId = '11111111-1111-4111-8111-111111111111'
const item = {
  kind: 'item-watch',
  title: 'Mineral',
  profileId,
  enabled: true,
  parameters: { typeId: 34 },
} as const
const ranked = {
  ...item,
  kind: 'ranked-report',
  parameters: {
    availableColumns: ['averageDailyValueIsk'],
    defaultColumns: ['averageDailyValueIsk'],
    minimumAverageDailyValueIsk: '9007199254740993.123456',
    sort: 'averageDailyValueIsk',
  },
}

describe('Market widget definitions', () => {
  test('retains exact thresholds and reuses bounded query defaults', () => {
    const result = marketWidgetDefinition.parse(ranked)
    expect(result.kind).toBe('ranked-report')
    if (result.kind !== 'ranked-report') throw new Error('Incorrect kind')
    expect(result.parameters.minimumAverageDailyValueIsk).toBe('9007199254740993.123456')
    expect(result.parameters.first).toBe(25)
  })
  test.each([
    { sort: 'not-a-metric' },
    { first: 101 },
    { typeIds: Array.from({ length: 101 }, (_, index) => index + 1) },
    { groupIds: Array.from({ length: 101 }, (_, index) => index + 1) },
    { generationId: profileId },
    { after: 'cursor' },
    { minimumAverageDailyValueIsk: '1e20' },
    { minimumAverageDailyOrders: '0.1234567' },
    { availableColumns: ['unknown'] },
    { defaultColumns: ['spreadIsk'] },
    { availableColumns: ['spreadIsk', 'spreadIsk'] },
    { minimumBaselineDays: 366 },
  ])('rejects invalid ranked parameters %o', (parameters) => {
    expect(
      marketWidgetDefinition.safeParse({
        ...ranked,
        parameters: { ...ranked.parameters, ...parameters },
      }).success,
    ).toBe(false)
  })
  test('validates profile/type references and immutable identity axes', () => {
    const definition = marketWidgetDefinition.parse(item)
    expect(() => assertMarketWidgetReference(definition, [], [34])).toThrow('Unknown')
    expect(() => assertMarketWidgetReference(definition, [{ profileId }], [])).toThrow('published')
    expect(() =>
      assertMarketWidgetReference(definition, [{ profileId }], [34], {
        ...definition,
        profileId: '22222222-2222-4222-8222-222222222222',
      }),
    ).toThrow('cannot change')
    expect(() =>
      assertMarketWidgetReference(
        definition,
        [{ profileId }],
        [34],
        marketWidgetDefinition.parse(ranked),
      ),
    ).toThrow('cannot change')
    expect(() =>
      assertMarketWidgetReference(definition, [{ profileId }], [34], definition),
    ).not.toThrow()
    expect(
      marketWidgetDefinition.safeParse({
        ...item,
        kind: 'order-book',
        parameters: { typeId: 34, rowsPerSide: 26 },
      }).success,
    ).toBe(false)
  })
  test('bounds distinct default dashboard entries', () => {
    expect(marketWidgetDashboardEntries.safeParse([profileId, profileId]).success).toBe(false)
    expect(
      marketWidgetDashboardEntries.safeParse(Array.from({ length: 25 }, () => profileId)).success,
    ).toBe(false)
    expect(marketWidgetDashboardEntries.parse([profileId])).toEqual([profileId])
  })
})
