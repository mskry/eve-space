<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { MarketWidgetDefinition, MarketWidgetPreset } from '../market-widget-adapters'
import type { MarketWidgetEntry } from '../market-widget-layout'
import { useMarketWidgetData, type MarketWidgetRefreshGroup } from '../useMarketWidgetData'
import MarketRankedWidget from './MarketRankedWidget.vue'
import MarketItemWatchWidget from './MarketItemWatchWidget.vue'
import MarketOrderBookWidget from './MarketOrderBookWidget.vue'
const props = defineProps<{
  preset: MarketWidgetPreset
  entry: MarketWidgetEntry
  refreshGroup: MarketWidgetRefreshGroup
  editable: boolean
}>()
const emit = defineEmits<{
  display: [entry: MarketWidgetEntry]
  resolved: [definition: MarketWidgetDefinition | null]
  browse: []
}>()
const data = useMarketWidgetData(
  computed(() => props.preset),
  computed(() => props.entry),
  props.refreshGroup,
  (entry) => emit('display', entry),
)
const displayed = data.displayed
const now = ref(0)
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  now.value = Date.now()
  timer = setInterval(() => {
    now.value = Date.now()
  }, 60000)
})
onBeforeUnmount(() => clearInterval(timer))
watch(
  () => displayed.value?.result.definition ?? null,
  (definition) => emit('resolved', definition),
  { immediate: true },
)
const candidateLabel = computed(() => {
  const candidate = data.candidate.value
  if (!candidate) return ''
  if (candidate.kind === 'ranked-report') {
    const published = candidate.result.generation?.publishedAt
    return published
      ? `The ${published.slice(11, 16)} UTC snapshot is ready.`
      : 'A newer snapshot is ready.'
  }
  return 'Newer prices are ready.'
})
</script>
<template>
  <div class="market-dashboard-widget">
    <p v-if="data.error.value" class="market-widget-notice" role="status">
      Refresh failed. The last complete view is retained.
    </p>
    <div v-if="data.candidate.value" class="market-widget-candidate">
      <span
        >{{ candidateLabel }} Switching replaces all rows together and keeps your filter and
        sort.</span
      >
      <button
        type="button"
        class="market-widget-button market-widget-button--primary"
        @click="data.acceptReplacement"
      >
        Show latest
      </button>
    </div>
    <UiStatePanel v-if="data.status.value === 'loading'" compact role="status">
      <p>Loading published widget…</p>
    </UiStatePanel>
    <UiStatePanel v-else-if="data.status.value === 'unavailable'" compact title="Preset withdrawn">
      <p>This preset is no longer available.</p>
    </UiStatePanel>
    <UiStatePanel
      v-else-if="data.status.value === 'generation-unavailable'"
      compact
      title="Snapshot removed"
    >
      <p>This published generation is no longer available.</p>
    </UiStatePanel>
    <UiStatePanel v-else-if="data.status.value === 'pending'" compact title="Being prepared">
      <p>
        A published result is not available yet. The worker computes this preset after the next
        snapshot; viewing it never starts work.
      </p>
    </UiStatePanel>
    <template v-else-if="displayed">
      <p
        v-if="displayed.result.definition?.title !== preset.definition.title"
        class="market-widget-notice"
      >
        Published definition: {{ displayed.result.definition?.title }}
      </p>
      <MarketRankedWidget
        v-if="displayed.kind === 'ranked-report'"
        :result="displayed.result"
        :entry="entry"
        @display="emit('display', $event)"
        @browse="emit('browse')"
      />
      <MarketItemWatchWidget
        v-else-if="displayed.kind === 'item-watch'"
        :data="displayed"
        :now="now"
      />
      <MarketOrderBookWidget
        v-else-if="displayed.kind === 'order-book'"
        :data="displayed"
        :now="now"
      />
    </template>
  </div>
</template>
<style src="../assets/market-widgets.css"></style>
