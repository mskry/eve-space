import { mountSuspended, mockNuxtImport } from '@nuxt/test-utils/runtime'
import { computed, defineComponent, h, ref, type Component } from 'vue'
import { providePlatformIdentity } from '@eve-space/platform-module-nuxt/runtime'
import MarketWidgetManagementPage from '../src/runtime/app/pages/MarketWidgetManagementPage.vue'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import MarketWidgetPresetEditor from '../src/runtime/app/components/MarketWidgetPresetEditor.vue'
import MarketWidgetHealth from '../src/runtime/app/components/MarketWidgetHealth.vue'
import { clearQueryCache } from '../../../../tests/support/clear-query-cache'
import { useMarketWidgetManagement } from '../src/runtime/app/useMarketWidgetManagement'
import { widgetProfileId, widgetPresetId } from './widget-fixtures'
const state = vi.hoisted(() => ({
  execute: vi.fn(),
  put: vi.fn(),
  get: vi.fn(),
  health: vi.fn(),
  remove: vi.fn(),
  defaults: vi.fn(),
  catalogueRevision: vi.fn(),
  tree: vi.fn(),
  index: vi.fn(),
}))
mockNuxtImport('usePlatformGraphQL', () => () => state.execute)
mockNuxtImport('usePlatformApi', () => () => ({
  api: {
    modules: {
      market: {
        catalogue: {
          revision: { $get: state.catalogueRevision },
          body: {
            ':revision': { tree: { $get: state.tree }, 'search-index': { $get: state.index } },
          },
        },
        'widget-presets': {
          $get: state.get,
          health: { $get: state.health },
          ':presetId': { $put: state.put, $delete: state.remove },
          'default-dashboard': { $put: state.defaults },
          profiles: { ':profileId': { 'watch-list': { $put: state.put } } },
        },
      },
    },
  },
}))
const wrappers: { unmount(): void }[] = []
afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount())
  clearQueryCache()
  vi.resetAllMocks()
})
const profile = {
  profileId: widgetProfileId,
  revision: 7,
  regionId: 10000002,
  mode: 'watched-types' as const,
  stationIds: [],
  watchedTypeIds: [34],
  enabled: true,
  nextDueAt: null,
  lastFailureClass: null,
}
const health = { profile, presets: [], books: [], coverage: null, materializations: [] }
const preset = {
  presetId: widgetPresetId,
  revision: 3,
  definition: {
    profileId: widgetProfileId,
    title: 'Existing definition',
    kind: 'ranked-report' as const,
    enabled: true,
    parameters: {
      typeIds: [],
      groupIds: [],
      first: 25,
      minimumAverageDailyValueIsk: '9007199254740993.123456',
      minimumAverageDailyOrders: '0',
      minimumBaselineDays: 0,
      includeStale: true,
      sort: 'averageDailyValueIsk' as const,
      direction: 'DESC' as const,
      availableColumns: ['averageDailyValueIsk' as const],
      defaultColumns: ['averageDailyValueIsk' as const],
    },
  },
}

beforeEach(() => {
  clearQueryCache()
  state.get.mockImplementation(
    async () =>
      new Response(
        JSON.stringify({ presets: [preset], defaultDashboard: { revision: 1, entries: [] } }),
        { status: 200 },
      ),
  )
  state.health.mockImplementation(
    async () => new Response(JSON.stringify({ profiles: [health] }), { status: 200 }),
  )
  state.execute.mockResolvedValue({
    data: { market: { intelligenceMetricDefinitions: [], intelligence: null } },
  })
})
const mountManagementView = async <Props extends { allowed: boolean }>(
  component: Component,
  options: { props: Props; route: false },
) => {
  const Consumer = defineComponent({
    props: { allowed: { type: Boolean, default: true } },
    setup(host) {
      const management = useMarketWidgetManagement()
      return () =>
        h(component, {
          ...options.props,
          allowed: host.allowed && management.allowed.value,
          management,
        })
    },
  })
  const Host = defineComponent({
    props: { allowed: { type: Boolean, default: true } },
    setup(host) {
      providePlatformIdentity(() => ({
        authenticated: computed(() => host.allowed),
        organizationAuthorized: computed(() => host.allowed),
        organizationVersion: computed(() => 1),
        modulePermissions: computed(() => (host.allowed ? ['market.manage'] : [])),
        characters: computed(() => []),
      }))
      return () => h(Consumer, { allowed: host.allowed })
    },
  })
  return mountSuspended(Host, { route: false, props: { allowed: Boolean(options.props.allowed) } })
}
const catalogueGroup = (id: number, parentId: number | null, name: string) => ({
  id,
  parentId,
  name,
  iconId: null,
  directTypeCount: 0,
})
const jsonResponse = <Body>(body: Body) => new Response(JSON.stringify(body), { status: 200 })

test('manager preview uses the protected ad-hoc document and saving includes expected revision and exact decimal strings', async () => {
  state.execute.mockResolvedValue({ data: { market: { intelligence: null } } })
  state.put.mockResolvedValue(
    new Response(JSON.stringify({ outcome: 'saved', revision: 4 }), { status: 200 }),
  )
  const wrapper = await mountManagementView(MarketWidgetPresetEditor, {
    route: false,
    props: {
      allowed: true,
      preset,
      profiles: [health],
      metrics: [{ id: 'averageDailyValueIsk', formula: 'Daily value' }],
    },
  })
  wrappers.push(wrapper)
  await vi.waitFor(() => expect(state.execute).toHaveBeenCalled(), { timeout: 2000 })
  const [document, variables] = state.execute.mock.calls.at(-1)!
  expect(document.toString()).toContain('query MarketWidgetPreview')
  expect(variables.input).toMatchObject({
    profileId: widgetProfileId,
    generationId: null,
    after: null,
    minimumAverageDailyValueIsk: '9007199254740993.123456',
  })
  expect(variables.input).not.toHaveProperty('availableColumns')
  await wrapper.get('form').trigger('submit')
  expect(state.put).toHaveBeenCalledWith({
    param: { presetId: widgetPresetId },
    json: {
      expectedRevision: 3,
      definition: expect.objectContaining({
        parameters: expect.objectContaining({
          minimumAverageDailyValueIsk: '9007199254740993.123456',
        }),
      }),
    },
  })
  await vi.waitFor(() =>
    expect(wrapper.findComponent(MarketWidgetPresetEditor).emitted('saved')).toHaveLength(1),
  )
  await wrapper.setProps({ allowed: false })
  expect(wrapper.find('section[aria-label="Live ranking preview"]').exists()).toBe(false)
  state.execute.mockClear()
  state.put.mockClear()
  await wrapper.get('form').trigger('submit')
  await new Promise((resolve) => setTimeout(resolve, 350))
  expect(state.execute).not.toHaveBeenCalled()
  expect(state.put).not.toHaveBeenCalled()
  expect(wrapper.text()).toContain('Market management permission is required')
})
test.each(['uncollected', 'current', 'stale'] as const)(
  'health describes %s books, pending and failed work, and bounded watch-list updates',
  async (status) => {
    state.put.mockResolvedValue(
      new Response(JSON.stringify({ outcome: 'saved', revision: 4 }), { status: 200 }),
    )
    const work = {
      workId: 'work',
      kind: 'ranked-report' as const,
      presetId: widgetPresetId,
      presetRevision: 2,
      generationId: null,
      observationId: null,
      typeId: null,
      firstPendingAt: '2026-10-05T10:00:00Z',
      lastAttemptAt: null,
      completedAt: null,
      nextAttemptAt: '2026-10-05T10:10:00Z',
      failureCount: 0,
      lastFailureClass: null,
    }
    const wrapper = await mountManagementView(MarketWidgetHealth, {
      route: false,
      props: {
        allowed: true,
        profiles: [
          {
            ...health,
            books: [
              {
                typeId: 34,
                state: {
                  profileRevision: 7,
                  status,
                  collectionStatus: 'ready',
                  replacement: null,
                  observation: null,
                },
              },
            ],
            materializations: [
              work,
              {
                ...work,
                workId: 'failed',
                lastAttemptAt: '2026-10-05T10:01:00Z',
                failureCount: 2,
                lastFailureClass: 'persistence-failed',
              },
            ],
          },
        ],
      },
    })
    wrappers.push(wrapper)
    expect(wrapper.get(`[data-status="${status}"]`).text()).toBe(
      { uncollected: 'Not collected', current: 'Fresh', stale: 'Stale' }[status],
    )
    expect(wrapper.text()).toContain('Waiting for a published result')
    expect(wrapper.text()).toContain('Refresh failed; previous published result stays visible')
    expect(wrapper.text()).toContain('2026-10-05T10:10:00Z')
    expect(wrapper.text()).not.toMatch(/Delete profile|Configure region|Deployment administrator/)
    await wrapper
      .findAll('button')
      .find((button) => button.text() === 'Edit watch list')!
      .trigger('click')
    await wrapper.get('form').trigger('submit')
    expect(state.put).toHaveBeenCalledWith({
      param: { profileId: widgetProfileId },
      json: { watchedTypeIds: [34], expectedRevision: 7 },
    })
    await wrapper.setProps({ allowed: false })
    expect(wrapper.find('table').exists()).toBe(false)
    expect(wrapper.text()).toContain('Market management permission is required')
  },
)

test('the denied management page issues no configuration, health, or preview requests', async () => {
  const Host = defineComponent({
    setup() {
      providePlatformIdentity(() => ({
        authenticated: computed(() => true),
        organizationAuthorized: computed(() => true),
        organizationVersion: computed(() => 1),
        modulePermissions: computed(() => []),
        characters: computed(() => []),
      }))
      return () => h(MarketWidgetManagementPage)
    },
  })
  const wrapper = await mountSuspended(Host, { route: false })
  wrappers.push(wrapper)
  expect(wrapper.text()).toContain('Market management permission is required')
  expect(wrapper.find('form').exists()).toBe(false)
  expect(state.execute).not.toHaveBeenCalled()
  expect(state.put).not.toHaveBeenCalled()
})

test('an authorization denial hides retained configuration while the identity still carries the old permission', async () => {
  state.get.mockResolvedValue(
    new Response(
      JSON.stringify({ presets: [preset], defaultDashboard: { revision: 1, entries: [] } }),
      { status: 200 },
    ),
  )
  state.health.mockImplementation(
    async () => new Response(JSON.stringify({ profiles: [health] }), { status: 200 }),
  )
  const Host = defineComponent({
    setup() {
      providePlatformIdentity(() => ({
        authenticated: computed(() => true),
        organizationAuthorized: computed(() => true),
        organizationVersion: computed(() => 1),
        modulePermissions: computed(() => ['market.manage']),
        characters: computed(() => []),
      }))
      return () => h(MarketWidgetManagementPage)
    },
  })
  const wrapper = await mountSuspended(Host, { route: false })
  wrappers.push(wrapper)
  await vi.waitFor(() => expect(wrapper.text()).toContain('Existing definition'))
  await wrapper.get('form input[type="checkbox"]').setValue(true)
  await wrapper
    .findAll('button')
    .find((button) => button.text() === 'Edit')!
    .trigger('click')
  state.get.mockResolvedValue(
    new Response(JSON.stringify({ message: 'Permission revoked' }), { status: 403 }),
  )
  await wrapper
    .findAll('button')
    .find((button) => button.text() === 'Refresh health and definitions')!
    .trigger('click')
  await vi.waitFor(() =>
    expect(wrapper.text()).toContain('Market management permission is required'),
  )
  expect(wrapper.text()).not.toContain('Existing definition')
  expect(wrapper.find('form').exists()).toBe(false)
  const admission = Promise.withResolvers<Response>()
  const healthAdmission = Promise.withResolvers<Response>()
  state.get.mockReturnValue(admission.promise)
  state.health.mockReturnValue(healthAdmission.promise)
  await wrapper
    .findAll('button')
    .find((button) => button.text() === 'Recheck management access')!
    .trigger('click')
  expect(wrapper.text()).not.toContain('Existing definition')
  expect(wrapper.find('form').exists()).toBe(false)
  admission.resolve(
    new Response(
      JSON.stringify({ presets: [preset], defaultDashboard: { revision: 2, entries: [] } }),
      { status: 200 },
    ),
  )
  await new Promise((resolve) => setTimeout(resolve, 20))
  expect(wrapper.text()).not.toContain('Existing definition')
  expect(wrapper.find('form').exists()).toBe(false)
  healthAdmission.resolve(new Response(JSON.stringify({ profiles: [health] }), { status: 200 }))
  await vi.waitFor(() => expect(wrapper.text()).toContain('Existing definition'))
  expect(wrapper.find('.market-widget-preset-editor').exists()).toBe(false)
  expect(wrapper.get<HTMLInputElement>('form input[type="checkbox"]').element.checked).toBe(false)
})
const mountManagerPage = async () => {
  const granted = ref(true)
  const Host = defineComponent({
    setup() {
      providePlatformIdentity(() => ({
        authenticated: computed(() => true),
        organizationAuthorized: computed(() => true),
        organizationVersion: computed(() => 1),
        modulePermissions: computed(() => (granted.value ? ['market.manage'] : [])),
        characters: computed(() => []),
      }))
      return () => h(MarketWidgetManagementPage)
    },
  })
  const wrapper = await mountSuspended(Host, { route: false })
  wrappers.push(wrapper)
  await vi.waitFor(() => expect(wrapper.text()).toContain('Existing definition'))
  return { wrapper, granted }
}
test('overlapping access rechecks keep retained data hidden until the shared health verdict succeeds', async () => {
  const { wrapper } = await mountManagerPage()
  const button = (name: string) => wrapper.findAll('button').find((entry) => entry.text() === name)!
  state.get.mockImplementation(
    async () => new Response(JSON.stringify({ message: 'Permission revoked' }), { status: 403 }),
  )
  await button('Refresh health and definitions').trigger('click')
  await vi.waitFor(() =>
    expect(wrapper.text()).toContain('Market management permission is required'),
  )
  const configurationReads: ReturnType<typeof Promise.withResolvers<Response>>[] = []
  const healthReads: ReturnType<typeof Promise.withResolvers<Response>>[] = []
  state.get.mockImplementation((_input, options) => {
    const read = Promise.withResolvers<Response>()
    configurationReads.push(read)
    options.init.signal.addEventListener(
      'abort',
      () => read.reject(new DOMException('Aborted', 'AbortError')),
      { once: true },
    )
    return read.promise
  })
  state.health.mockImplementation((_input, options) => {
    const read = Promise.withResolvers<Response>()
    healthReads.push(read)
    options.init.signal.addEventListener(
      'abort',
      () => read.reject(new DOMException('Aborted', 'AbortError')),
      { once: true },
    )
    return read.promise
  })
  await button('Recheck management access').trigger('click')
  await vi.waitFor(() => expect(configurationReads).toHaveLength(1))
  configurationReads[0]!.resolve(
    new Response(
      JSON.stringify({ presets: [preset], defaultDashboard: { revision: 2, entries: [] } }),
      { status: 200 },
    ),
  )
  await new Promise((resolve) => setTimeout(resolve, 20))
  await button('Recheck management access').trigger('click')
  await new Promise((resolve) => setTimeout(resolve, 20))
  const retainedDataHidden =
    !wrapper.text().includes('Existing definition') && !wrapper.find('form').exists()
  for (const read of configurationReads)
    read.resolve(
      new Response(
        JSON.stringify({ presets: [preset], defaultDashboard: { revision: 2, entries: [] } }),
        { status: 200 },
      ),
    )
  for (const read of healthReads)
    read.resolve(new Response(JSON.stringify({ profiles: [health] }), { status: 200 }))
  await vi.waitFor(() => expect(wrapper.text()).toContain('Existing definition'))
  expect(retainedDataHidden).toBe(true)
  expect(configurationReads).toHaveLength(1)
  expect(healthReads).toHaveLength(1)
})
test.each(['preset', 'watch', 'default'] as const)(
  'a refreshed %s edit keeps its original revision and reports a stale outcome without refreshing again',
  async (kind) => {
    const { wrapper } = await mountManagerPage()
    const button = (name: string) =>
      wrapper.findAll('button').find((entry) => entry.text() === name)!
    if (kind === 'preset') await button('Edit').trigger('click')
    if (kind === 'watch') await button('Edit watch list').trigger('click')
    if (kind === 'default') await wrapper.get('form input[type="checkbox"]').setValue(true)
    state.get.mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            presets: [{ ...preset, revision: 4 }],
            defaultDashboard: { revision: 2, entries: [] },
          }),
          { status: 200 },
        ),
    )
    state.health.mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            profiles: [{ ...health, profile: { ...profile, revision: 8, watchedTypeIds: [35] } }],
          }),
          { status: 200 },
        ),
    )
    await button('Refresh health and definitions').trigger('click')
    await vi.waitFor(() => expect(wrapper.text()).toContain('profile revision 8'))
    const mutation = kind === 'default' ? state.defaults : state.put
    mutation.mockResolvedValue(
      new Response(JSON.stringify({ outcome: 'stale', revision: 9 }), { status: 409 }),
    )
    if (kind === 'preset') await wrapper.get('.market-widget-preset-editor').trigger('submit')
    if (kind === 'watch')
      await wrapper.get('section[aria-label="Market data health"] form').trigger('submit')
    if (kind === 'default') {
      await wrapper
        .findAll('form')
        .find((form) => form.text().includes('Publish default dashboard'))!
        .trigger('submit')
    }
    await vi.waitFor(() => expect(mutation).toHaveBeenCalled())
    const expected = {
      preset: { expectedRevision: 3, definition: expect.anything() },
      watch: { expectedRevision: 7, watchedTypeIds: [34] },
      default: { expectedRevision: 1, entries: [widgetPresetId] },
    }
    expect(mutation).toHaveBeenCalledWith(expect.objectContaining({ json: expected[kind] }))
    await vi.waitFor(() => expect(wrapper.text()).toContain('This edit is stale'))
    expect(state.get).toHaveBeenCalledTimes(2)
    expect(state.health).toHaveBeenCalledTimes(2)
  },
)
test('successful management commands refresh each affected read once and mutation denial closes retained data', async () => {
  state.put.mockImplementation(
    async () => new Response(JSON.stringify({ outcome: 'saved', revision: 4 }), { status: 200 }),
  )
  const { wrapper } = await mountManagerPage()
  const edit = () =>
    wrapper
      .findAll('button')
      .find((button) => button.text() === 'Edit')!
      .trigger('click')
  await edit()
  await wrapper.get('.market-widget-preset-editor').trigger('submit')
  await vi.waitFor(() => expect(wrapper.text()).toContain('Preset saved.'))
  expect(state.get).toHaveBeenCalledTimes(2)
  expect(state.health).toHaveBeenCalledTimes(2)
  expect(wrapper.find('.market-widget-preset-editor').exists()).toBe(false)
  await edit()
  state.put.mockResolvedValue(
    new Response(JSON.stringify({ message: 'Permission revoked' }), { status: 403 }),
  )
  await wrapper.get('.market-widget-preset-editor').trigger('submit')
  await vi.waitFor(() =>
    expect(wrapper.text()).toContain('Market management permission is required'),
  )
  expect(wrapper.text()).not.toContain('Existing definition')
  expect(wrapper.find('form').exists()).toBe(false)
  expect(state.get).toHaveBeenCalledTimes(2)
  await wrapper
    .findAll('button')
    .find((button) => button.text() === 'Recheck management access')!
    .trigger('click')
  await vi.waitFor(() => expect(wrapper.text()).toContain('Existing definition'))
})

test('management edit snapshots reject changed owners and organization versions and recover only after a successful live recheck', async () => {
  const owner = ref('owner-one')
  const version = ref(1)
  const verified = ref<'verified' | 'checking' | 'unavailable'>('verified')
  let management: ReturnType<typeof useMarketWidgetManagement>
  const Consumer = defineComponent({
    setup() {
      management = useMarketWidgetManagement()
      return () =>
        h(
          'output',
          management.allowed.value ? management.defaultEntries.value.join(',') : 'Access suspended',
        )
    },
  })
  const Host = defineComponent({
    setup() {
      providePlatformIdentity(() => ({
        privateIdentity: computed(() => ({
          ownerId: owner.value,
          status: verified.value,
          revision: '1',
        })),
        authenticated: computed(() => true),
        organizationAuthorized: computed(() => true),
        organizationVersion: computed(() => version.value),
        modulePermissions: computed(() => ['market.manage']),
        characters: computed(() => []),
      }))
      return () => h(Consumer)
    },
  })
  const wrapper = await mountSuspended(Host, { route: false })
  wrappers.push(wrapper)
  await vi.waitFor(() => expect(state.get).toHaveBeenCalledTimes(1))
  await management!.refresh()
  const oldEdit = management!.beginPresetEdit(preset)
  management!.selectDefault(widgetPresetId, true)
  verified.value = 'checking'
  await vi.waitFor(() => expect(wrapper.text()).toBe('Access suspended'))
  expect((await management!.savePreset(oldEdit, preset.definition)).status).toBe('denied')
  expect(state.put).not.toHaveBeenCalled()
  verified.value = 'verified'
  await vi.waitFor(() => expect(wrapper.text()).toBe(widgetPresetId))
  owner.value = 'owner-two'
  await vi.waitFor(() => expect(wrapper.text()).toBe(''))
  expect((await management!.savePreset(oldEdit, preset.definition)).status).toBe('denied')
  const otherEdit = management!.beginPresetEdit(preset)
  version.value = 2
  expect((await management!.savePreset(otherEdit, preset.definition)).status).toBe('denied')
  expect(state.put).not.toHaveBeenCalled()
  await management!.refresh()
  const completion = Promise.withResolvers<Response>()
  state.put.mockReturnValue(completion.promise)
  const currentEdit = management!.beginPresetEdit(preset)
  const command = management!.savePreset(currentEdit, preset.definition)
  owner.value = 'owner-three'
  completion.resolve(
    new Response(JSON.stringify({ outcome: 'saved', revision: 4 }), { status: 200 }),
  )
  expect((await command).status).toBe('denied')
  await management!.refresh()
  state.put.mockResolvedValue(new Response(JSON.stringify({ message: 'Revoked' }), { status: 403 }))
  expect(
    (await management!.savePreset(management!.beginPresetEdit(preset), preset.definition)).status,
  ).toBe('denied')
  expect(management!.allowed.value).toBe(false)
  state.get.mockImplementation(
    async () => new Response(JSON.stringify({ message: 'Unavailable' }), { status: 503 }),
  )
  await management!.refresh()
  expect(management!.allowed.value).toBe(false)
  state.get.mockImplementation(
    async () =>
      new Response(
        JSON.stringify({ presets: [preset], defaultDashboard: { revision: 3, entries: [] } }),
        { status: 200 },
      ),
  )
  await management!.refresh()
  expect(management!.allowed.value).toBe(true)
})

test('explicitly restarting a preset edit captures the refreshed revision', async () => {
  const { wrapper } = await mountManagerPage()
  const edit = () =>
    wrapper
      .findAll('button')
      .find((button) => button.text() === 'Edit')!
      .trigger('click')
  await edit()
  state.get.mockImplementation(
    async () =>
      new Response(
        JSON.stringify({
          presets: [{ ...preset, revision: 4 }],
          defaultDashboard: { revision: 1, entries: [] },
        }),
        { status: 200 },
      ),
  )
  await wrapper
    .findAll('button')
    .find((button) => button.text() === 'Refresh health and definitions')!
    .trigger('click')
  await vi.waitFor(() => expect(wrapper.text()).toContain('revision 4'))
  await edit()
  state.put.mockResolvedValue(
    new Response(JSON.stringify({ outcome: 'stale', revision: 5 }), { status: 409 }),
  )
  await wrapper.get('.market-widget-preset-editor').trigger('submit')
  await vi.waitFor(() => expect(state.put).toHaveBeenCalled())
  expect(state.put.mock.calls[0]![0].json.expectedRevision).toBe(4)
})

test('publishing a default dashboard preserves selections edited while the submitted command is pending', async () => {
  const { wrapper } = await mountManagerPage()
  const selection = () => wrapper.get<HTMLInputElement>('form input[type="checkbox"]')
  await selection().setValue(true)
  const completion = Promise.withResolvers<Response>()
  state.defaults.mockReturnValue(completion.promise)
  const form = () =>
    wrapper.findAll('form').find((value) => value.text().includes('Publish default dashboard'))!
  await form().trigger('submit')
  await vi.waitFor(() => expect(state.defaults).toHaveBeenCalledTimes(1))
  await selection().setValue(false)
  state.get.mockImplementation(
    async () =>
      new Response(
        JSON.stringify({
          presets: [preset],
          defaultDashboard: { revision: 2, entries: [widgetPresetId] },
        }),
        { status: 200 },
      ),
  )
  completion.resolve(
    new Response(JSON.stringify({ outcome: 'saved', revision: 2 }), { status: 200 }),
  )
  await vi.waitFor(() => expect(wrapper.text()).toContain('Default dashboard published.'))
  expect(selection().element.checked).toBe(false)
  state.defaults.mockResolvedValue(
    new Response(JSON.stringify({ outcome: 'stale', revision: 2 }), { status: 409 }),
  )
  await form().trigger('submit')
  await vi.waitFor(() => expect(state.defaults).toHaveBeenCalledTimes(2))
  expect(state.defaults.mock.calls[1]![0].json).toEqual({ expectedRevision: 1, entries: [] })
})

test('the live local management flag admits the screen without organization membership and invalidates edits when removed', async () => {
  const local = ref(true)
  let management!: ReturnType<typeof useMarketWidgetManagement>
  const Host = defineComponent({
    setup() {
      providePlatformIdentity(() => ({
        authenticated: computed(() => true),
        organizationAuthorized: computed(() => false),
        localMarketManagement: computed(() => local.value),
        organizationVersion: computed(() => 1),
        modulePermissions: computed(() => []),
        characters: computed(() => []),
      }))
      return () => h(Consumer)
    },
  })
  const Consumer = defineComponent({
    setup() {
      management = useMarketWidgetManagement()
      return () => h('div')
    },
  })
  const wrapper = await mountSuspended(Host, { route: false })
  wrappers.push(wrapper)
  await vi.waitFor(() => expect(management.configuration.data.value).toBeTruthy())
  expect(management.allowed.value).toBe(true)
  const edit = management.beginPresetEdit(preset)
  local.value = false
  await wrapper.vm.$nextTick()
  expect(await management.savePreset(edit, preset.definition)).toMatchObject({ status: 'denied' })
  expect(state.put).not.toHaveBeenCalled()
})
test('the Price movers template names its market category and saves as a new revision', async () => {
  const revision = { buildNumber: 1, ingestVersion: 6, ingestedAt: '2026-09-28T20:31:57Z' }
  state.catalogueRevision.mockImplementation(async () => jsonResponse({ key: 'current', revision }))
  state.tree.mockImplementation(async () =>
    jsonResponse({
      kind: 'tree',
      complete: true,
      revision,
      groups: [
        catalogueGroup(475, null, 'Manufacture & Research'),
        catalogueGroup(533, 475, 'Materials'),
        catalogueGroup(1857, 533, 'Minerals'),
      ],
    }),
  )
  state.index.mockImplementation(async () =>
    jsonResponse({
      kind: 'search-index',
      complete: true,
      revision,
      types: [34, 35, 36, 37, 38, 39, 40, 11399].map((id) => ({
        id,
        groupId: 1857,
        name: String(id),
      })),
    }),
  )
  state.execute.mockResolvedValue({ data: { market: { intelligence: null } } })
  state.put.mockResolvedValue(
    new Response(JSON.stringify({ outcome: 'saved', revision: 1 }), { status: 200 }),
  )
  const wrapper = await mountManagementView(MarketWidgetPresetEditor, {
    route: false,
    props: {
      allowed: true,
      preset: null,
      profiles: [health],
      metrics: [{ id: 'weekPriceChangePercent', formula: 'Price change' }],
    },
  })
  wrappers.push(wrapper)
  await wrapper
    .findAll('button')
    .find((button) => button.text().startsWith('Price movers'))!
    .trigger('click')
  await vi.waitFor(() => {
    const field = wrapper.get('input[maxlength="120"]').element
    expect(field instanceof HTMLInputElement && field.value).toBe('Price movers: Minerals')
  })
  await wrapper.get('form').trigger('submit')
  await vi.waitFor(() => expect(state.put).toHaveBeenCalled())
  expect(state.put.mock.calls[0]![0].json).toMatchObject({
    expectedRevision: 0,
    definition: {
      title: 'Price movers: Minerals',
      kind: 'ranked-report',
      profileId: widgetProfileId,
      parameters: {
        sort: 'weekPriceChangePercent',
        direction: 'DESC',
        typeIds: [34, 35, 36, 37, 38, 39, 40, 11399],
        first: 8,
        minimumAverageDailyValueIsk: '0',
        minimumAverageDailyOrders: '0',
        includeStale: false,
        defaultColumns: ['baselineWeekIsk', 'weekPriceChangePercent', 'averageDailyValueIsk'],
      },
    },
  })
})

test.each(['deleted', 'disabled'] as const)(
  'managers can remove a %s preset from the published default dashboard',
  async (status) => {
    const { wrapper } = await mountManagerPage()
    state.get.mockImplementation(async () =>
      jsonResponse({
        presets:
          status === 'deleted'
            ? []
            : [{ ...preset, definition: { ...preset.definition, enabled: false } }],
        defaultDashboard: { revision: 2, entries: [widgetPresetId] },
      }),
    )
    state.defaults.mockResolvedValue(jsonResponse({ outcome: 'saved', revision: 3 }))
    await wrapper
      .findAll('button')
      .find((button) => button.text() === 'Refresh health and definitions')!
      .trigger('click')
    await vi.waitFor(() =>
      expect(wrapper.get('.market-management-default').text()).toContain('(unavailable)'),
    )
    const remove = wrapper
      .findAll('button')
      .find((button) => button.text() === 'Remove unavailable widget')!
    expect(wrapper.get('.market-management-default').text()).toContain('(unavailable)')
    await remove.trigger('click')
    await wrapper.get('.market-management-default').trigger('submit')
    await vi.waitFor(() => expect(state.defaults).toHaveBeenCalled())
    expect(state.defaults).toHaveBeenCalledWith({ json: { expectedRevision: 2, entries: [] } })
    await vi.waitFor(() => expect(wrapper.text()).toContain('Default dashboard published.'))
  },
)
