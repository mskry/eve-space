import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, expect, test, vi } from 'vitest'
import { defineComponent, h, ref, nextTick } from 'vue'
import UiSwitch from '../../layers/ui/app/components/ui/UiSwitch.vue'
import UiTagsInput from '../../layers/ui/app/components/ui/UiTagsInput.vue'
import UiDecimalField from '../../layers/ui/app/components/ui/UiDecimalField.vue'
import { useUiResizeHandle } from '../../layers/ui/app/composables/useUiResizeHandle'
const wrappers: { unmount(): void }[] = []
afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount())
  vi.restoreAllMocks()
})

test('switch and tags expose labeled controls and decimal edits retain every digit', async () => {
  const Host = defineComponent({
    setup() {
      const checked = ref(false),
        tags = ref(['34']),
        decimal = ref('9007199254740993.123456')
      return () =>
        h('div', [
          h(UiSwitch, {
            label: 'Publish',
            modelValue: checked.value,
            'onUpdate:modelValue': (value) => {
              checked.value = value
            },
          }),
          h(UiTagsInput, {
            label: 'Type IDs',
            modelValue: tags.value,
            'onUpdate:modelValue': (value) => {
              tags.value = value
            },
          }),
          h(UiDecimalField, {
            label: 'ISK threshold',
            modelValue: decimal.value,
            'onUpdate:modelValue': (value) => {
              decimal.value = value
            },
          }),
          h('output', `${checked.value}/${tags.value.join(',')}/${decimal.value}`),
        ])
    },
  })
  const wrapper = await mountSuspended(Host, { attachTo: document.body, route: false })
  wrappers.push(wrapper)
  const toggle = wrapper.get('[role="switch"]')
  expect(toggle.attributes('aria-label')).toBe('Publish')
  await toggle.trigger('click')
  expect(toggle.attributes('aria-checked')).toBe('true')
  const decimal = wrapper
    .findAll('input')
    .find((input) => input.attributes('inputmode') === 'decimal')!
  await decimal.setValue('9007199254740995.999999')
  expect(wrapper.get('output').text()).toContain('9007199254740995.999999')
  expect(decimal.attributes('type')).toBe('text')
  const tags = wrapper.get('input[aria-label="Type IDs"]')
  await tags.setValue('35')
  await tags.trigger('keydown', { key: 'Enter', code: 'Enter' })
  expect(wrapper.get('output').text()).toContain('34,35')
  const enter = new KeyboardEvent('keypress', { key: 'Enter', bubbles: true, cancelable: true })
  tags.element.dispatchEvent(enter)
  expect(enter.defaultPrevented).toBe(true)
  await wrapper.get('button[aria-label="Remove 34"]').trigger('click')
  expect(wrapper.get('output').text()).toContain('true/35/')
})

const resizeHost = (commit: (span: number) => void) =>
  defineComponent({
    setup() {
      const span = ref(2),
        disabled = ref(false)
      const resize = useUiResizeHandle({
        span,
        disabled,
        spans: [1, 2, 3, 4],
        cellWidth: () => 100,
        bounds: () => new DOMRect(0, 0, 400, 400),
        commit: (value) => {
          span.value = value
          commit(value)
        },
      })
      return () =>
        h('div', [
          h(
            'button',
            {
              onPointerdown: resize.pointerDown,
              onPointermove: resize.pointerMove,
              onPointerup: resize.pointerUp,
              onPointercancel: resize.pointerCancel,
              onLostpointercapture: resize.lostPointerCapture,
              onKeydown: resize.keyboard,
            },
            'Resize',
          ),
          h('output', String(resize.preview.value ?? span.value)),
        ])
    },
  })
const capture = () => {
  Object.defineProperties(HTMLElement.prototype, {
    setPointerCapture: { value: vi.fn(), configurable: true },
    releasePointerCapture: { value: vi.fn(), configurable: true },
    hasPointerCapture: { value: () => false, configurable: true },
  })
}
test('Escape cancels the preview before release, while keyboard resize commits the next allowed span', async () => {
  capture()
  const commit = vi.fn()
  const wrapper = await mountSuspended(resizeHost(commit), {
    attachTo: document.body,
    route: false,
  })
  wrappers.push(wrapper)
  const handle = wrapper.get('button')
  await handle.trigger('pointerdown', { pointerId: 1, button: 0, clientX: 100, clientY: 100 })
  await handle.trigger('pointermove', { pointerId: 1, clientX: 200, clientY: 100 })
  expect(wrapper.get('output').text()).toBe('3')
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  await nextTick()
  expect(wrapper.get('output').text()).toBe('2')
  await handle.trigger('pointerup', { pointerId: 1, clientX: 300, clientY: 100 })
  expect(commit).not.toHaveBeenCalled()
  await handle.trigger('keydown', { key: 'ArrowRight', altKey: true, shiftKey: true })
  expect(commit).toHaveBeenCalledWith(3)
})
test.each(['pointercancel', 'outside', 'unmount'])(
  'resize %s cancels without a commit',
  async (mode) => {
    capture()
    const commit = vi.fn()
    const wrapper = await mountSuspended(resizeHost(commit), {
      attachTo: document.body,
      route: false,
    })
    wrappers.push(wrapper)
    const handle = wrapper.get('button')
    await handle.trigger('pointerdown', { pointerId: 1, button: 0, clientX: 100, clientY: 100 })
    await handle.trigger('pointermove', { pointerId: 1, clientX: 200, clientY: 100 })
    if (mode === 'unmount') {
      wrapper.unmount()
      wrappers.pop()
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    } else if (mode === 'outside')
      await handle.trigger('pointerup', { pointerId: 1, clientX: 800, clientY: 100 })
    else {
      await handle.trigger('pointercancel', { pointerId: 1 })
      await handle.trigger('pointerup', { pointerId: 1, clientX: 300, clientY: 100 })
    }
    expect(commit).not.toHaveBeenCalled()
  },
)
