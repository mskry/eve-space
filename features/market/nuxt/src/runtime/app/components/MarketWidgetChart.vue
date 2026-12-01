<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, shallowRef, ref, type Component } from 'vue'
import {
  marketWidgetChartOption,
  type MarketWidgetChartOptions,
  type MarketWidgetChartPoint,
} from '../market-widget-chart'
const props = withDefaults(
  defineProps<{
    points: readonly MarketWidgetChartPoint[]
    label: string
    height?: number
    baseline?: MarketWidgetChartOptions['baseline']
    window?: number
  }>(),
  { height: 220, baseline: null, window: 90 },
)
const chart = shallowRef<Component | null>(null)
const colors = ref({ text: '', muted: '', primary: '', border: '', surface: '', bars: '' })
const themeRevision = ref(0)
const option = computed(() =>
  marketWidgetChartOption(props.points, colors.value, {
    baseline: props.baseline,
    window: props.window,
  }),
)
let observer: MutationObserver | undefined
let disposed = false
const readTheme = () => {
  const style = getComputedStyle(document.documentElement)
  const token = (name: string) => style.getPropertyValue(`--ui-${name}`).trim()
  colors.value = {
    text: token('text'),
    muted: token('text-muted'),
    primary: token('primary'),
    border: token('border'),
    surface: token('surface-solid'),
    bars: token('border-strong'),
  }
  themeRevision.value++
}
onMounted(async () => {
  readTheme()
  observer = new MutationObserver(readTheme)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  const { registerMarketWidgetChart } = await import('../market-widget-chart-runtime')
  if (disposed) return
  chart.value = registerMarketWidgetChart()
})
onBeforeUnmount(() => {
  disposed = true
  observer?.disconnect()
})
</script>
<template>
  <figure class="market-widget-chart" :style="{ height: `${height}px` }" :aria-label="label">
    <component :is="chart" v-if="chart" :key="themeRevision" :option="option" autoresize />
    <figcaption v-else>{{ label }}</figcaption>
  </figure>
</template>
<style scoped>
.market-widget-chart {
  margin: 0;
  width: 100%;
  min-height: 120px;
}
.market-widget-chart figcaption {
  display: grid;
  height: 100%;
  place-items: center;
  color: var(--ui-text-muted);
  font-size: 0.8125rem;
  background: var(--ui-control);
}
</style>
