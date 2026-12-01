import { mountSuspended, mockNuxtImport } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { computed, defineComponent, h, ref } from 'vue'
import { providePlatformIdentity } from '@eve-space/platform-module-nuxt/runtime'
import { clearQueryCache } from '../../../../tests/support/clear-query-cache'
import MarketWidgetDashboard from '../src/runtime/app/components/MarketWidgetDashboard.vue'
import {
  defaultMarketWidgetLayouts,
  marketWidgetLayoutKey,
} from '../src/runtime/app/market-widget-layout'
import { widgetPreset, widgetResult, widgetBook, widgetOrderPage } from './widget-fixtures'
const transport = vi.hoisted(() => vi.fn())
mockNuxtImport('usePlatformGraphQL', () => () => transport)
const wrappers: { unmount(): void }[] = []
const portalButton = (selector: string) => {
  const element = document.querySelector(selector)
  if (!(element instanceof HTMLElement)) throw new Error(`${selector} is not rendered`)
  return element
}
const library = () => ({
  widgetPresets: [widgetPreset],
  widgetDefaultDashboard: { revision: '1', entries: [widgetPreset.presetId] },
})
const mountDashboard = async (manage = false) => {
  const granted = ref(manage)
  const Host = defineComponent({
    setup() {
      providePlatformIdentity(() => ({
        authenticated: computed(() => granted.value),
        organizationAuthorized: computed(() => granted.value),
        organizationVersion: computed(() => 1),
        modulePermissions: computed(() => (granted.value ? ['market.manage'] : [])),
        characters: computed(() => []),
      }))
      return () => h(MarketWidgetDashboard)
    },
  })
  const wrapper = await mountSuspended(Host, {
    route: false,
    attachTo: document.body,
    global: { stubs: { MarketWidgetChart: true } },
  })
  wrappers.push(wrapper)
  return { wrapper, granted }
}
beforeEach(() => {
  clearQueryCache()
  localStorage.clear()
  transport.mockReset()
  transport.mockImplementation(async (document) => ({
    data: {
      market: document.toString().includes('query MarketWidgetLibrary')
        ? library()
        : { widgetPresetResult: widgetResult },
    },
  }))
})
afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount())
  clearQueryCache()
  vi.restoreAllMocks()
})
test('loads the configured public result once and makes no requests for local layout, columns, sort, filters, or removal', async () => {
  const { wrapper } = await mountDashboard()
  await vi.waitFor(() => expect(wrapper.html()).toContain('9,007,199,254,740,993.123456'))
  expect(transport).toHaveBeenCalledTimes(2)
  expect(wrapper.text()).not.toContain('Manage presets')
  expect(wrapper.find('[aria-label="Resize Published mineral report"]').exists()).toBe(true)
  expect(wrapper.find('[aria-label="Move Published mineral report"]').exists()).toBe(true)
  expect(wrapper.find('[aria-label="Remove Published mineral report"]').exists()).toBe(false)
  await wrapper
    .get('[aria-label="Resize Published mineral report"]')
    .trigger('keydown', { key: 'ArrowRight', altKey: true, shiftKey: true })
  expect(
    JSON.parse(localStorage.getItem(marketWidgetLayoutKey)!).dashboards[0].entries[0].span,
  ).toBe(3)
  await wrapper.get('input[type="search"]').setValue('none')
  await vi.waitFor(() => expect(wrapper.text()).toContain('None of the 1 loaded rows match'))
  await wrapper
    .findAll('button')
    .find((button) => button.text().startsWith('Avg daily value'))!
    .trigger('click')
  await wrapper.get('[aria-label="Display options for Published mineral report"]').trigger('click')
  await vi.waitFor(() => portalButton('[aria-label="Show Best ask"]'))
  portalButton('[aria-label="Show Best ask"]').click()
  await wrapper
    .findAll('button')
    .find((button) => button.text() === 'Edit dashboard')!
    .trigger('click')
  await wrapper.get('[aria-label="Remove Published mineral report"]').trigger('click')
  expect(transport).toHaveBeenCalledTimes(2)
  expect(
    transport.mock.calls.every(
      ([, variables]) => !JSON.stringify(variables).match(/span|columns|sort|groupIds|text/),
    ),
  ).toBe(true)
})
test('loads all 100 configured rows using generation-pinned pages before rendering', async () => {
  const rows = Array.from({ length: 100 }, (_, index) => ({
    ...widgetResult.result!.rows[0]!,
    typeId: String(index + 1),
    name: `Published item ${index + 1}`,
  }))
  transport.mockImplementation(async (document, variables) => ({
    data: {
      market: document.toString().includes('query MarketWidgetLibrary')
        ? library()
        : {
            widgetPresetResult: {
              ...widgetResult,
              definition: {
                ...widgetResult.definition!,
                parameters: { ...widgetResult.definition!.parameters, first: 100 },
              },
              result: {
                ...widgetResult.result!,
                total: 500,
                rowCount: 100,
                rows: rows.slice(variables.offset ?? 0, (variables.offset ?? 0) + 25),
              },
            },
          },
    },
  }))
  const { wrapper } = await mountDashboard()
  await vi.waitFor(() => expect(wrapper.text()).toContain('of 500 matching'))
  expect(wrapper.text()).toContain('100 shown · filtering the 100 rows this preset loads')
  expect(wrapper.get('tbody').findAll('tr')).toHaveLength(100)
  const pages = transport.mock.calls.filter(([document]) =>
    document.toString().includes('query MarketWidgetResult'),
  )
  expect(pages.map(([, variables]) => variables.offset ?? 0)).toEqual([0, 25, 50, 75])
  expect(
    pages
      .slice(1)
      .every(([, variables]) => variables.generationId === widgetResult.generation!.generationId),
  ).toBe(true)
})

test.each(['generation', 'revision', 'short-page', 'failure'])(
  'retains the complete view when replacement paging has a %s mismatch',
  async (mismatch) => {
    const { wrapper } = await mountDashboard()
    await vi.waitFor(() => expect(wrapper.text()).toContain('Tritanium'))
    const generation = {
      ...widgetResult.generation!,
      generationId: '00000000-0000-4000-8000-000000000102',
    }
    const rows = Array.from({ length: 50 }, (_, index) => ({
      ...widgetResult.result!.rows[0]!,
      typeId: String(index + 1),
      name: `Replacement item ${index + 1}`,
    }))
    transport.mockImplementation(async (document, variables) => {
      if (document.toString().includes('query MarketWidgetLibrary'))
        return { data: { market: library() } }
      const offset = variables.offset ?? 0
      if (offset && mismatch === 'failure') throw new Error('Page unavailable')
      const result = {
        ...widgetResult,
        generation,
        definition: {
          ...widgetResult.definition!,
          parameters: { ...widgetResult.definition!.parameters, first: 50 },
        },
        result: {
          ...widgetResult.result!,
          generation,
          rowCount: 50,
          rows: rows.slice(offset, offset + 25),
        },
      }
      if (offset && mismatch === 'generation') result.generation = widgetResult.generation!
      if (offset && mismatch === 'revision') result.presetRevision = '2'
      if (offset && mismatch === 'short-page') result.result.rows.pop()
      return { data: { market: { widgetPresetResult: result } } }
    })
    await wrapper
      .findAll('button')
      .find((button) => button.text() === 'Refresh published data')!
      .trigger('click')
    await vi.waitFor(() =>
      expect(transport.mock.calls.filter(([, variables]) => variables.offset === 25)).toHaveLength(
        1,
      ),
    )
    await vi.waitFor(() =>
      expect(wrapper.text()).toContain('Refresh failed. The last complete view is retained.'),
    )
    expect(wrapper.text()).toContain('Tritanium')
    expect(wrapper.text()).not.toContain('Replacement item')
    expect(wrapper.text()).not.toContain('Show latest')
  },
)

test('permission revocation hides manager controls and withdrawal replaces cached results with a placeholder', async () => {
  const { wrapper, granted } = await mountDashboard(true)
  await vi.waitFor(() => expect(wrapper.text()).toContain('Tritanium'))
  expect(wrapper.text()).toContain('Manage presets and data health')
  granted.value = false
  await vi.waitFor(() => expect(wrapper.text()).not.toContain('Manage presets'))
  transport.mockImplementation(async (document) => ({
    data: {
      market: document.toString().includes('query MarketWidgetLibrary')
        ? { widgetPresets: [], widgetDefaultDashboard: { revision: '2', entries: [] } }
        : { widgetPresetResult: widgetResult },
    },
  }))
  await wrapper
    .findAll('button')
    .find((button) => button.text() === 'Refresh published data')!
    .trigger('click')
  await vi.waitFor(() => expect(wrapper.text()).toContain('This preset has been withdrawn'))
  expect(wrapper.text()).not.toContain('Tritanium')
})
test('a newer generation replaces all rows only after acceptance and a pending refresh retains the complete view', async () => {
  const { wrapper } = await mountDashboard()
  await vi.waitFor(() => expect(wrapper.text()).toContain('Tritanium'))
  const generation = {
    ...widgetResult.generation!,
    generationId: '00000000-0000-4000-8000-000000000102',
  }
  const replacement = {
    ...widgetResult,
    generation,
    result: {
      ...widgetResult.result!,
      generation,
      rows: widgetResult.result!.rows.map((row) =>
        Object.assign({}, row, { name: 'Replacement rows' }),
      ),
    },
  }
  transport.mockImplementation(async (document) => ({
    data: {
      market: document.toString().includes('query MarketWidgetLibrary')
        ? library()
        : { widgetPresetResult: replacement },
    },
  }))
  await wrapper
    .findAll('button')
    .find((button) => button.text() === 'Refresh published data')!
    .trigger('click')
  await vi.waitFor(() => expect(wrapper.text()).toContain('Show latest'))
  expect(wrapper.text()).toContain('Tritanium')
  expect(wrapper.text()).not.toContain('Replacement rows')
  await wrapper
    .findAll('button')
    .find((button) => button.text().includes('Show latest'))!
    .trigger('click')
  expect(wrapper.text()).toContain('Replacement rows')
  expect(wrapper.text()).not.toContain('Tritanium')
  transport.mockImplementation(async (document) => ({
    data: {
      market: document.toString().includes('query MarketWidgetLibrary')
        ? library()
        : {
            widgetPresetResult: {
              ...replacement,
              status: 'pending',
              result: null,
              generation: null,
            },
          },
    },
  }))
  await wrapper
    .findAll('button')
    .find((button) => button.text() === 'Refresh published data')!
    .trigger('click')
  await vi.waitFor(() => expect(transport).toHaveBeenCalledTimes(6))
  expect(wrapper.text()).toContain('Replacement rows')
  expect(wrapper.text()).not.toContain('Show latest')
})
test('a library revision preserves the resolved definition and rows until a complete replacement is accepted', async () => {
  const { wrapper } = await mountDashboard()
  await vi.waitFor(() => expect(wrapper.text()).toContain('Tritanium'))
  const definition = { ...widgetPreset.definition, title: 'Changed published definition' }
  const replacement = {
    ...widgetResult,
    currentPresetRevision: '2',
    presetRevision: '2',
    definition,
    result: {
      ...widgetResult.result!,
      rows: widgetResult.result!.rows.map((row) =>
        Object.assign({}, row, { name: 'Changed definition rows' }),
      ),
    },
  }
  transport.mockImplementation(async (document) => ({
    data: {
      market: document.toString().includes('query MarketWidgetLibrary')
        ? { ...library(), widgetPresets: [{ ...widgetPreset, revision: '2', definition }] }
        : { widgetPresetResult: replacement },
    },
  }))
  await wrapper
    .findAll('button')
    .find((button) => button.text() === 'Refresh published data')!
    .trigger('click')
  await vi.waitFor(() => expect(wrapper.text()).toContain('Show latest'))
  expect(wrapper.text()).toContain('Tritanium')
  expect(wrapper.text()).toContain('Published definition: Published mineral report')
  expect(wrapper.text()).not.toContain('Changed definition rows')
  expect(transport).toHaveBeenCalledTimes(4)
  await wrapper
    .findAll('button')
    .find((button) => button.text().includes('Show latest'))!
    .trigger('click')
  expect(wrapper.text()).toContain('Changed definition rows')
  expect(wrapper.text()).not.toContain('Tritanium')
  expect(wrapper.text()).not.toContain('Published definition: Published mineral report')
})
test('item source changes at the same preset revision are offered as a complete replacement', async () => {
  const definition = {
    ...widgetPreset.definition,
    kind: 'item-watch',
    parameters: { ...widgetPreset.definition.parameters, typeId: '34' },
  }
  let price = '100.00'
  transport.mockImplementation(async (document) => ({
    data: {
      market: document.toString().includes('query MarketWidgetLibrary')
        ? { ...library(), widgetPresets: [{ ...widgetPreset, definition }] }
        : document.toString().includes('query MarketWidgetItem')
          ? {
              intelligenceItem: null,
              history: null,
              referencePrices: {
                rows: [
                  {
                    typeId: '34',
                    averagePriceIsk: price,
                    adjustedPriceIsk: null,
                    sourceHour: '2026-10-05T00:00:00Z',
                    validatedAt: '2026-10-05T00:00:00Z',
                  },
                ],
              },
            }
          : { widgetPresetResult: { ...widgetResult, definition } },
    },
  }))
  const { wrapper } = await mountDashboard()
  await vi.waitFor(() => expect(wrapper.text()).toContain('100.00 ISK'))
  price = '200.00'
  await wrapper
    .findAll('button')
    .find((button) => button.text() === 'Refresh published data')!
    .trigger('click')
  await vi.waitFor(() => expect(wrapper.text()).toContain('Show latest'))
  expect(wrapper.text()).toContain('100.00 ISK')
  expect(wrapper.text()).not.toContain('200.00 ISK')
  await wrapper
    .findAll('button')
    .find((button) => button.text().includes('Show latest'))!
    .trigger('click')
  expect(wrapper.text()).toContain('200.00 ISK')
  expect(wrapper.text()).not.toContain('100.00 ISK')
})

test('the first complete book appears immediately, while incomplete and failed replacements retain it', async () => {
  const definition = {
    ...widgetPreset.definition,
    kind: 'order-book',
    parameters: { ...widgetPreset.definition.parameters, typeId: '34', rowsPerSide: 25 },
  }
  let mode: 'missing' | 'complete' | 'mixed' | 'failed' = 'missing'
  transport.mockImplementation(async (document) => {
    const operation = document.toString()
    if (operation.includes('query MarketWidgetLibrary'))
      return {
        data: { market: { ...library(), widgetPresets: [{ ...widgetPreset, definition }] } },
      }
    if (operation.includes('query MarketWidgetBook'))
      return {
        data: {
          market: { book: mode === 'missing' ? { ...widgetBook, summary: null } : widgetBook },
        },
      }
    if (operation.includes('query MarketWidgetOrders')) {
      if (mode === 'failed') throw new Error('Read failed')
      return {
        data: {
          market: {
            sell: widgetOrderPage,
            buy:
              mode === 'mixed'
                ? { ...widgetOrderPage, observationId: 'different' }
                : widgetOrderPage,
          },
        },
      }
    }
    return { data: { market: { widgetPresetResult: { ...widgetResult, definition } } } }
  })
  const { wrapper } = await mountDashboard()
  await vi.waitFor(() => expect(wrapper.text()).toContain('not available yet'))
  const refresh = () =>
    wrapper
      .findAll('button')
      .find((button) => button.text() === 'Refresh published data')!
      .trigger('click')
  mode = 'complete'
  await refresh()
  await vi.waitFor(() => expect(wrapper.html()).toContain('270,215,977,642,229,730 units for sale'))
  expect(wrapper.text()).not.toContain('Show latest')
  for (const replacement of ['missing', 'mixed', 'failed'] as const) {
    mode = replacement
    const previous = transport.mock.calls.length
    await refresh()
    await vi.waitFor(() => expect(transport.mock.calls.length).toBeGreaterThan(previous + 2))
    expect(wrapper.html()).toContain('270,215,977,642,229,730 units for sale')
    expect(wrapper.text()).not.toContain('Show latest')
  }
})
test('withdrawal during an item read prevents an obsolete completion from restoring the withdrawn widget', async () => {
  const definition = {
    ...widgetPreset.definition,
    kind: 'item-watch',
    parameters: { ...widgetPreset.definition.parameters, typeId: '34' },
  }
  let available = true
  const completion = Promise.withResolvers<unknown>()
  transport.mockImplementation(async (document) => {
    const operation = document.toString()
    if (operation.includes('query MarketWidgetLibrary'))
      return {
        data: {
          market: {
            ...library(),
            widgetPresets: available ? [{ ...widgetPreset, definition }] : [],
          },
        },
      }
    if (operation.includes('query MarketWidgetItem')) return completion.promise
    return { data: { market: { widgetPresetResult: { ...widgetResult, definition } } } }
  })
  const { wrapper } = await mountDashboard()
  await vi.waitFor(() => expect(transport).toHaveBeenCalledTimes(3))
  available = false
  await wrapper
    .findAll('button')
    .find((button) => button.text() === 'Refresh published data')!
    .trigger('click')
  await vi.waitFor(() => expect(wrapper.text()).toContain('This preset has been withdrawn'))
  completion.resolve({
    data: {
      market: {
        intelligenceItem: null,
        history: null,
        referencePrices: {
          rows: [
            {
              typeId: '34',
              averagePriceIsk: '777.00',
              adjustedPriceIsk: null,
              sourceHour: '2026-10-05T00:00:00Z',
              validatedAt: '2026-10-05T00:00:00Z',
            },
          ],
        },
      },
    },
  })
  await new Promise((resolve) => setTimeout(resolve, 20))
  expect(wrapper.text()).toContain('This preset has been withdrawn')
  expect(wrapper.text()).not.toContain('777.00 ISK')
})

test('switching named dashboards reconciles the reused widget locally against its displayed definition', async () => {
  const defaults = defaultMarketWidgetLayouts([widgetPreset.presetId])
  localStorage.setItem(
    marketWidgetLayoutKey,
    JSON.stringify({
      ...defaults,
      dashboards: [
        ...defaults.dashboards,
        {
          id: 'other',
          name: 'Other',
          entries: [
            {
              ...defaults.dashboards[0]!.entries[0]!,
              resolvedRevision: '1',
              columns: ['unsupported'],
              sort: 'unsupported',
              groupIds: ['18'],
            },
          ],
        },
      ],
    }),
  )
  const { wrapper } = await mountDashboard()
  await vi.waitFor(() => expect(wrapper.text()).toContain('Tritanium'))
  expect(transport).toHaveBeenCalledTimes(2)
  await wrapper.get('[aria-label="Switch dashboard"]').trigger('keydown', { key: 'Enter' })
  await vi.waitFor(() => portalButton('[data-dashboard-id="other"]'))
  portalButton('[data-dashboard-id="other"]').click()
  await vi.waitFor(() => {
    const saved = JSON.parse(localStorage.getItem(marketWidgetLayoutKey)!)
    expect(saved.dashboards[1].entries[0]).toMatchObject({
      resolvedRevision: '1',
      columns: ['averageDailyValueIsk', 'bestAskIsk'],
      sort: 'averageDailyValueIsk',
      groupIds: ['18'],
    })
  })
  expect(wrapper.html()).toContain('9,007,199,254,740,993.123456')
  expect(transport).toHaveBeenCalledTimes(2)
})
