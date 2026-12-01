<script setup lang="ts">
import { computed, ref } from 'vue'
import type { MarketWidgetData } from '../useMarketWidgetData'
import {
  compactMarketWidgetDecimal,
  formatMarketWidgetDecimal,
  marketWidgetAge,
  marketWidgetBookMoved,
  marketWidgetBuyRange,
  marketWidgetCumulativeDepth,
  marketWidgetShortPlace,
  roundMarketWidgetDecimal,
} from '../market-widget-presentation'
const props = defineProps<{
  data: Extract<MarketWidgetData, { kind: 'order-book' }>
  now: number
}>()
const show = ref('both')
const showOptions = [
  { value: 'both', label: 'Both' },
  { value: 'sell', label: 'For sale' },
  { value: 'buy', label: 'Wanted' },
]
const summary = computed(() => props.data.view?.book.summary)
const moved = computed(
  () => props.data.view && marketWidgetBookMoved(props.data.view.book, props.now),
)
const age = computed(() =>
  marketWidgetAge(props.data.view?.book.observation?.validatedAt, props.now),
)
const expires = (iso: string) => {
  const days = Math.max(0, Math.round((Date.parse(iso) - props.now) / 86400000))
  return days === 1 ? '1 day' : `${days} days`
}
const sides = computed(() =>
  props.data.view
    ? [
        {
          side: 'sell',
          label: 'For sale',
          order: 'cheapest first',
          page: props.data.view.sell,
          total: summary.value!.sellUnits5Percent,
          depth: marketWidgetCumulativeDepth(
            props.data.view.sell.rows.map((row) => row.volumeRemain),
            summary.value!.sellUnits5Percent,
          ),
        },
        {
          side: 'buy',
          label: 'Wanted',
          order: 'highest offer first',
          page: props.data.view.buy,
          total: summary.value!.buyUnits5Percent,
          depth: marketWidgetCumulativeDepth(
            props.data.view.buy.rows.map((row) => row.volumeRemain),
            summary.value!.buyUnits5Percent,
          ),
        },
      ].filter((value) => show.value === 'both' || show.value === value.side)
    : [],
)
const price = (value: string | null | undefined) =>
  value == null ? '—' : formatMarketWidgetDecimal(roundMarketWidgetDecimal(value, 2))
</script>
<template>
  <div class="market-order-book">
    <UiStatePanel v-if="!data.view" compact title="No prices yet">
      <p>
        A complete published order book is not available yet. Viewing a widget never starts
        collection; a market admin adds items to a watch list.
      </p>
    </UiStatePanel>
    <template v-else>
      <div class="market-order-book-toolbar">
        <p class="market-widget-freshness" :data-moved="Boolean(moved)">
          Updated {{ age }}<template v-if="moved"> · prices may have moved</template>
        </p>
        <UiToggleGroup
          v-model="show"
          label="Show orders"
          :options="showOptions"
          item-class="market-widget-segment"
        />
      </div>
      <div class="market-widget-stats">
        <div>
          <span>Cheapest to buy</span>
          <strong data-tone="bad">{{ price(summary?.bestAskIsk) }} <small>ISK</small></strong>
        </div>
        <div>
          <span>Best price to sell</span>
          <strong data-tone="good">{{ price(summary?.bestBidIsk) }} <small>ISK</small></strong>
        </div>
        <div>
          <span>Gap between them</span>
          <strong
            >{{ summary?.spreadPercent ? roundMarketWidgetDecimal(summary.spreadPercent, 2) : '—'
            }}<small>%</small></strong
          >
        </div>
        <div>
          <span>For sale within 5% of cheapest</span>
          <strong :title="`${formatMarketWidgetDecimal(summary?.sellUnits5Percent)} units for sale`"
            >{{ compactMarketWidgetDecimal(summary?.sellUnits5Percent) }}
            <small>units</small></strong
          >
        </div>
        <div>
          <span>Wanted within 5% of best offer</span>
          <strong :title="`${formatMarketWidgetDecimal(summary?.buyUnits5Percent)} units wanted`"
            >{{ compactMarketWidgetDecimal(summary?.buyUnits5Percent) }}
            <small>units</small></strong
          >
        </div>
      </div>
      <div class="market-order-book-sides">
        <section v-for="side in sides" :key="side.side" :data-side="side.side">
          <h4>
            <span>{{ side.label }}</span
            ><small>{{ side.order }}</small>
          </h4>
          <ol>
            <li
              v-for="(order, index) in side.page.rows"
              :key="order.orderId"
              :title="`${order.locationName ?? `Location ${order.locationId}`} · ${formatMarketWidgetDecimal(order.volumeRemain)} units · expires in ${expires(order.expiryAt)}`"
            >
              <span class="market-order-depth" :style="{ width: `${side.depth[index]}%` }" />
              <span class="market-order-price">{{ price(order.price) }}</span>
              <span class="market-order-place">
                <span>
                  <UiSystemSecurityStatus
                    v-if="order.solarSystemSecurityStatus !== null"
                    :value="order.solarSystemSecurityStatus"
                  />
                  <span class="market-book-place">{{
                    marketWidgetShortPlace(order.locationName, order.locationId)
                  }}</span>
                </span>
                <small v-if="order.side === 'buy'">{{ marketWidgetBuyRange(order.range) }}</small>
                <span class="ui-visually-hidden">
                  {{ order.locationName ?? `Location ${order.locationId}` }}, expires in
                  {{ expires(order.expiryAt) }}</span
                >
              </span>
              <span class="market-order-quantity">
                <span :title="`${formatMarketWidgetDecimal(order.volumeRemain)} units`">{{
                  compactMarketWidgetDecimal(order.volumeRemain, 0)
                }}</span>
                <small v-if="order.side === 'buy' && order.minimumVolume !== '1'"
                  >min {{ compactMarketWidgetDecimal(order.minimumVolume, 0) }}</small
                >
              </span>
            </li>
          </ol>
          <p v-if="!side.page.rows.length" class="market-widget-muted">
            No {{ side.side === 'sell' ? 'sell' : 'buy' }} offers in this book.
          </p>
          <p v-if="side.page.hasMore" class="market-widget-caption">
            Showing the first {{ side.page.rows.length }} offers. Summary totals include the
            complete book.
          </p>
        </section>
      </div>
      <footer class="market-widget-footer">
        <span
          >Shaded bars show how much is available up to each price. Hover or focus a row for the
          full station name and expiry.</span
        >
      </footer>
    </template>
  </div>
</template>
<style scoped>
.market-order-book-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 1rem;
  align-items: center;
  justify-content: space-between;
  padding: 0.625rem 1rem;
  border-bottom: 1px solid var(--ui-border);
}
.market-order-book-sides {
  display: flex;
  flex-wrap: wrap;
}
.market-order-book-sides section {
  flex: 1 1 18rem;
  min-width: 0;
}
.market-order-book-sides section + section {
  border-left: 1px solid var(--ui-border);
}
.market-order-book-sides h4 {
  display: flex;
  justify-content: space-between;
  margin: 0;
  padding: 0.625rem 1rem 0.375rem;
  font-size: 0.8125rem;
  font-weight: 500;
}
.market-order-book-sides [data-side='sell'] h4 span {
  color: var(--ui-warning);
}
.market-order-book-sides [data-side='buy'] h4 span {
  color: var(--ui-primary);
}
.market-order-book-sides h4 small {
  color: var(--ui-text-muted);
  font-weight: 400;
}
ol {
  margin: 0;
  padding: 0;
  list-style: none;
}
li {
  position: relative;
  display: grid;
  grid-template-columns: minmax(4rem, auto) minmax(0, 1fr) auto;
  gap: 0.625rem;
  align-items: center;
  padding: 0.5rem 1rem;
  border-top: 1px solid var(--ui-border);
  font-size: 0.875rem;
}
li > :not(.market-order-depth) {
  position: relative;
}
.market-order-depth {
  position: absolute;
  inset: 0 auto 0 0;
}
[data-side='sell'] .market-order-depth {
  background: color-mix(in srgb, var(--ui-warning) 9%, transparent);
}
[data-side='buy'] .market-order-depth {
  background: color-mix(in srgb, var(--ui-primary) 8%, transparent);
}
.market-order-price,
.market-order-quantity {
  font-family: var(--ui-font-mono);
  font-variant-numeric: tabular-nums;
}
.market-order-place {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.market-order-place > span:first-child {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
}
.market-book-place {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.market-order-place small,
.market-order-quantity small {
  color: var(--ui-text-muted);
  font-size: 0.75rem;
}
.market-order-quantity {
  display: flex;
  flex-direction: column;
  text-align: right;
}
</style>
