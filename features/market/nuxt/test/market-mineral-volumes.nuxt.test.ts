import { mountSuspended } from '@nuxt/test-utils/runtime'
import type { ApplicationGraphQLResult } from '@eve-space/platform-module-nuxt/runtime'
import { clearNuxtState } from '#imports'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import MarketMineralVolumes from '../src/runtime/app/components/MarketMineralVolumes.vue'
import {
  MarketMineralHistoryPairDocument,
  type MarketMineralHistoryPairQueryVariables,
  type MarketMineralHistoryPairQuery,
  type MarketMineralHistoryFieldsFragment,
} from '../src/runtime/app/market-graphql'
import type { MineralMarketProfile } from '../src/runtime/app/useMarketMineralVolumes'
import { clearQueryCache } from '../../../../tests/support/clear-query-cache'

const forge: MineralMarketProfile = {
  profileId: 'forge',
  revision: 1,
  regionId: 10000002,
  mode: 'region',
  watchedTypeIds: [],
  label: 'The Forge',
}
const domain: MineralMarketProfile = {
  ...forge,
  profileId: 'domain',
  regionId: 10000043,
  label: 'Domain',
}
type Variables = MarketMineralHistoryPairQueryVariables
type MineralHistoryEnvelope = ApplicationGraphQLResult<MarketMineralHistoryPairQuery>
type HistoryFactory = (variables: Variables, typeId: string) => MarketMineralHistoryFieldsFragment
const response = (body: MineralHistoryEnvelope) =>
  new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })
const history: HistoryFactory = (variables, typeId) => ({
  profileId: variables.profileId,
  profileRevision: '1',
  regionId: variables.profileId === 'domain' ? '10000043' : '10000002',
  typeId,
  from: variables.from,
  through: variables.through,
  retainedEvidence: false,
  source: {
    state: 'supplied',
    validatedAt: '2026-10-01T12:00:00.000Z',
    freshUntil: '2099-01-01T00:00:00.000Z',
  },
  days: [{ date: variables.through, volume: '100' }],
})
const wrappers: { unmount: () => void }[] = []
const installTransport = (read: (variables: Variables) => Response | Promise<Response>) => {
  const requests: Variables[] = []
  const originalFetch = globalThis.fetch
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input)
    if (!url.endsWith('/graphql')) return originalFetch(input, init)
    // SAFETY: the real platform transport serializes a generated document and typed variables; document equality is checked below.
    const body = JSON.parse(String(init?.body)) as { query: string; variables: Variables }
    expect(body.query).toBe(MarketMineralHistoryPairDocument.toString())
    requests.push(body.variables)
    return Promise.resolve(read(body.variables))
  })
  return requests
}
const pairResponse = (variables: Variables, factory: HistoryFactory = history) =>
  response({
    data: {
      market: {
        first: factory(variables, variables.firstTypeId),
        second: factory(variables, variables.secondTypeId),
      },
    },
  })
const mountVolumes = async (
  profiles: readonly MineralMarketProfile[] = [forge],
  requested = 'forge',
) => {
  const selected = ref(requested)
  const Host = defineComponent({
    setup: () => () =>
      h(MarketMineralVolumes, {
        profiles,
        requestedProfileId: selected.value,
        profilesLoading: false,
        profilesUnavailable: false,
        onSelectProfile: (id: string) => {
          selected.value = id
        },
      }),
  })
  const wrapper = await mountSuspended(Host)
  wrappers.push(wrapper)
  return wrapper
}

beforeEach(() => {
  clearQueryCache()
  clearNuxtState('market-mineral-completed-window', { reset: false })
})
afterEach(() => {
  for (const wrapper of wrappers.splice(0)) wrapper.unmount()
  clearQueryCache()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

test('ranks exact recorded units with coverage, missing-source distinctions and item links', async () => {
  const requests = installTransport((variables) =>
    pairResponse(variables, (selection, typeId) => {
      const result = history(selection, typeId)
      if (typeId === '34')
        return {
          ...result,
          days: [
            { date: selection.from, volume: '9007199254740992' },
            { date: selection.through, volume: '9' },
          ],
          retainedEvidence: true,
          source: { ...result.source!, state: 'legacy', validatedAt: null, freshUntil: null },
        }
      if (typeId === '35')
        return { ...result, days: [{ date: selection.through, volume: '9007199254741000' }] }
      if (typeId === '36')
        return {
          ...result,
          source: { ...result.source!, state: 'legacy', validatedAt: null },
          retainedEvidence: false,
          days: [{ date: selection.through, volume: '999999999999999999999' }],
        }
      if (typeId === '37')
        return { ...result, source: { ...result.source!, state: 'empty' }, days: [] }
      if (typeId === '38') return { ...result, source: null, days: [] }
      if (typeId === '39')
        return {
          ...result,
          source: { ...result.source!, state: 'legacy', validatedAt: null, freshUntil: null },
          retainedEvidence: true,
          days: [],
        }
      if (typeId === '11399')
        return {
          ...result,
          retainedEvidence: true,
          source: { ...result.source!, state: 'legacy', validatedAt: null, freshUntil: null },
          days: Array.from({ length: 30 }, (_, index) => ({
            date: new Date(Date.parse(selection.from) + index * 86_400_000)
              .toISOString()
              .slice(0, 10),
            volume: '0',
          })),
        }
      return result
    }),
  )
  const wrapper = await mountVolumes()
  await vi.waitFor(() => expect(wrapper.findAll('tbody tr')).toHaveLength(8))
  const rows = wrapper.findAll('tbody tr')
  expect(rows[0]!.text()).toContain('Tritanium9007199254741001')
  expect(rows[0]!.text()).toContain('2/30')
  expect(rows[0]!.text()).toContain(
    'Partial recorded total · Legacy history · no validated source · stale · retained evidence',
  )
  expect(rows[0]!.text()).toContain('Validated: unknown')
  expect(rows[1]!.text()).toContain('Pyerite9007199254741000')
  expect(rows.find((row) => row.text().startsWith('Mexallon'))!.text()).toContain('Unranked')
  expect(wrapper.text()).toContain('Legacy history · no validated source')
  expect(wrapper.text()).toContain('No recorded trades in supplied source · unranked')
  expect(wrapper.text()).toContain('History unavailable')
  expect(rows.find((row) => row.text().startsWith('Zydrine'))!.text()).toContain(
    'ZydrineUnranked0/30',
  )
  expect(rows.find((row) => row.text().startsWith('Morphite'))!.text()).toContain(
    'Morphite030/30Complete recorded coverage',
  )
  expect(rows.find((row) => row.text().startsWith('Morphite'))!.text()).toContain(
    'Complete recorded coverage · Legacy history · no validated source · stale · retained evidence',
  )
  expect(wrapper.text()).toContain('Missing dates are unknown, not zero')
  expect(wrapper.text()).toContain(`${requests[0]!.from} through ${requests[0]!.through}`)
  expect(rows[0]!.get('a').attributes('href')).toBe('/market?typeId=34&profileId=forge')
  expect(requests).toHaveLength(4)
})

test.each([{ watchedTypeIds: [35] }, { watchedTypeIds: [34, 35, 36] }])(
  'reads only watched minerals %j and deduplicates the odd last pair',
  async ({ watchedTypeIds }) => {
    const requests = installTransport((variables) => pairResponse(variables))
    const wrapper = await mountVolumes([{ ...forge, mode: 'watched-types', watchedTypeIds }])
    await vi.waitFor(() => expect(wrapper.findAll('tbody tr')).toHaveLength(8))
    expect(requests).toHaveLength(Math.ceil(watchedTypeIds.length / 2))
    const requestedIds = requests.flatMap((value) => [
      Number(value.firstTypeId),
      Number(value.secondTypeId),
    ])
    expect(requestedIds.every((id) => watchedTypeIds.includes(id))).toBe(true)
    expect(
      wrapper.findAll('tbody tr').filter((row) => !row.text().includes('Unranked')),
    ).toHaveLength(watchedTypeIds.length)
  },
)

test('does not request ranges when a watched profile includes no minerals', async () => {
  const requests = installTransport((variables) => pairResponse(variables))
  const wrapper = await mountVolumes([{ ...forge, mode: 'watched-types', watchedTypeIds: [44992] }])
  expect(wrapper.text()).toContain('includes no supported minerals')
  expect(requests).toHaveLength(0)
})

test('has no range request without a regional profile', async () => {
  const requests = installTransport((variables) => pairResponse(variables))
  const wrapper = await mountVolumes([])
  expect(wrapper.text()).toContain('No public regional market is configured')
  expect(requests).toHaveLength(0)
})

test.each(['network', 'field', 'correlation'])(
  'reports %s failure and retries through the genuine query owner',
  async (failure) => {
    let fail = true
    installTransport((variables) => {
      if (!fail) return pairResponse(variables)
      if (failure === 'network') return new Response('{}', { status: 503 })
      if (failure === 'field')
        return response({
          data: { market: { first: history(variables, variables.firstTypeId), second: null } },
          errors: [
            {
              message: 'Source failed',
              path: ['market', 'second'],
              extensions: { code: 'SOURCE_FAILED' },
            },
          ],
        })
      return pairResponse(variables, (selection, typeId) => ({
        ...history(selection, typeId),
        profileRevision: '2',
      }))
    })
    const wrapper = await mountVolumes()
    await vi.waitFor(() => expect(wrapper.text()).toContain('Mineral history is unavailable'))
    expect(wrapper.find('table').exists()).toBe(false)
    fail = false
    await wrapper.get('button').trigger('click')
    await vi.waitFor(() => expect(wrapper.findAll('tbody tr')).toHaveLength(8))
  },
)

test('never presents an old profile result after a selection change', async () => {
  const delayed = Promise.withResolvers<Response>()
  let oldVariables: Variables | undefined
  const requests = installTransport((variables) => {
    if (variables.profileId === 'forge') {
      oldVariables = variables
      return delayed.promise
    }
    return pairResponse(variables, (selection, typeId) => ({
      ...history(selection, typeId),
      days: [{ date: selection.through, volume: '777' }],
    }))
  })
  const wrapper = await mountVolumes([forge, domain])
  await vi.waitFor(() => expect(requests).toHaveLength(1))
  await wrapper.get('select').setValue('domain')
  await vi.waitFor(() => expect(wrapper.findAll('tbody tr')).toHaveLength(8))
  expect(wrapper.get('caption').text()).toContain('Domain')
  delayed.resolve(
    pairResponse(oldVariables!, (selection, typeId) => ({
      ...history(selection, typeId),
      days: [{ date: selection.through, volume: '999999' }],
    })),
  )
  await flushPromises()
  expect(wrapper.get('table').text()).not.toContain('999999')
  expect(wrapper.get('table').text()).toContain('777')
})

test('reevaluates source expiry when stored history is rechecked later', async () => {
  const initial = Date.now()
  installTransport((variables) =>
    pairResponse(variables, (selection, typeId) => ({
      ...history(selection, typeId),
      source: {
        state: 'supplied',
        validatedAt: new Date(initial - 60_000).toISOString(),
        freshUntil: new Date(initial + 60_000).toISOString(),
      },
    })),
  )
  const wrapper = await mountVolumes()
  await vi.waitFor(() => expect(wrapper.find('table').exists()).toBe(true))
  expect(wrapper.get('table').text()).not.toContain('stale')
  vi.spyOn(Date, 'now').mockReturnValue(initial + 120_000)
  await wrapper.get('button').trigger('click')
  await vi.waitFor(() =>
    expect(wrapper.get('table').text()).toContain('Partial recorded total · stale'),
  )
})

test.each(['recheck', 'reopen'])(
  'advances the completed date window after UTC midnight on %s without duplicate or old reads',
  async (action) => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-10-05T23:59:00.000Z'))
    const requests = installTransport((variables) => pairResponse(variables))
    let wrapper = await mountVolumes()
    await vi.waitFor(() => expect(wrapper.find('table').exists()).toBe(true))
    expect(requests).toHaveLength(4)
    expect(
      requests.every(
        (variables) => variables.from === '2026-09-05' && variables.through === '2026-10-04',
      ),
    ).toBe(true)

    clock.mockReturnValue(Date.parse('2026-10-06T00:01:00.000Z'))
    if (action === 'recheck') await wrapper.get('button').trigger('click')
    else {
      wrappers.pop()!.unmount()
      wrapper = await mountVolumes()
    }
    await vi.waitFor(() => expect(requests).toHaveLength(8))
    await vi.waitFor(() => expect(wrapper.find('table').exists()).toBe(true))
    expect(
      requests
        .slice(4)
        .every(
          (variables) => variables.from === '2026-09-06' && variables.through === '2026-10-05',
        ),
    ).toBe(true)
    expect(wrapper.text()).toContain('2026-09-06 through 2026-10-05')
  },
)

test('stops a cached-success recheck pair loop after unmount even when its first response arrives late', async () => {
  const delayed = Promise.withResolvers<Response>()
  let rechecking = false
  const requests = installTransport((variables) => {
    if (rechecking && variables.firstTypeId === '34') return delayed.promise
    return pairResponse(variables)
  })
  const wrapper = await mountVolumes()
  await vi.waitFor(() => expect(wrapper.find('table').exists()).toBe(true))
  expect(requests).toHaveLength(4)
  rechecking = true
  await wrapper.get('button').trigger('click')
  await vi.waitFor(() => expect(requests).toHaveLength(5))
  expect(wrapper.find('table').exists()).toBe(true)
  wrappers.pop()!.unmount()
  delayed.resolve(pairResponse(requests[4]!))
  await flushPromises()
  expect(requests).toHaveLength(5)
})
