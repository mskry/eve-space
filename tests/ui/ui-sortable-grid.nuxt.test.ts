import { mount } from '@vue/test-utils'
import { afterEach, expect, test, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import UiSortableGrid from '../../layers/ui/app/components/ui/UiSortableGrid.vue'
import UiSortableGridItem from '../../layers/ui/app/components/ui/UiSortableGridItem.vue'
type ElementAdapter = typeof import('@atlaskit/pragmatic-drag-and-drop/adapter/element-adapter')
type AutoScroll =
  typeof import('@atlaskit/pragmatic-drag-and-drop-auto-scroll/element').autoScrollWindowForElements
interface AdapterFixture {
  drags: Parameters<ElementAdapter['draggable']>[0][]
  drops: Parameters<ElementAdapter['dropTargetForElements']>[0][]
  monitors: Parameters<ElementAdapter['monitorForElements']>[0][]
  scrolls: NonNullable<Parameters<AutoScroll>[0]>[]
  cleanups: number
}
const adapter = vi.hoisted((): AdapterFixture => ({
  drags: [],
  drops: [],
  monitors: [],
  scrolls: [],
  cleanups: 0,
}))
vi.mock('@atlaskit/pragmatic-drag-and-drop/adapter/element-adapter', () => ({
  draggable: (options: AdapterFixture['drags'][number]) => {
    adapter.drags.push(options)
    return () => adapter.cleanups++
  },
  dropTargetForElements: (options: AdapterFixture['drops'][number]) => {
    adapter.drops.push(options)
    return () => adapter.cleanups++
  },
  monitorForElements: (options: AdapterFixture['monitors'][number]) => {
    adapter.monitors.push(options)
    return () => adapter.cleanups++
  },
}))
vi.mock('@atlaskit/pragmatic-drag-and-drop-auto-scroll/element', () => ({
  autoScrollWindowForElements: (options: AdapterFixture['scrolls'][number]) => {
    adapter.scrolls.push(options)
    return () => adapter.cleanups++
  },
}))
const wrappers: { unmount(): void }[] = []
afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount())
  vi.clearAllMocks()
})
const host = (keys: ReturnType<typeof ref<string[]>>) =>
  defineComponent({
    setup() {
      const move = (key: string, target: string, after: boolean) => {
        keys.value = keys.value.filter((value) => value !== key)
        keys.value.splice(keys.value.indexOf(target) + Number(after), 0, key)
      }
      return () =>
        h(
          UiSortableGrid,
          { keys: keys.value, onMove: move },
          {
            default: () =>
              keys.value.map((key) =>
                h(UiSortableGridItem, { key, itemKey: key, label: key, span: 2, editable: true }),
              ),
          },
        )
    },
  })
test('keyboard moves preserve focus and announce the new position; adapters start only from a handle and clean up', async () => {
  const keys = ref(['Alpha'])
  const wrapper = mount(host(keys), { attachTo: document.body })
  wrappers.push(wrapper)
  await vi.waitFor(() => expect(adapter.drags).toHaveLength(1), { timeout: 3000 })
  keys.value.push('Beta')
  await vi.waitFor(() => expect(adapter.drags).toHaveLength(2), { timeout: 3000 })
  const drag = adapter.drags[0]!
  const drop = adapter.drops[1]!
  expect(drag.dragHandle?.matches('[data-grid-handle]')).toBe(true)
  expect(drag.element).not.toBe(drag.dragHandle)
  const input = {
    altKey: false,
    button: 0,
    buttons: 1,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    clientX: 0,
    clientY: 0,
    pageX: 0,
    pageY: 0,
  }
  const dragHandle = drag.dragHandle ?? null
  const source = {
    element: drag.element,
    dragHandle,
    data: drag.getInitialData!({ input, element: drag.element, dragHandle }),
  }
  expect(drop.canDrop?.({ source, input, element: drop.element })).toBe(true)
  expect(
    adapter.monitors[0]?.canMonitor?.({
      initial: { input, dropTargets: [] },
      source: { ...source, data: { ...source.data, gridId: 'other-grid' } },
    }),
  ).toBe(false)
  expect(adapter.scrolls[0]?.canScroll?.({ source, input })).toBe(true)
  const handle = wrapper.get<HTMLButtonElement>('button[aria-label="Move Alpha"]')
  handle.element.focus()
  await handle.trigger('keydown', { key: 'ArrowRight', altKey: true })
  await nextTick()
  expect(
    wrapper.findAll('[data-grid-key]').map((item) => item.attributes('data-grid-key')),
  ).toEqual(['Beta', 'Alpha'])
  expect(wrapper.get('[aria-live="polite"]').text()).toBe('Alpha moved after Beta.')
  expect(document.activeElement).toBe(handle.element)
  wrapper.unmount()
  wrappers.pop()
  expect(adapter.cleanups).toBe(6)
})
