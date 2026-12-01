<script setup lang="ts">
import { computed } from 'vue'
import type { MarketWidgetResult } from '../market-widget-adapters'
import type { MarketWidgetEntry } from '../market-widget-layout'
import {
  marketWidgetRows,
  marketWidgetMetricLabel,
  marketWidgetMetricInfo,
  marketWidgetMetricTone,
  marketWidgetPartialWindow,
  marketWidgetUnavailable,
  formatMarketWidgetMetric,
  formatMarketWidgetExact,
  compactMarketWidgetDecimal,
} from '../market-widget-presentation'
const props = defineProps<{ result: MarketWidgetResult; entry: MarketWidgetEntry }>()
const emit = defineEmits<{ display: [entry: MarketWidgetEntry]; browse: [] }>()
const rows = computed(() => marketWidgetRows(props.result, props.entry))
const loaded = computed(() => props.result.result?.rows.length ?? 0)
const parameters = computed(() => props.result.definition?.parameters)
const columns = computed(() =>
  (parameters.value?.availableColumns ?? []).filter((column) =>
    props.entry.columns.includes(column),
  ),
)
const groups = computed(() => [
  ...new Set(props.result.result?.rows.map((row) => row.groupId) ?? []),
])
const groupOptions = computed(() => [
  { value: '', label: 'All' },
  ...groups.value.map((id) => ({ value: id, label: `Group ${id}` })),
])
const group = computed({
  get: () => props.entry.groupIds[0] ?? '',
  set: (value: string) => emit('display', { ...props.entry, groupIds: value ? [value] : [] }),
})
const filtered = computed(() => Boolean(props.entry.text || props.entry.groupIds.length))
const text = (event: Event) => {
  if (event.target instanceof HTMLInputElement)
    emit('display', { ...props.entry, text: event.target.value.slice(0, 120) })
}
const clear = () => emit('display', { ...props.entry, text: '', groupIds: [] })
const sort = (column: string) =>
  emit('display', {
    ...props.entry,
    sort: column,
    direction: props.entry.sort === column && props.entry.direction === 'DESC' ? 'ASC' : 'DESC',
  })
const ariaSort = (column: string) => {
  if (props.entry.sort !== column) return 'none'
  return props.entry.direction === 'ASC' ? 'ascending' : 'descending'
}
const arrow = (column: string) => {
  if (props.entry.sort !== column) return ''
  return props.entry.direction === 'ASC' ? '↑' : '↓'
}
const omitted = computed(() => props.result.result?.omittedNullSortCount ?? 0)
const sortLabel = computed(() =>
  parameters.value?.sort
    ? marketWidgetMetricLabel(parameters.value.sort, false)
    : 'the ranking metric',
)
const thresholds = computed(() => {
  const value = parameters.value
  if (!value) return ''
  const parts = []
  if (value.minimumAverageDailyValueIsk && /[1-9]/.test(value.minimumAverageDailyValueIsk))
    parts.push(`≥ ${compactMarketWidgetDecimal(value.minimumAverageDailyValueIsk)} ISK/day`)
  if (value.minimumAverageDailyOrders && /[1-9]/.test(value.minimumAverageDailyOrders))
    parts.push(`≥ ${compactMarketWidgetDecimal(value.minimumAverageDailyOrders)} orders/day`)
  return parts.join(', ')
})
</script>
<template>
  <div class="market-ranked-widget">
    <p v-if="result.presetRevision !== result.currentPresetRevision" class="market-widget-notice">
      Showing the previous published definition: {{ result.definition?.title }}.
    </p>
    <div class="market-ranked-filter">
      <span class="market-widget-eyebrow">Filter loaded rows</span>
      <UiToggleGroup
        v-if="groups.length > 1"
        v-model="group"
        label="Group"
        :options="groupOptions"
        item-class="market-widget-chip"
      />
      <input
        :value="entry.text"
        class="market-widget-search"
        maxlength="120"
        type="search"
        placeholder="Item name"
        aria-label="Filter loaded rows by item name"
        @input="text"
      />
    </div>
    <div class="market-widget-table">
      <table>
        <thead>
          <tr>
            <th scope="col">Item</th>
            <th v-for="column in columns" :key="column" scope="col" :aria-sort="ariaSort(column)">
              <button
                type="button"
                :title="marketWidgetMetricInfo(column)?.label"
                @click="sort(column)"
              >
                {{ marketWidgetMetricLabel(column)
                }}<span aria-hidden="true">{{ arrow(column) }}</span>
              </button>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.typeId">
            <th scope="row">
              <UiEveImage
                :id="row.typeId"
                class="market-ranked-icon"
                kind="type-icon"
                :dimension="32"
                :width="20"
                :height="20"
                alt=""
                loading="lazy"
              />
              <NuxtLink
                :to="{
                  path: '/market',
                  query: { typeId: row.typeId, profileId: result.definition?.profileId },
                }"
                >{{ row.name }}</NuxtLink
              >
              <span class="market-ranked-group">Group {{ row.groupId }}</span>
            </th>
            <td
              v-for="column in columns"
              :key="column"
              :data-tone="marketWidgetMetricTone(column, row.metrics[column].value)"
              :data-null-reason="row.metrics[column].nullReason ?? undefined"
              :title="formatMarketWidgetExact(column, row.metrics[column].value)"
            >
              <UiPopover
                v-if="row.metrics[column].value === null"
                side="top"
                close-label="Close details"
              >
                <template #trigger>
                  <button
                    type="button"
                    class="market-widget-unavailable"
                    :aria-label="`${marketWidgetUnavailable(row.metrics[column]).label}: ${marketWidgetMetricLabel(column, false)} for ${row.name}. Show why`"
                  >
                    {{ marketWidgetUnavailable(row.metrics[column]).label }}
                    <svg
                      width="13"
                      height="13"
                      viewBox="0 0 16 16"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="1.5"
                      aria-hidden="true"
                    >
                      <circle cx="8" cy="8" r="6.5" />
                      <path d="M8 7v4M8 4.6v.1" />
                    </svg>
                  </button>
                </template>
                <div class="market-widget-evidence">
                  <strong>{{ marketWidgetMetricLabel(column, false) }} unavailable</strong>
                  <p>{{ marketWidgetUnavailable(row.metrics[column]).detail }}</p>
                  <div
                    v-if="row.metrics[column].windowDays"
                    class="market-widget-coverage"
                    aria-hidden="true"
                  >
                    <span :style="{ flex: row.metrics[column].observedDays ?? 0 }" />
                    <span
                      :style="{
                        flex:
                          (row.metrics[column].windowDays ?? 0) -
                          (row.metrics[column].observedDays ?? 0),
                      }"
                    />
                  </div>
                  <dl>
                    <dt>nullReason</dt>
                    <dd>{{ row.metrics[column].nullReason ?? '—' }}</dd>
                    <template v-if="row.metrics[column].windowDays">
                      <dt>observedDays</dt>
                      <dd>{{ row.metrics[column].observedDays }}</dd>
                      <dt>windowDays</dt>
                      <dd>{{ row.metrics[column].windowDays }}</dd>
                    </template>
                  </dl>
                </div>
              </UiPopover>
              <template v-else>
                {{ formatMarketWidgetMetric(column, row.metrics[column].value)
                }}<span
                  v-if="marketWidgetPartialWindow(row.metrics[column])"
                  class="market-widget-partial"
                  :title="`Partial window: ${marketWidgetPartialWindow(row.metrics[column])} dates observed`"
                  >{{ marketWidgetPartialWindow(row.metrics[column]) }}</span
                >
              </template>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <div v-if="!rows.length" class="market-widget-empty">
      <strong v-if="filtered">None of the {{ loaded }} loaded rows match</strong>
      <strong v-else-if="omitted"
        >{{ omitted }} {{ omitted === 1 ? 'item has' : 'items have' }} no
        {{ sortLabel }} yet</strong
      >
      <strong v-else>This preset loaded no rows</strong>
      <p v-if="filtered">
        Your filter only searches the rows this preset loaded<template v-if="thresholds">
          ({{ thresholds }})</template
        >. Quieter items were never fetched, so they may still exist in the market.
      </p>
      <p v-else-if="omitted">
        Items without a value can’t be ranked, so this snapshot left them out. Usually yesterday’s
        trades haven’t been reported yet. The value is unknown, not zero, and the items appear
        automatically after the next snapshot.
      </p>
      <p v-else>No items passed this preset’s thresholds in the published snapshot.</p>
      <div class="market-widget-actions">
        <button v-if="filtered" type="button" class="market-widget-button" @click="clear">
          Clear filters
        </button>
        <button type="button" class="market-widget-link" @click="emit('browse')">
          Browse other presets
        </button>
      </div>
    </div>
    <footer class="market-widget-footer">
      <span
        >{{ rows.length }} shown · filtering the {{ loaded }} rows this preset loads<template
          v-if="result.result && result.result.total > loaded"
        >
          of {{ result.result.total }} matching</template
        ><template v-if="thresholds"> ({{ thresholds }})</template
        ><template v-if="omitted && rows.length">
          · {{ omitted }} without a {{ sortLabel }} not ranked</template
        ></span
      >
      <span>Sort and filter run in your browser</span>
    </footer>
  </div>
</template>
<style scoped>
.market-ranked-filter {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
  padding: 0.625rem 1rem;
  border-bottom: 1px solid var(--ui-border);
}
.market-ranked-filter .market-widget-search {
  flex: 1 1 10rem;
  max-width: 16rem;
  margin-left: auto;
}
.market-ranked-icon {
  float: left;
  width: 20px;
  height: 20px;
  margin: 0.125rem 0.5rem 0 0;
}
.market-ranked-group {
  display: block;
  color: var(--ui-text-muted);
  font-size: 0.75rem;
  font-weight: 400;
}
</style>
