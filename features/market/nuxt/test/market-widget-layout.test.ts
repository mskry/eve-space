import { expect, test, vi } from 'vitest'
import {
  createMarketWidgetLayoutStore,
  defaultMarketWidgetLayouts,
  parseMarketWidgetLayouts,
  reconcileMarketWidgetEntry,
  moveMarketWidgetEntry,
} from '../src/runtime/app/market-widget-layout'
import type { MarketWidgetDefinition } from '../src/runtime/app/market-widget-adapters'

const defaults = ['one', 'two']
const parse = <Value>(value: Value) => parseMarketWidgetLayouts(JSON.stringify(value))
const definition: MarketWidgetDefinition = {
  profileId: 'profile',
  title: 'Report',
  kind: 'ranked-report',
  enabled: true,
  parameters: {
    typeId: null,
    rowsPerSide: null,
    typeIds: [],
    groupIds: ['2'],
    first: 25,
    minimumAverageDailyValueIsk: '0',
    minimumAverageDailyOrders: '0',
    minimumBaselineDays: 0,
    includeStale: false,
    sort: 'bestAskIsk',
    direction: 'DESC',
    availableColumns: ['bestAskIsk'],
    defaultColumns: ['bestAskIsk'],
  },
}

test('storage access failures keep bounded session-only edits and never retry a failed write', () => {
  const storage = {
    getItem: vi.fn(() => null),
    setItem: vi.fn(() => {
      throw new Error('blocked')
    }),
  }
  const store = createMarketWidgetLayoutStore(() => storage, defaults)
  const layout = store.read()
  store.rename('Changed')
  expect(store.sessionOnly()).toBe(true)
  store.rename(layout.dashboards[0]!.name)
  expect(storage.setItem).toHaveBeenCalledTimes(1)
  expect(store.read()).toEqual(layout)
  const blocked = createMarketWidgetLayoutStore(() => {
    throw new Error('read blocked')
  }, defaults)
  expect(blocked.sessionOnly()).toBe(true)
  expect(blocked.read().dashboards[0]?.entries).toHaveLength(2)
})
test('rejects corrupt, duplicate, oversized, and unsupported layouts while upgrading version one', () => {
  expect(parseMarketWidgetLayouts('{')).toBeNull()
  const layout = defaultMarketWidgetLayouts(defaults)
  expect(parse({ ...layout, version: 99 })).toBeNull()
  expect(
    parse({ ...layout, dashboards: Array.from({ length: 9 }, () => layout.dashboards[0]) }),
  ).toBeNull()
  expect(
    parse({
      ...layout,
      dashboards: [
        {
          ...layout.dashboards[0],
          entries: Array.from({ length: 25 }, () => layout.dashboards[0]?.entries[0]),
        },
      ],
    }),
  ).toBeNull()
  expect(
    parse({
      ...layout,
      dashboards: [
        {
          ...layout.dashboards[0],
          entries: [layout.dashboards[0]?.entries[0], layout.dashboards[0]?.entries[0]],
        },
      ],
    }),
  ).toBeNull()
  expect(
    parse({
      ...layout,
      version: 1,
      dashboards: [{ id: 'default', name: 'Old', entries: ['one', 'two'] }],
    })?.dashboards[0]?.entries.map((value) => value.presetId),
  ).toEqual(defaults)
})
test('reconciles against resolved fallback definitions and keeps withdrawn IDs as placeholders', () => {
  const entry = {
    ...defaultMarketWidgetLayouts(defaults).dashboards[0]!.entries[0]!,
    resolvedRevision: '1',
    columns: ['bestBidIsk'],
    sort: 'bestBidIsk',
    groupIds: ['1', '2'],
  }
  const reconciled = reconcileMarketWidgetEntry(entry, definition, '1')
  expect(reconcileMarketWidgetEntry(reconciled, definition, '1')).toBe(reconciled)
  expect(reconcileMarketWidgetEntry(entry, definition, '2')).toMatchObject({
    columns: ['bestAskIsk'],
    sort: 'bestAskIsk',
    groupIds: ['2'],
    resolvedRevision: '2',
  })
  expect(
    createMarketWidgetLayoutStore(
      () => ({
        getItem: () => JSON.stringify(defaultMarketWidgetLayouts(['withdrawn'])),
        setItem: () => {},
      }),
      defaults,
    ).read().dashboards[0]?.entries[0]?.presetId,
  ).toBe('withdrawn')
  expect(
    moveMarketWidgetEntry(
      defaultMarketWidgetLayouts(defaults).dashboards[0]!.entries,
      'one',
      'two',
      true,
    ).map((value) => value.presetId),
  ).toEqual(['two', 'one'])
})
test('named layout operations persist the active dashboard and keep edits within storage bounds', () => {
  let saved: string | null = null
  const storage = {
    getItem: () => saved,
    setItem: (_key: string, value: string) => {
      saved = value
    },
  }
  const store = createMarketWidgetLayoutStore(() => storage, defaults)
  store.add('three')
  store.add('three')
  store.step('three', -1)
  store.resize('three', 4)
  store.display({
    ...store.active().entries.find((entry) => entry.presetId === 'three')!,
    text: 'local filter',
  })
  store.resize('three', 99)
  store.rename('Local dashboard')
  const restored = createMarketWidgetLayoutStore(() => storage, [])
  expect(restored.active()).toMatchObject({
    name: 'Local dashboard',
    entries: [
      { presetId: 'one' },
      { presetId: 'three', span: 4, text: 'local filter' },
      { presetId: 'two' },
    ],
  })
  store.createDashboard()
  store.add('four')
  store.reset(['two', 'one', 'two'])
  expect(store.active().entries.map((value) => value.presetId)).toEqual(['two', 'one'])
  store.open('default')
  store.remove('one')
  expect(store.active().entries.map((value) => value.presetId)).toEqual(['three', 'two'])
  store.deleteDashboard()
  expect(store.read().dashboards).toHaveLength(1)
  store.deleteDashboard()
  for (let index = 0; index < 30; index++) store.add(`bounded-${index}`)
  expect(store.active().entries).toHaveLength(24)
  for (let index = 0; index < 10; index++) store.createDashboard()
  expect(store.read().dashboards).toHaveLength(8)
  store.open('absent')
  expect(parseMarketWidgetLayouts(saved)).toEqual(store.read())
})
