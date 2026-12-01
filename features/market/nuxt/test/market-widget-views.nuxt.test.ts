import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, expect, test } from 'vitest'
import { defineComponent, h } from 'vue'
import MarketRankedWidget from '../src/runtime/app/components/MarketRankedWidget.vue'
import MarketOrderBookWidget from '../src/runtime/app/components/MarketOrderBookWidget.vue'
import MarketItemWatchWidget from '../src/runtime/app/components/MarketItemWatchWidget.vue'
import { acceptMarketWidgetBookPages } from '../src/runtime/app/market-widget-presentation'
import { defaultMarketWidgetEntry } from '../src/runtime/app/market-widget-layout'
import { widgetBook, widgetOrderPage, widgetResult, widgetPresetId } from './widget-fixtures'
const wrappers: { unmount(): void }[] = []
afterEach(() => wrappers.splice(0).forEach((wrapper) => wrapper.unmount()))
test('ranked cells retain exact values and null reasons and identify the matching fallback definition', async () => {
  const row = widgetResult.result!.rows[0]!
  const result = {
    ...widgetResult,
    currentPresetRevision: '2',
    result: {
      ...widgetResult.result!,
      rows: [
        {
          ...row,
          metrics: {
            ...row.metrics,
            bestAskIsk: { ...row.metrics.bestAskIsk, value: null, nullReason: 'no-sell-orders' },
          },
        },
      ],
    },
  }
  const wrapper = await mountSuspended(MarketRankedWidget, {
    route: false,
    props: {
      result,
      entry: {
        ...defaultMarketWidgetEntry(widgetPresetId),
        columns: ['averageDailyValueIsk', 'bestAskIsk'],
      },
    },
  })
  wrappers.push(wrapper)
  expect(wrapper.get('td[title="9,007,199,254,740,993.123456 ISK"]').text()).toBe('9.01Q')
  expect(wrapper.get('td[data-null-reason="no-sell-orders"]').text()).toContain('no-sell-orders')
  expect(wrapper.text()).toContain(
    'Showing the previous published definition: Published mineral report',
  )
})
test('book presentation uses complete depth, exact units, plain buy range, and the three-interval warning', async () => {
  const data = {
    kind: 'order-book' as const,
    result: widgetResult,
    view: acceptMarketWidgetBookPages(widgetBook, widgetOrderPage, widgetOrderPage),
  }
  const time = Date.parse(widgetBook.observation.validatedAt) + 180000
  const wrapper = await mountSuspended(MarketOrderBookWidget, {
    route: false,
    props: { data, now: time },
  })
  wrappers.push(wrapper)
  expect(wrapper.html()).toContain('270,215,977,642,229,730 units for sale')
  expect(wrapper.text()).toContain('Summary totals include the complete book')
  expect(wrapper.text()).toContain('Anywhere in this solar system')
  expect(wrapper.get('.market-book-place').text()).toBe('Jita IV')
  expect(wrapper.text()).toContain('Jita IV - Moon 4 - Caldari Navy Assembly Plant')
  expect(wrapper.text()).not.toContain('prices may have moved')
  await wrapper.setProps({ now: time + 1 })
  expect(wrapper.text()).toContain('prices may have moved')
  expect(() =>
    acceptMarketWidgetBookPages(
      widgetBook,
      { ...widgetOrderPage, observationId: 'different' },
      widgetOrderPage,
    ),
  ).toThrow('replacement')
  expect(() =>
    acceptMarketWidgetBookPages(
      { ...widgetBook, observation: null },
      widgetOrderPage,
      widgetOrderPage,
    ),
  ).toThrow('replacement')
})
test('item history keeps unknown days as gaps and shows age and references without collection state', async () => {
  const data = {
    kind: 'item-watch' as const,
    result: widgetResult,
    item: {
      intelligenceItem: null,
      history: {
        profileId: widgetBook.profileId,
        typeId: '34',
        days: [
          {
            date: '2026-10-01',
            averageIsk: '9007199254740993.123456',
            highIsk: '2',
            lowIsk: '1',
            volume: '1',
            orderCount: '1',
          },
          {
            date: '2026-10-03',
            averageIsk: '2',
            highIsk: '2',
            lowIsk: '1',
            volume: '1',
            orderCount: '1',
          },
        ],
      },
      referencePrices: {
        rows: [
          {
            typeId: '34',
            averagePriceIsk: '9007199254740993.123456',
            adjustedPriceIsk: null,
            sourceHour: '2026-10-05T00:00:00Z',
            validatedAt: '2026-10-05T00:00:00Z',
          },
        ],
      },
    },
  }
  const chart = defineComponent({
    props: ['points'],
    setup(props) {
      return () => h('output', JSON.stringify(props.points))
    },
  })
  const wrapper = await mountSuspended(MarketItemWatchWidget, {
    route: false,
    props: { data, now: Date.parse('2026-10-05T10:00:00Z') },
    global: { stubs: { MarketWidgetChart: chart } },
  })
  wrappers.push(wrapper)
  expect(wrapper.get('output').text()).toContain('"date":"2026-10-02","value":null')
  expect(wrapper.text()).toContain('older than yesterday')
  expect(wrapper.text()).toContain('9,007,199,254,740,993.123456 ISK')
  expect(wrapper.text()).not.toMatch(/uncollected|supplied|queued|collecting/)
})
test('an empty ranked result explains rows left out for a missing sort value instead of blaming thresholds', async () => {
  const result = {
    ...widgetResult,
    definition: {
      ...widgetResult.definition!,
      parameters: {
        ...widgetResult.definition!.parameters,
        sort: 'weekPriceChangePercent' as const,
      },
    },
    result: { ...widgetResult.result!, rows: [], rowCount: 0, total: 0, omittedNullSortCount: 8 },
  }
  const wrapper = await mountSuspended(MarketRankedWidget, {
    route: false,
    props: { result, entry: defaultMarketWidgetEntry(widgetPresetId) },
  })
  wrappers.push(wrapper)
  expect(wrapper.text()).toContain('8 items have no 7-date price change yet')
  expect(wrapper.text()).toContain('unknown, not zero')
  expect(wrapper.text()).not.toContain('thresholds')
})
