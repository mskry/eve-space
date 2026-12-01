import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import {
  formatMarketWidgetDecimal,
  compareMarketWidgetDecimal,
  marketWidgetHistoryPoints,
  marketWidgetRows,
  marketWidgetDepthPercent,
} from '../src/runtime/app/market-widget-presentation'
import { marketWidgetChartOption } from '../src/runtime/app/market-widget-chart'
import { marketCategoryName } from '../src/runtime/app/market-catalogue-queries'
import {
  adaptMarketWidgetLibrary,
  adaptMarketWidgetResult,
} from '../src/runtime/app/market-widget-adapters'
import { marketWidgetQueryOptions } from '../src/runtime/app/market-widget-query-options'
import { defaultMarketWidgetEntry } from '../src/runtime/app/market-widget-layout'
import { widgetPreset, widgetResult } from './widget-fixtures'

const catalogueGroup = (id: number, parentId: number | null, name: string) => ({
  id,
  parentId,
  name,
  iconId: null,
  directTypeCount: 0,
})

test('formats and orders decimals above 2^53 losslessly and keeps missing values last', () => {
  expect(formatMarketWidgetDecimal('9007199254740993.123456')).toBe('9,007,199,254,740,993.123456')
  expect(compareMarketWidgetDecimal('9007199254740993.1', '9007199254740993.09')).toBe(1)
  expect(compareMarketWidgetDecimal('-0.10', '-0.09')).toBe(-1)
  expect(compareMarketWidgetDecimal('1.0', '1.00')).toBe(0)
  expect(compareMarketWidgetDecimal(null, '0')).toBe(1)
  expect(marketWidgetDepthPercent('9007199254740993', '27021597764222979')).toBe(33.33)
  const entry = {
    ...defaultMarketWidgetEntry(widgetPreset.presetId),
    sort: 'averageDailyValueIsk',
    text: 'trit',
    groupIds: ['18'],
  }
  expect(marketWidgetRows(widgetResult, entry)).toHaveLength(1)
  expect(marketWidgetRows(widgetResult, { ...entry, groupIds: ['19'] })).toHaveLength(0)
})
test('ranked rows use the configured metric even when only another column is available', () => {
  const row = widgetResult.result!.rows[0]!
  const result = {
    ...widgetResult,
    definition: {
      ...widgetResult.definition!,
      parameters: { ...widgetResult.definition!.parameters, availableColumns: ['bestAskIsk'] },
    },
    result: {
      ...widgetResult.result!,
      rows: [
        {
          ...row,
          typeId: '35',
          name: 'Alpha',
          metrics: {
            ...row.metrics,
            averageDailyValueIsk: {
              ...row.metrics.averageDailyValueIsk,
              value: '9007199254740993.09',
            },
          },
        },
        {
          ...row,
          typeId: '34',
          name: 'Zulu',
          metrics: {
            ...row.metrics,
            averageDailyValueIsk: {
              ...row.metrics.averageDailyValueIsk,
              value: '9007199254740993.1',
            },
          },
        },
        {
          ...row,
          typeId: '36',
          name: 'Beta',
          metrics: {
            ...row.metrics,
            averageDailyValueIsk: { ...row.metrics.averageDailyValueIsk, value: null },
          },
        },
      ],
    },
  }
  const entry = {
    ...defaultMarketWidgetEntry(widgetPreset.presetId),
    sort: 'averageDailyValueIsk',
    direction: 'DESC' as const,
  }
  expect(marketWidgetRows(result, entry).map((value) => value.typeId)).toEqual(['34', '35', '36'])
  expect(
    marketWidgetRows(result, { ...entry, direction: 'ASC' }).map((value) => value.typeId),
  ).toEqual(['35', '34', '36'])
})
test('unknown history days are null gaps and chart tooltips retain the original string', () => {
  const points = marketWidgetHistoryPoints([
    { date: '2026-10-01', averageIsk: '9007199254740993.123456' },
    { date: '2026-10-03', averageIsk: '2' },
  ])
  expect(points[1]).toEqual({ date: '2026-10-02', value: null })
  const option = marketWidgetChartOption(points, {
    text: 'text',
    muted: 'muted',
    primary: 'blue',
    border: 'border',
    surface: 'surface',
  })
  expect(option.series[0]?.connectNulls).toBe(false)
  expect(option.series[0]?.data[1]).toBeNull()
  expect(option.tooltip.formatter([{ dataIndex: 0 }])).toContain('9007199254740993.123456')
  expect(option.tooltip.formatter([{ dataIndex: 1 }])).toContain('Unknown')
})
test('adapters reject mismatched generations and unbounded or duplicate libraries without rounding values', () => {
  expect(
    adaptMarketWidgetResult(widgetResult).result?.rows[0]?.metrics.averageDailyValueIsk.value,
  ).toBe('9007199254740993.123456')
  expect(() => adaptMarketWidgetResult({ ...widgetResult, generation: null })).toThrow(
    'immutable definition',
  )
  expect(() =>
    adaptMarketWidgetLibrary({
      widgetPresets: [widgetPreset, widgetPreset],
      widgetDefaultDashboard: { revision: '1', entries: [] },
    }),
  ).toThrow('bounds')
  expect(() =>
    adaptMarketWidgetLibrary({
      widgetPresets: [],
      widgetDefaultDashboard: { revision: '1', entries: Array(25).fill('id') },
    }),
  ).toThrow('bounds')
})
test('stored widget reads are explicitly public and include only configured identity selectors', () => {
  const options = marketWidgetQueryOptions(
    'MarketWidgetData',
    [widgetPreset.presetId, 1],
    true,
    async () => widgetResult,
  )
  expect(options.key[0]).toBe('public')
  expect(options.meta?.esiPersistence).toEqual({ kind: 'public-esi' })
  expect(JSON.stringify(options.key)).not.toMatch(/span|columns|sort|groupIds|text/)
  expect(options.retry).toBe(0)
  expect(options.refetchOnWindowFocus).toBe(false)
})

test('every persisted widget operation selects public reads whose installed grants are read-only', () => {
  const manifest = JSON.parse(
    readFileSync(new URL('../../manifest/manifest.json', import.meta.url), 'utf8'),
  )
  const reads = manifest.server.graphql[0].reads
  const operations = manifest.server.persistenceOperations
  for (const field of [
    'MarketRead.widgetPresets',
    'MarketRead.widgetDefaultDashboard',
    'MarketRead.widgetPresetResult',
    'MarketRead.book',
    'MarketBook.summary',
    'MarketRead.orders',
    'MarketRead.intelligenceItem',
    'MarketRead.history',
    'MarketRead.referencePrices',
    'MarketRead.intelligenceMetricDefinitions',
  ]) {
    const read = reads.find((entry: { field: string }) => entry.field === field)
    expect(read).toBeDefined()
    expect(read.strategy).toBe('public')
    for (const grant of read.persistenceOperations)
      expect(
        operations.find((operation: { id: string }) => operation.id === grant.operationId)?.mode,
      ).toBe('read')
  }
  expect(
    reads.find((entry: { field: string }) => entry.field === 'MarketRead.intelligence').strategy,
  ).toBe('organization-member')
})

test('market category names the deepest group shared by every selected item and group', () => {
  const groups = [
    catalogueGroup(475, null, 'Manufacture & Research'),
    catalogueGroup(533, 475, 'Materials'),
    catalogueGroup(1857, 533, 'Minerals'),
    catalogueGroup(1855, 533, 'Ice Products'),
    catalogueGroup(9, null, 'Ship Equipment'),
  ]
  const types = [
    { id: 34, groupId: 1857, name: 'Tritanium' },
    { id: 35, groupId: 1857, name: 'Pyerite' },
    { id: 16272, groupId: 1855, name: 'Heavy Water' },
    { id: 1, groupId: 9, name: 'Module' },
  ]
  expect(marketCategoryName([34, 35], [], groups, types)).toBe('Minerals')
  expect(marketCategoryName([34, 16272], [], groups, types)).toBe('Materials')
  expect(marketCategoryName([], [1857], groups, types)).toBe('Minerals')
  expect(marketCategoryName([34, 1], [], groups, types)).toBeNull()
  expect(marketCategoryName([999], [], groups, types)).toBeNull()
  expect(marketCategoryName([], [], groups, types)).toBeNull()
})
