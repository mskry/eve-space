import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, expect, test, vi } from 'vitest'
import MarketWidgetChart from '../src/runtime/app/components/MarketWidgetChart.vue'
const state = vi.hoisted(() => ({ use: vi.fn(), mounts: 0, unmounts: 0 }))
vi.mock('echarts/core', () => ({ use: state.use }))
vi.mock('echarts/charts', () => ({ LineChart: 'line', BarChart: 'bar' }))
vi.mock('echarts/components', () => ({
  GridComponent: 'grid',
  TooltipComponent: 'tooltip',
  DataZoomComponent: 'dataZoom',
  MarkLineComponent: 'markLine',
  MarkAreaComponent: 'markArea',
  AriaComponent: 'aria',
}))
vi.mock('echarts/renderers', () => ({ CanvasRenderer: 'canvas' }))
vi.mock('vue-echarts', async () => {
  const { defineComponent, h, onBeforeUnmount } = await import('vue')
  return {
    default: defineComponent({
      props: ['option'],
      setup(props) {
        state.mounts++
        onBeforeUnmount(() => state.unmounts++)
        return () => h('output', JSON.stringify(props.option))
      },
    }),
  }
})
let wrapper: { unmount(): void } | undefined
const originalTheme = document.documentElement.getAttribute('data-theme')
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  if (originalTheme === null) document.documentElement.removeAttribute('data-theme')
  else document.documentElement.setAttribute('data-theme', originalTheme)
  vi.restoreAllMocks()
})
test('registers only the history chart modules on mount and rebuilds on theme changes with unknown gaps', async () => {
  const value = await mountSuspended(MarketWidgetChart, {
    route: false,
    props: {
      label: 'History',
      points: [
        { date: '2026-10-01', value: '9007199254740993.123456' },
        { date: '2026-10-02', value: null },
      ],
    },
  })
  wrapper = value
  expect(value.get('figure').attributes('style')).toContain('220px')
  await vi.waitFor(() => expect(value.find('output').exists()).toBe(true))
  expect(state.use).toHaveBeenCalledWith([
    'line',
    'bar',
    'grid',
    'tooltip',
    'dataZoom',
    'markLine',
    'markArea',
    'aria',
    'canvas',
  ])
  expect(value.get('output').text()).toContain('"connectNulls":false')
  expect(value.get('output').text()).toContain('null')
  expect(value.get('output').text()).toContain('"formatter":"No data"')
  const before = state.mounts
  document.documentElement.setAttribute('data-theme', 'widget-test')
  await vi.waitFor(() => expect(state.mounts).toBe(before + 1))
  expect(state.unmounts).toBeGreaterThan(0)
  value.unmount()
  wrapper = undefined
  const after = state.mounts
  document.documentElement.setAttribute('data-theme', 'widget-after-unmount')
  await new Promise((resolve) => setTimeout(resolve, 10))
  expect(state.mounts).toBe(after)
})
