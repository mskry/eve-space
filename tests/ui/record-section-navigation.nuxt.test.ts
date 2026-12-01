import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { RouterLinkStub } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import RecordSectionNavigation from '../../app/components/RecordSectionNavigation.vue'

const { currentRoute } = vi.hoisted(() => ({ currentRoute: { path: '/' } }))

mockNuxtImport('useRoute', () => () => currentRoute)

const mountedWrappers: { unmount: () => void }[] = []
const entries = [
  { exact: true, id: 'overview', label: 'OVERVIEW', to: '/characters/42' },
  {
    id: 'history',
    label: 'HISTORY',
    to: '/characters/42/history',
  },
]

afterEach(() => {
  for (const wrapper of mountedWrappers.splice(0)) {
    wrapper.unmount()
  }
})

describe('RecordSectionNavigation', () => {
  it('keeps query-based sections distinct and updates the current link without changing the path', async () => {
    currentRoute.path = '/market'
    const marketEntries = [
      { id: 'items', label: 'ITEMS', to: '/market?typeId=34' },
      { id: 'minerals', label: 'MINERALS', to: '/market?typeId=34&section=minerals' },
    ]
    const wrapper = await mountSuspended(RecordSectionNavigation, {
      global: { stubs: { NuxtLink: RouterLinkStub } },
      props: { entries: marketEntries, label: 'Market sections', currentId: 'minerals' },
      route: false,
    })
    mountedWrappers.push(wrapper)

    expect(wrapper.findAll('[aria-current="page"]')).toHaveLength(1)
    expect(wrapper.get('[aria-current="page"]').text()).toBe('MINERALS')
    await wrapper.setProps({ currentId: 'items' })
    expect(wrapper.findAll('[aria-current="page"]')).toHaveLength(1)
    expect(wrapper.get('[aria-current="page"]').text()).toBe('ITEMS')
  })

  it('marks only the matching section current', async () => {
    currentRoute.path = '/characters/42/history'
    const wrapper = await mountSuspended(RecordSectionNavigation, {
      global: { stubs: { NuxtLink: RouterLinkStub } },
      props: { entries, label: 'Corporation record sections' },
      route: false,
    })
    mountedWrappers.push(wrapper)

    const links = wrapper.findAll('a')
    expect(links).toHaveLength(2)
    expect(links[0]?.attributes('aria-current')).toBeUndefined()
    expect(links[0]?.classes()).not.toContain('is-current')
    expect(links[1]?.attributes('aria-current')).toBe('page')
    expect(links[1]?.classes()).toContain('is-current')
    expect(wrapper.get('.record-section-navigation-indicator').attributes('aria-hidden')).toBe(
      'true',
    )
  })

  it('emits preload intent for pointer and keyboard navigation', async () => {
    currentRoute.path = '/characters/42'
    const wrapper = await mountSuspended(RecordSectionNavigation, {
      attachTo: document.body,
      global: { stubs: { NuxtLink: RouterLinkStub } },
      props: { entries, label: 'Corporation record sections' },
      route: false,
    })
    mountedWrappers.push(wrapper)

    const historyLink = wrapper.findAll('a')[1]
    const historyLinkComponent = wrapper.findAllComponents(RouterLinkStub)[1]
    expect(historyLinkComponent?.props('to')).toBe('/characters/42/history')
    expect(historyLinkComponent?.attributes('prefetch-on')).toBe('interaction')

    await historyLink?.trigger('pointerenter')
    expect(wrapper.emitted('intent')?.[0]?.[0]).toStrictEqual(entries[1])

    historyLink?.element.focus()
    await historyLink?.trigger('focus')

    expect(document.activeElement).toBe(historyLink?.element)
    expect(wrapper.emitted('intent')?.[1]?.[0]).toStrictEqual(entries[1])
  })

  it('renders additional contributed sections without assuming a fixed count', async () => {
    currentRoute.path = '/characters/42/intelligence'
    const extendedEntries = [
      ...entries,
      { id: 'skills', label: 'SKILLS', to: '/characters/42/skills' },
      { id: 'finance', label: 'FINANCE', to: '/characters/42/finance' },
      { id: 'mail', label: 'MAIL', to: '/characters/42/mail' },
      {
        id: 'module-intelligence',
        label: 'INTELLIGENCE',
        to: '/characters/42/intelligence',
      },
    ]
    const wrapper = await mountSuspended(RecordSectionNavigation, {
      global: { stubs: { NuxtLink: RouterLinkStub } },
      props: { entries: extendedEntries, label: 'Character record sections' },
      route: false,
    })
    mountedWrappers.push(wrapper)

    expect(wrapper.findAll('a')).toHaveLength(6)
    expect(wrapper.get('[aria-current="page"]').text()).toBe('INTELLIGENCE')
  })
})
