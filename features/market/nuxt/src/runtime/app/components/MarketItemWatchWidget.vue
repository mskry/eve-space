<script setup lang="ts">
import { computed } from 'vue'
import MarketWidgetChart from './MarketWidgetChart.vue'
import type { MarketWidgetData } from '../useMarketWidgetData'
import { marketWidgetUnknownRanges } from '../market-widget-chart'
import {
  formatMarketWidgetDecimal,
  marketWidgetHistoryPoints,
  marketWidgetPartialWindow,
  marketWidgetSpread,
  marketWidgetUnavailable,
  marketWidgetUtcDate,
  roundMarketWidgetDecimal,
  type MarketWidgetMetricEvidence,
} from '../market-widget-presentation'
const props = defineProps<{
  data: Extract<MarketWidgetData, { kind: 'item-watch' }>
  now: number
}>()
const points = computed(() => marketWidgetHistoryPoints(props.data.item.history?.days ?? []))
const yesterday = computed(() => new Date(props.now - 86400000).toISOString().slice(0, 10))
const through = computed(() => points.value.at(-1)?.date)
const stale = computed(() => !through.value || through.value < yesterday.value)
const gaps = computed(() => marketWidgetUnknownRanges(points.value))
const metrics = computed(() => props.data.item.intelligenceItem?.row?.metrics)
const spread = computed(() =>
  marketWidgetSpread(
    metrics.value?.bestBidIsk.value ?? null,
    metrics.value?.bestAskIsk.value ?? null,
  ),
)
const reference = computed(() => props.data.item.referencePrices?.rows[0])
const baselines = computed(() =>
  metrics.value
    ? ([
        ['Baseline 7', metrics.value.baselineWeekIsk],
        ['Baseline 30', metrics.value.baselineMonthIsk],
        ['Baseline 365', metrics.value.baselineYearIsk],
      ] as const)
    : [],
)
const exact = (value: string | null | undefined) =>
  value == null ? '—' : formatMarketWidgetDecimal(roundMarketWidgetDecimal(value, 2))
const describe = (metric: MarketWidgetMetricEvidence) =>
  metric.value === null ? marketWidgetUnavailable(metric) : null
const chartLabel = computed(() => {
  const first = points.value[0]?.date
  const unknown = gaps.value.reduce((total, gap) => total + gap.count, 0)
  if (!first || !through.value) return 'No daily history for this market yet'
  return `Daily average price and traded volume, ${first} to ${through.value}${unknown ? `, with ${unknown} unknown dates` : ''}`
})
</script>
<template>
  <div class="market-item-watch">
    <div v-if="metrics" class="market-widget-stats">
      <div>
        <span>Best bid</span>
        <strong
          :title="
            metrics.bestBidIsk.value
              ? `${formatMarketWidgetDecimal(metrics.bestBidIsk.value)} ISK`
              : undefined
          "
          >{{
            metrics.bestBidIsk.value === null
              ? describe(metrics.bestBidIsk)?.label
              : exact(metrics.bestBidIsk.value)
          }}</strong
        >
      </div>
      <div>
        <span>Best ask</span>
        <strong
          :title="
            metrics.bestAskIsk.value
              ? `${formatMarketWidgetDecimal(metrics.bestAskIsk.value)} ISK`
              : undefined
          "
          >{{
            metrics.bestAskIsk.value === null
              ? describe(metrics.bestAskIsk)?.label
              : exact(metrics.bestAskIsk.value)
          }}</strong
        >
      </div>
      <div>
        <span>Spread</span>
        <strong>{{
          spread?.percent ? `${roundMarketWidgetDecimal(spread.percent, 2)}%` : '—'
        }}</strong>
        <small v-if="spread">{{ exact(spread.isk) }}</small>
      </div>
    </div>
    <div class="market-item-watch-chart">
      <ul class="market-widget-legend" aria-hidden="true">
        <li><span class="market-legend-line" />Daily average</li>
        <li v-if="metrics?.baselineMonthIsk.value">
          <span class="market-legend-dash" />30-date baseline
        </li>
        <li><span class="market-legend-bar" />Traded units</li>
        <li><span class="market-legend-hatch" />Unknown dates</li>
      </ul>
      <MarketWidgetChart
        :points="points"
        :label="chartLabel"
        :height="260"
        :baseline="
          metrics?.baselineMonthIsk.value
            ? { label: 'B30', value: metrics.baselineMonthIsk.value }
            : null
        "
      />
      <p class="market-widget-caption">
        <template v-if="through"
          >Trading history through {{ marketWidgetUtcDate(through)
          }}<template v-if="stale"> · older than yesterday</template>.</template
        >
        <template v-else
          >No history for this market yet. Viewing a widget never starts collection.</template
        >
        <template v-for="gap in gaps" :key="gap.start">
          {{
            gap.start === gap.end
              ? marketWidgetUtcDate(gap.start)
              : `${marketWidgetUtcDate(gap.start)} – ${marketWidgetUtcDate(gap.end)}`
          }}
          not reported: shown as unknown, not as zero volume.</template
        >
        Today is excluded until the UTC day completes.
      </p>
    </div>
    <dl class="market-widget-facts">
      <div v-for="[label, metric] in baselines" :key="label">
        <dt>{{ label }}</dt>
        <dd :title="describe(metric)?.detail">
          {{ metric.value === null ? describe(metric)?.label : exact(metric.value)
          }}<span
            v-if="marketWidgetPartialWindow(metric)"
            class="market-widget-partial"
            :title="`Partial window: ${marketWidgetPartialWindow(metric)} dates observed`"
            >{{ marketWidgetPartialWindow(metric) }}</span
          >
        </dd>
      </div>
      <template v-if="reference">
        <div>
          <dt>Adjusted ref.</dt>
          <dd>
            {{
              reference.adjustedPriceIsk
                ? `${formatMarketWidgetDecimal(reference.adjustedPriceIsk)} ISK`
                : '—'
            }}
          </dd>
        </div>
        <div>
          <dt>Average ref.</dt>
          <dd>
            {{
              reference.averagePriceIsk
                ? `${formatMarketWidgetDecimal(reference.averagePriceIsk)} ISK`
                : '—'
            }}
          </dd>
        </div>
        <div>
          <dt>Ref. source</dt>
          <dd class="market-widget-muted">ESI · {{ reference.sourceHour.slice(11, 16) }} UTC</dd>
        </div>
      </template>
    </dl>
  </div>
</template>
<style scoped>
.market-item-watch-chart {
  padding: 0.75rem 1rem 0.25rem;
}
.market-widget-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 0.375rem 0.875rem;
  margin: 0 0 0.375rem;
  padding: 0;
  list-style: none;
  color: var(--ui-text-muted);
  font-size: 0.75rem;
}
.market-widget-legend li {
  display: flex;
  align-items: center;
  gap: 0.375rem;
}
.market-legend-line {
  width: 14px;
  height: 2px;
  background: var(--ui-primary);
}
.market-legend-dash {
  width: 14px;
  border-top: 1px dashed var(--ui-text);
}
.market-legend-bar {
  width: 12px;
  height: 10px;
  background: var(--ui-border-strong);
}
.market-legend-hatch {
  width: 12px;
  height: 10px;
  border: 1px solid var(--ui-text-muted);
  background: repeating-linear-gradient(
    45deg,
    color-mix(in srgb, var(--ui-text-muted) 45%, transparent) 0 2px,
    transparent 2px 5px
  );
}
</style>
