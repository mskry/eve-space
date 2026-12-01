<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { MarketWidgetPreset } from '../market-widget-adapters'
import type { MarketWidgetEntry } from '../market-widget-layout'
import { marketWidgetKindLabel, marketWidgetSizes } from '../market-widget-sizes'
const props = defineProps<{
  presets: readonly MarketWidgetPreset[]
  entries: readonly MarketWidgetEntry[]
  canManage: boolean
}>()
const emit = defineEmits<{ apply: [presetId: string, span: number] }>()
const open = defineModel<boolean>('open', { default: false })
const kind = ref('all')
const selected = ref('')
const size = ref('2')
const kinds = [
  { value: 'all', label: 'All' },
  { value: 'ranked-report', label: 'Ranked report' },
  { value: 'item-watch', label: 'Item watch' },
  { value: 'order-book', label: 'Order book' },
]
const sizes = marketWidgetSizes.map((value) => ({ value: String(value.span), label: value.label }))
const shown = computed(() =>
  props.presets.filter(
    (preset) =>
      preset.definition.enabled !== false &&
      (kind.value === 'all' || preset.definition.kind === kind.value),
  ),
)
const entry = (presetId: string) => props.entries.find((value) => value.presetId === presetId)
const current = computed(() => props.presets.find((preset) => preset.presetId === selected.value))
const full = computed(() => props.entries.length >= 24 && !entry(selected.value))
const pick = (presetId: string) => {
  selected.value = presetId
  size.value = String(entry(presetId)?.span ?? 2)
}
watch(open, (value) => {
  if (value && !props.presets.some((preset) => preset.presetId === selected.value))
    pick(shown.value[0]?.presetId ?? '')
})
const apply = () => {
  if (!current.value || full.value) return
  emit('apply', current.value.presetId, Number(size.value))
  open.value = false
}
</script>
<template>
  <UiDialog
    v-model:open="open"
    class="market-widget-library"
    title="Widget library"
    description="Market admins publish these presets. Each one is computed once per snapshot and shared by everyone."
    close-label="Close widget library"
  >
    <div class="market-widget-library-body">
      <div class="market-widget-library-list">
        <UiToggleGroup
          v-model="kind"
          label="Preset kind"
          :options="kinds"
          item-class="market-widget-chip"
        />
        <div class="market-widget-library-cards" role="group" aria-label="Published presets">
          <button
            v-for="preset in shown"
            :key="preset.presetId"
            type="button"
            class="market-widget-library-card"
            :aria-pressed="selected === preset.presetId"
            @click="pick(preset.presetId)"
          >
            <span class="market-widget-library-card-title">
              <strong>{{ preset.definition.title }}</strong>
              <small>{{ marketWidgetKindLabel(preset.definition.kind) }}</small>
            </span>
            <span
              class="market-widget-library-card-state"
              :data-added="Boolean(entry(preset.presetId))"
              >{{ entry(preset.presetId) ? 'On this dashboard' : 'Not added' }}</span
            >
          </button>
          <p v-if="!shown.length" class="market-widget-muted">No published presets of this kind.</p>
        </div>
        <p class="market-widget-muted">
          Can’t find an item or market? Ask a market admin to add it to a profile’s watch list.
          Opening the library never starts collection.
        </p>
        <NuxtLink v-if="canManage" class="market-widget-admin-link" to="/market/widgets#presets">
          New preset · admins only
        </NuxtLink>
      </div>
      <aside v-if="current" class="market-widget-library-options" aria-label="Display options">
        <span class="market-widget-eyebrow">Display options</span>
        <h3>{{ current.definition.title }}</h3>
        <div class="market-widget-field">
          <span id="market-widget-library-size">Size</span>
          <UiToggleGroup
            v-model="size"
            label="Size"
            :options="sizes"
            item-class="market-widget-segment"
          />
        </div>
        <p class="market-widget-hint">
          Columns, sort and group filter are set from the widget’s own display options once it is on
          your dashboard. These options change only how loaded rows look in your browser; the server
          does the same work no matter what you pick.
        </p>
        <p v-if="full" class="market-widget-muted">This dashboard already holds 24 widgets.</p>
      </aside>
    </div>
    <template #footer>
      <button type="button" class="market-widget-button" @click="open = false">Cancel</button>
      <button
        type="button"
        class="market-widget-button market-widget-button--primary"
        :disabled="!current || full"
        @click="apply"
      >
        {{ current && entry(current.presetId) ? 'Update widget' : 'Add to dashboard' }}
      </button>
    </template>
  </UiDialog>
</template>
<style>
.ui-dialog-content.market-widget-library {
  width: min(960px, calc(100vw - 32px));
}
.market-widget-library-body {
  display: flex;
  flex-wrap: wrap;
  gap: 1.25rem;
  align-items: flex-start;
}
.market-widget-library-list {
  display: flex;
  flex: 2 1 26rem;
  flex-direction: column;
  gap: 1rem;
  min-width: 0;
}
.market-widget-library-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 15rem), 1fr));
  gap: 0.75rem;
}
.market-widget-library-card {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  min-height: 6rem;
  padding: 0.875rem 1rem;
  font: inherit;
  text-align: left;
  color: var(--ui-text);
  background: var(--ui-surface-solid);
  border: 1px solid var(--ui-border);
  cursor: pointer;
}
.market-widget-library-card[aria-pressed='true'] {
  background: var(--ui-surface-raised);
  border-color: var(--ui-primary);
}
.market-widget-library-card-title {
  display: flex;
  justify-content: space-between;
  gap: 0.5rem;
  align-items: baseline;
}
.market-widget-library-card-title strong {
  font-size: 1.0625rem;
  font-weight: 500;
}
.market-widget-library-card-title small,
.market-widget-library-card-state {
  color: var(--ui-text-muted);
  font-size: 0.75rem;
  white-space: nowrap;
}
.market-widget-library-card-state {
  margin-top: auto;
}
.market-widget-library-card-state[data-added='true'] {
  color: var(--ui-primary);
}
.market-widget-library-options {
  display: flex;
  flex: 1 1 18rem;
  flex-direction: column;
  gap: 1rem;
  min-width: 0;
  padding: 1rem 1.125rem;
  background: var(--ui-surface-solid);
  border: 1px solid var(--ui-border);
}
.market-widget-library-options h3 {
  margin: -0.75rem 0 0;
  font-size: 1.375rem;
  font-weight: 500;
}
.market-widget-field {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
}
.market-widget-field > span:first-child {
  color: var(--ui-text-muted);
  font-size: 0.8125rem;
}
.market-widget-hint {
  margin: 0;
  padding: 0.75rem;
  color: var(--ui-text-muted);
  font-size: 0.8125rem;
  background: var(--ui-surface-raised);
}
.market-widget-admin-link {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  min-height: 2.75rem;
  padding: 0 1rem;
  color: var(--ui-accent, var(--ui-primary));
  text-decoration: none;
  border: 1px solid var(--ui-accent, var(--ui-primary));
}
</style>
<style src="../assets/market-widgets.css"></style>
