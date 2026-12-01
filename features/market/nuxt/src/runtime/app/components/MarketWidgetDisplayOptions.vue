<script setup lang="ts">
import { computed } from 'vue'
import type { MarketWidgetDefinition } from '../market-widget-adapters'
import type { MarketWidgetEntry } from '../market-widget-layout'
import { marketWidgetMetricLabel } from '../market-widget-presentation'
const props = defineProps<{
  title: string
  entry: MarketWidgetEntry
  definition: MarketWidgetDefinition | null
}>()
const emit = defineEmits<{ display: [entry: MarketWidgetEntry] }>()
const available = computed(() =>
  props.definition?.kind === 'ranked-report'
    ? (props.definition.parameters.availableColumns ?? [])
    : [],
)
const toggle = (key: string) => {
  const visible = props.entry.columns.includes(key)
  const columns = visible
    ? props.entry.columns.filter((value) => value !== key)
    : available.value.filter((column) => column === key || props.entry.columns.includes(column))
  if (columns.length) emit('display', { ...props.entry, columns })
}
</script>
<template>
  <UiPopover align="end" close-label="Close display options">
    <template #trigger>
      <button type="button" :aria-label="`Display options for ${title}`">
        <svg
          width="16"
          height="16"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.4"
          aria-hidden="true"
        >
          <path d="M2 4h7M12 4h2M2 12h2M7 12h7" />
          <circle cx="10.5" cy="4" r="1.5" />
          <circle cx="5.5" cy="12" r="1.5" />
        </svg>
      </button>
    </template>
    <template #close>
      <svg
        width="12"
        height="12"
        viewBox="0 0 12 12"
        fill="none"
        stroke="currentColor"
        stroke-width="1.6"
        aria-hidden="true"
      >
        <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
      </svg>
    </template>
    <div class="market-widget-display-options">
      <header>
        <span class="market-widget-eyebrow">Display options</span>
        <strong>{{ title }}</strong>
      </header>
      <fieldset v-if="available.length">
        <legend>Visible columns</legend>
        <div class="market-widget-display-columns">
          <button
            v-for="column in available"
            :key="column"
            type="button"
            class="market-widget-column"
            :aria-pressed="entry.columns.includes(column)"
            :aria-label="`Show ${marketWidgetMetricLabel(column, false)}`"
            :disabled="entry.columns.length === 1 && entry.columns.includes(column)"
            @click="toggle(column)"
          >
            <svg
              width="12"
              height="12"
              viewBox="0 0 12 12"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              aria-hidden="true"
            >
              <path d="M2.5 6.5 5 9l4.5-6" />
            </svg>
            {{ marketWidgetMetricLabel(column, false) }}
          </button>
        </div>
      </fieldset>
      <p class="market-widget-display-note">
        Sort by clicking a column heading. These choices only change how rows look in this browser.
      </p>
    </div>
  </UiPopover>
</template>
<style src="../assets/market-widgets.css"></style>
<style>
.market-widget-display-options {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  width: min(20rem, calc(100vw - 48px));
  padding: 1rem 1.125rem 1.125rem;
  font-size: 0.875rem;
}
.market-widget-display-options header {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  padding-right: 2.5rem;
}
.market-widget-display-options header strong {
  font-size: 1.125rem;
  font-weight: 500;
}
.market-widget-display-options fieldset {
  margin: 0;
  padding: 0;
  border: 0;
}
.market-widget-display-options legend {
  margin-bottom: 0.5rem;
  color: var(--ui-text-muted);
  font-size: 0.8125rem;
}
.market-widget-display-columns {
  display: flex;
  flex-wrap: wrap;
  gap: 0.375rem;
}
.market-widget-column {
  display: inline-flex;
  gap: 0.375rem;
  align-items: center;
  min-height: 2rem;
  padding: 0 0.625rem;
  font: inherit;
  color: var(--ui-text-muted);
  background: transparent;
  border: 1px solid var(--ui-border-strong);
  cursor: pointer;
}
.market-widget-column svg {
  visibility: hidden;
}
.market-widget-column[aria-pressed='true'] {
  color: var(--ui-text);
  border-color: var(--ui-primary);
  background: color-mix(in srgb, var(--ui-primary) 10%, transparent);
}
.market-widget-column[aria-pressed='true'] svg {
  visibility: visible;
  color: var(--ui-primary);
}
.market-widget-column:disabled {
  cursor: not-allowed;
}
.market-widget-display-note {
  margin: 0;
  color: var(--ui-text-muted);
  font-size: 0.8125rem;
  line-height: 1.4;
}
</style>
