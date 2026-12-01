<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import {
  MarketWidgetPreviewDocument,
  type MarketIntelligenceSort,
  type MarketWidgetPreviewQuery,
} from '../market-graphql'
import type {
  MarketWidgetManagedPreset,
  MarketWidgetHealthProfile,
  MarketWidgetManagement,
} from '../useMarketWidgetManagement'
import { parseMarketWidgetId } from '../market-widget-ids'
import { marketField } from '../market-graphql-adapters'
import {
  compactMarketWidgetDecimal,
  formatMarketWidgetMetric,
  marketWidgetMetricLabel,
  marketWidgetMetricInfo,
  marketWidgetUnavailable,
} from '../market-widget-presentation'
import { marketWidgetKindLabel } from '../market-widget-sizes'
import { marketWidgetTemplates, type MarketWidgetRankedTemplate } from '../market-widget-templates'
import {
  marketCatalogueSearchIndexQuery,
  marketCatalogueTreeQuery,
  marketCategoryName,
} from '../market-catalogue-queries'
const props = defineProps<{
  preset: MarketWidgetManagedPreset | null
  profiles: readonly MarketWidgetHealthProfile[]
  allowed: boolean
  management: MarketWidgetManagement
  metrics: readonly {
    readonly id: MarketIntelligenceSort
    readonly formula: string
    readonly unit?: string
  }[]
  presetCount?: number
}>()
const emit = defineEmits<{ saved: []; cancel: [] }>()
const editSnapshot = props.management.beginPresetEdit(props.preset)
const execute = usePlatformGraphQL()
const title = ref(props.preset?.definition.title ?? '')
const kind = ref(props.preset?.definition.kind ?? 'ranked-report')
const profileId = ref(props.preset?.definition.profileId ?? '')
const enabled = ref(props.preset?.definition.enabled ?? true)
const previous = props.preset?.definition
const ranking = previous?.kind === 'ranked-report' ? previous.parameters : null
const typeId = ref(
  previous && previous.kind !== 'ranked-report' ? String(previous.parameters.typeId) : '',
)
const rowsPerSide = ref(previous?.kind === 'order-book' ? previous.parameters.rowsPerSide : 25)
const first = ref(ranking?.first ?? 25)
const minimumValue = ref(ranking?.minimumAverageDailyValueIsk ?? '5000000000')
const minimumOrders = ref(ranking?.minimumAverageDailyOrders ?? '5')
const minimumDays = ref(ranking?.minimumBaselineDays ?? 0)
const includeStale = ref(ranking?.includeStale ?? false)
const typeIds = ref(ranking?.typeIds.map(String) ?? [])
const groupIds = ref(ranking?.groupIds.map(String) ?? [])
const sort = ref<MarketIntelligenceSort>(ranking?.sort ?? 'averageDailyValueIsk')
const direction = ref<'ASC' | 'DESC'>(ranking?.direction ?? 'DESC')
const availableColumns = ref<MarketIntelligenceSort[]>(
  ranking?.availableColumns ?? ['averageDailyValueIsk', 'averageDailyOrders', 'bestAskIsk'],
)
const defaultColumns = ref<MarketIntelligenceSort[]>(
  ranking?.defaultColumns ?? ['averageDailyValueIsk', 'averageDailyOrders'],
)
const preview = ref<NonNullable<MarketWidgetPreviewQuery['market']>['intelligence']>(null)
const error = ref('')
const pending = ref(false)
const previewPending = ref(false)
const previewError = ref('')
const definition = () => {
  const common = { profileId: profileId.value, title: title.value, enabled: enabled.value }
  if (kind.value === 'item-watch')
    return {
      ...common,
      kind: 'item-watch' as const,
      parameters: { typeId: parseMarketWidgetId(typeId.value) },
    }
  if (kind.value === 'order-book')
    return {
      ...common,
      kind: 'order-book' as const,
      parameters: { typeId: parseMarketWidgetId(typeId.value), rowsPerSide: rowsPerSide.value },
    }
  return {
    ...common,
    kind: 'ranked-report' as const,
    parameters: {
      typeIds: typeIds.value.map(parseMarketWidgetId),
      groupIds: groupIds.value.map(parseMarketWidgetId),
      first: first.value,
      minimumAverageDailyValueIsk: minimumValue.value,
      minimumAverageDailyOrders: minimumOrders.value,
      minimumBaselineDays: minimumDays.value,
      includeStale: includeStale.value,
      sort: sort.value,
      direction: direction.value,
      availableColumns: availableColumns.value,
      defaultColumns: defaultColumns.value,
    },
  }
}
const save = async () => {
  if (!props.allowed || pending.value) return
  pending.value = true
  error.value = ''
  try {
    const outcome = await props.management.savePreset(editSnapshot, definition())
    if (outcome.status !== 'success') {
      error.value = outcome.message
      return
    }
    emit('saved')
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : 'Preset save failed.'
  } finally {
    pending.value = false
  }
}
let controller: AbortController | undefined
let timer: ReturnType<typeof setTimeout> | undefined
const loadPreview = async () => {
  controller?.abort()
  if (!props.allowed || kind.value !== 'ranked-report' || !profileId.value) {
    preview.value = null
    return
  }
  const current = new AbortController()
  controller = current
  previewPending.value = true
  previewError.value = ''
  try {
    const value = definition()
    if (value.kind !== 'ranked-report') return
    const {
      availableColumns: _available,
      defaultColumns: _defaults,
      ...parameters
    } = value.parameters
    const envelope = await execute(
      MarketWidgetPreviewDocument,
      {
        input: {
          ...parameters,
          generationId: null,
          after: null,
          profileId: value.profileId,
          typeIds: parameters.typeIds.map(String),
          groupIds: parameters.groupIds.map(String),
        },
      },
      current.signal,
    )
    if (!current.signal.aborted && props.allowed)
      preview.value = marketField(
        envelope,
        ['market', 'intelligence'],
        envelope.data?.market?.intelligence,
      )
  } catch (failure) {
    if (!current.signal.aborted) {
      preview.value = null
      previewError.value = failure instanceof Error ? failure.message : 'Preview unavailable.'
    }
  } finally {
    if (controller === current) previewPending.value = false
  }
}
watch(
  [
    profileId,
    kind,
    first,
    minimumValue,
    minimumOrders,
    minimumDays,
    includeStale,
    typeIds,
    groupIds,
    sort,
    direction,
    () => props.allowed,
  ],
  () => {
    clearTimeout(timer)
    controller?.abort()
    preview.value = null
    if (!props.allowed) {
      previewPending.value = false
      return
    }
    timer = setTimeout(loadPreview, 300)
  },
  { deep: true, immediate: true },
)
onBeforeUnmount(() => {
  clearTimeout(timer)
  controller?.abort()
})
const appliedTemplate = ref('')
// A template title gains the selection's market category ("Price movers: Minerals") until the
// admin types a title of their own.
const titleBase = ref<string | null>(null)
const treeOptions = marketCatalogueTreeQuery()
const searchIndexOptions = marketCatalogueSearchIndexQuery()
const catalogue = useQuery(() => ({
  ...treeOptions,
  enabled: import.meta.client && titleBase.value !== null,
}))
const catalogueIndex = useQuery(() =>
  searchIndexOptions(catalogue.data.value?.key ?? '', titleBase.value !== null),
)
const numericIds = (values: readonly string[]) =>
  values.map(Number).filter((value) => Number.isSafeInteger(value) && value > 0)
const category = computed(() =>
  marketCategoryName(
    numericIds(typeIds.value),
    numericIds(groupIds.value),
    catalogue.data.value?.tree.groups ?? [],
    catalogueIndex.data.value?.types ?? [],
  ),
)
watch([titleBase, category], ([base, name]) => {
  if (base !== null) title.value = name ? `${base}: ${name}` : base
})
const keepTitle = () => {
  titleBase.value = null
}
const applyTemplate = (template: MarketWidgetRankedTemplate) => {
  if (props.preset) return
  appliedTemplate.value = template.id
  kind.value = 'ranked-report'
  title.value = template.title
  titleBase.value = template.title
  if (!profileId.value) profileId.value = props.profiles[0]?.profile.profileId ?? ''
  first.value = template.first
  minimumValue.value = template.minimumAverageDailyValueIsk
  minimumOrders.value = template.minimumAverageDailyOrders
  minimumDays.value = template.minimumBaselineDays
  includeStale.value = template.includeStale
  typeIds.value = [...template.typeIds]
  groupIds.value = []
  sort.value = template.sort
  direction.value = template.direction
  availableColumns.value = [...template.availableColumns]
  defaultColumns.value = [...template.defaultColumns]
}
const previewMetrics = ['bestAskIsk', 'averageDailyValueIsk', 'averageDailyOrders'] as const
const kinds = (['ranked-report', 'item-watch', 'order-book'] as const).map((value) => ({
  value,
  label: marketWidgetKindLabel(value),
  description: {
    'ranked-report': 'Movers, spikes, underpriced, supply',
    'item-watch': 'Prices, baselines, history chart',
    'order-book': 'Top buy and sell orders',
  }[value],
  field: {
    'ranked-report': 'intelligence',
    'item-watch': 'intelligenceItem · history',
    'order-book': 'book · orders',
  }[value],
}))
const profileOptions = computed(() =>
  props.profiles.map((value) => ({
    value: value.profile.profileId,
    label: `Region ${value.profile.regionId} · ${value.profile.mode === 'watched-types' ? 'watched items' : value.profile.mode}`,
  })),
)
const sortOptions = computed(() =>
  props.metrics.map((metric) => ({
    value: metric.id,
    label: `${marketWidgetMetricInfo(metric.id)?.group ?? 'Metric'} · ${marketWidgetMetricLabel(metric.id, false)}`,
  })),
)
const sortDefinition = computed(() => props.metrics.find((metric) => metric.id === sort.value))
const directionValue = computed({
  get: () => direction.value,
  set: (value: string) => {
    direction.value = value === 'ASC' ? 'ASC' : 'DESC'
  },
})
const rowChoices = computed(() =>
  [...new Set([10, 25, 50, 100, first.value])]
    .toSorted((left, right) => left - right)
    .map((value) => ({ value: String(value), label: String(value) })),
)
const rowsValue = computed({
  get: () => String(first.value),
  set: (value: string) => {
    first.value = Number(value)
  },
})
const minimumChoices = [
  ['Any', '0'],
  ['100M', '100000000'],
  ['1B', '1000000000'],
  ['5B · default', '5000000000'],
  ['25B', '25000000000'],
].map(([label, value]) => ({ label: label!, value: value! }))
const minimumChoice = computed({
  get: () => minimumChoices.find((choice) => choice.value === minimumValue.value)?.value ?? '',
  set: (value: string) => {
    if (value) minimumValue.value = value
  },
})
const coverageChoices = [
  { value: '0', label: 'Any observed history' },
  { value: '30', label: 'At least 30 observed dates' },
  { value: '365', label: 'At least 365 observed dates' },
]
const coverageValue = computed({
  get: () => String(minimumDays.value),
  set: (value: string) => {
    minimumDays.value = Number(value)
  },
})
const toggleColumn = (id: MarketIntelligenceSort, target: 'available' | 'default', on: boolean) => {
  const selected = target === 'available' ? availableColumns : defaultColumns
  selected.value = on ? [...selected.value, id] : selected.value.filter((value) => value !== id)
  if (target === 'available')
    defaultColumns.value = defaultColumns.value.filter((value) =>
      availableColumns.value.includes(value),
    )
}
const previewQuery = computed(() => {
  const value = definition()
  if (value.kind !== 'ranked-report') return ''
  const p = value.parameters
  return [
    'market {',
    '  intelligence(input: {',
    `    profileId: "${value.profileId || '<profile>'}"`,
    p.typeIds.length ? `    typeIds: [${p.typeIds.join(', ')}]` : '',
    p.groupIds.length ? `    groupIds: [${p.groupIds.join(', ')}]` : '',
    `    sort: ${p.sort}`,
    `    direction: ${p.direction}`,
    `    first: ${p.first}`,
    `    minimumAverageDailyValueIsk: "${p.minimumAverageDailyValueIsk}"`,
    `    minimumAverageDailyOrders: "${p.minimumAverageDailyOrders}"`,
    `    minimumBaselineDays: ${p.minimumBaselineDays}`,
    `    includeStale: ${p.includeStale}`,
    '  }) { generation { id } rows { … } }',
    '}',
  ]
    .filter(Boolean)
    .join('\n')
})
</script>
<template>
  <form class="market-widget-preset-editor" @submit.prevent="save">
    <header class="market-preset-editor-header">
      <div class="market-preset-editor-title">
        <h2>{{ preset ? 'Edit preset' : 'New preset' }}</h2>
        <span class="market-management-badge">Market admin</span>
      </div>
      <div class="market-widget-actions">
        <button
          type="button"
          class="market-widget-button"
          :disabled="pending"
          @click="emit('cancel')"
        >
          Cancel
        </button>
        <button
          type="submit"
          class="market-widget-button market-widget-button--primary"
          :disabled="!allowed || pending"
        >
          Save preset
        </button>
      </div>
    </header>
    <p v-if="!allowed" class="market-widget-muted">Market management permission is required.</p>
    <p class="market-preset-editor-intro">
      Presets are the only queries members can run. Each preset is computed
      <strong>once per report snapshot</strong>, cached, and shared by every dashboard that uses
      it.<span v-if="presetCount !== undefined"> {{ presetCount }} of 24 preset slots used.</span>
    </p>
    <output v-if="error" class="market-preset-editor-error">{{ error }}</output>
    <div
      v-if="!preset"
      class="market-preset-templates"
      role="group"
      aria-label="Start from a template"
    >
      <span class="market-widget-eyebrow">Start from</span>
      <button
        v-for="template in marketWidgetTemplates"
        :key="template.id"
        type="button"
        class="market-widget-chip"
        :aria-pressed="appliedTemplate === template.id"
        :disabled="!allowed || pending"
        @click="applyTemplate(template)"
      >
        {{ template.title }} <small>· {{ template.description }}</small>
      </button>
    </div>
    <div class="market-preset-editor-layout">
      <fieldset class="market-preset-editor-form" :disabled="!allowed || pending">
        <fieldset class="market-preset-section">
          <legend>1 · Widget type</legend>
          <div class="market-preset-kinds">
            <label
              v-for="option in kinds"
              :key="option.value"
              class="market-preset-kind"
              :data-selected="kind === option.value"
            >
              <input
                v-model="kind"
                type="radio"
                name="market-preset-kind"
                :value="option.value"
                :disabled="Boolean(preset)"
              />
              <strong>{{ option.label }}</strong>
              <span>{{ option.description }}</span>
              <code>{{ option.field }}</code>
            </label>
          </div>
          <p v-if="preset" class="market-widget-muted">
            A preset’s type and market cannot change. Create a new preset to use another.
          </p>
        </fieldset>

        <fieldset class="market-preset-section">
          <legend>2 · Market</legend>
          <div class="market-preset-row">
            <div class="market-preset-grow">
              <UiSelect
                v-model="profileId"
                label="Market profile"
                placeholder="Choose a profile"
                :options="profileOptions"
                :disabled="Boolean(preset)"
              />
            </div>
            <label class="market-preset-input">
              <span>Widget title</span>
              <input v-model="title" required maxlength="120" @input="keepTitle" />
            </label>
          </div>
          <p class="market-widget-muted">
            Station profiles filter the order book to one station. Baselines, volume and days of
            supply still use the region’s trade history.
          </p>
          <UiSwitch v-model="enabled" label="Published and available" />
        </fieldset>

        <template v-if="kind === 'ranked-report'">
          <fieldset class="market-preset-section">
            <legend>3 · Ranking</legend>
            <div class="market-preset-row">
              <div class="market-preset-grow">
                <UiSelect v-model="sort" label="Sort by metric" :options="sortOptions" />
              </div>
              <div class="market-widget-field">
                <span>Direction</span>
                <UiToggleGroup
                  v-model="directionValue"
                  label="Direction"
                  :options="[
                    { value: 'ASC', label: 'Ascending' },
                    { value: 'DESC', label: 'Descending' },
                  ]"
                  item-class="market-widget-segment"
                />
              </div>
            </div>
            <div class="market-widget-hint">
              <strong>{{ sort }}</strong>
              <template v-if="sortDefinition">
                · {{ sortDefinition.formula
                }}<template v-if="sortDefinition.unit">
                  · {{ sortDefinition.unit }}</template
                ></template
              >
            </div>
            <div class="market-widget-field">
              <span>Rows computed per snapshot</span>
              <UiToggleGroup
                v-model="rowsValue"
                label="Rows computed per snapshot"
                :options="rowChoices"
                item-class="market-widget-chip"
              />
              <small class="market-widget-muted"
                >Members see only these rows. They can sort and filter them in the browser but can’t
                load more. Maximum 100.</small
              >
            </div>
          </fieldset>

          <fieldset class="market-preset-section">
            <legend>4 · Filters</legend>
            <UiTagsInput v-model="typeIds" label="Type selectors" />
            <UiTagsInput v-model="groupIds" label="Group selectors" />
            <div class="market-widget-field">
              <span>Minimum average daily value</span>
              <UiToggleGroup
                v-model="minimumChoice"
                label="Minimum average daily value presets"
                :options="minimumChoices"
                item-class="market-widget-chip"
              />
            </div>
            <div class="market-preset-row">
              <UiDecimalField
                v-model="minimumValue"
                label="Minimum average daily value in ISK"
                required
              />
              <UiDecimalField
                v-model="minimumOrders"
                label="Minimum average daily orders"
                required
              />
            </div>
            <div class="market-widget-field">
              <span>Baseline coverage</span>
              <UiToggleGroup
                v-model="coverageValue"
                label="Baseline coverage"
                :options="coverageChoices"
                item-class="market-widget-chip"
              />
            </div>
            <UiSwitch v-model="includeStale" label="Include items with stale evidence" />
            <small class="market-widget-muted"
              >Stale rows are labelled with the age of their book or history.</small
            >
          </fieldset>

          <fieldset class="market-preset-section">
            <legend>5 · Columns <span>(members can hide any)</span></legend>
            <div class="market-widget-field">
              <span>Available to members</span>
              <div class="market-widget-display-columns">
                <UiToggle
                  v-for="metric in metrics"
                  :key="metric.id"
                  :model-value="availableColumns.includes(metric.id)"
                  :label="`Offer ${marketWidgetMetricLabel(metric.id, false)}`"
                  @update:model-value="toggleColumn(metric.id, 'available', $event)"
                  >{{ marketWidgetMetricLabel(metric.id) }}</UiToggle
                >
              </div>
            </div>
            <div class="market-widget-field">
              <span>Shown by default</span>
              <div class="market-widget-display-columns">
                <UiToggle
                  v-for="column in availableColumns"
                  :key="column"
                  :model-value="defaultColumns.includes(column)"
                  :label="`Show ${marketWidgetMetricLabel(column, false)} by default`"
                  @update:model-value="toggleColumn(column, 'default', $event)"
                  >{{ marketWidgetMetricLabel(column) }}</UiToggle
                >
              </div>
            </div>
          </fieldset>
        </template>
        <fieldset v-else class="market-preset-section">
          <legend>3 · Item</legend>
          <div class="market-preset-row">
            <label class="market-preset-input">
              <span>Published type ID</span>
              <input v-model="typeId" inputmode="numeric" required />
            </label>
            <label v-if="kind === 'order-book'" class="market-preset-input">
              <span>Rows per side</span>
              <input v-model.number="rowsPerSide" type="number" min="1" max="25" />
            </label>
          </div>
        </fieldset>
      </fieldset>

      <aside class="market-preset-preview">
        <section
          v-if="allowed && kind === 'ranked-report'"
          aria-label="Live ranking preview"
          class="market-preset-preview-card"
        >
          <span class="market-widget-eyebrow">
            Preview<template v-if="preview?.generation">
              · snapshot {{ preview.generation.anchorDate }}</template
            >
            · what members receive
          </span>
          <div class="market-preset-preview-widget">
            <header>
              <h3>{{ title || 'Untitled preset' }}</h3>
              <p>
                {{ marketWidgetMetricLabel(sort, false) }} ·
                {{ direction === 'ASC' ? 'ascending' : 'descending' }}
              </p>
            </header>
            <output v-if="previewPending" class="market-widget-muted">Updating preview…</output>
            <output v-if="previewError" class="market-preset-editor-error">{{
              previewError
            }}</output>
            <div v-if="preview?.rows.length" class="market-widget-table">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Item</th>
                    <th scope="col">Lowest ask</th>
                    <th scope="col">Avg daily value</th>
                    <th scope="col">Avg daily orders</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in preview.rows" :key="row.typeId">
                    <th scope="row">{{ row.name }}</th>
                    <td v-for="metric in previewMetrics" :key="metric">
                      {{
                        row.metrics[metric].value === null
                          ? marketWidgetUnavailable(row.metrics[metric]).label
                          : formatMarketWidgetMetric(metric, row.metrics[metric].value)
                      }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div v-else-if="preview" class="market-widget-empty">
              <strong>No items pass these filters</strong>
              <p>
                The thresholds ({{ compactMarketWidgetDecimal(minimumValue) }} ISK/day,
                {{ minimumOrders }} orders/day) may suit only liquid markets. Lower them to rank
                quieter items.
              </p>
            </div>
            <footer v-if="preview" class="market-widget-footer">
              <span
                >{{ preview.rows.length }} shown · {{ preview.total }} matching items · stale
                {{ includeStale ? 'included' : 'excluded' }}</span
              >
            </footer>
          </div>
          <div class="market-preset-query">
            <span class="market-widget-eyebrow">Preset query · runs once per generation</span>
            <pre>{{ previewQuery }}</pre>
          </div>
          <p class="market-widget-muted">
            Preview is for managers. Publishing doesn’t start collection: the worker computes this
            preset after each snapshot publishes, and members read the cached result.
          </p>
        </section>
        <p v-else-if="allowed" class="market-widget-hint">
          Item watch and order book presets read the stored book and history for one item. Members
          never trigger collection or ranking.
        </p>
      </aside>
    </div>
  </form>
</template>
<style src="../assets/market-widgets.css"></style>
<style scoped>
.market-widget-preset-editor {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  padding: 1.25rem;
  background: var(--ui-surface);
  border: 1px solid var(--ui-primary);
}
.market-preset-editor-header {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem;
  align-items: center;
  justify-content: space-between;
}
.market-preset-editor-header button {
  min-height: 2.75rem;
}
.market-preset-editor-title {
  display: flex;
  gap: 0.75rem;
  align-items: center;
}
.market-preset-editor-title h2 {
  margin: 0;
  font-size: 1.75rem;
  font-weight: 300;
}
.market-management-badge {
  padding: 0.1875rem 0.5rem;
  color: var(--ui-accent, var(--ui-primary));
  font-size: 0.75rem;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  border: 1px solid var(--ui-accent, var(--ui-primary));
}
.market-preset-editor-intro {
  margin: 0;
  padding: 0.75rem 1rem;
  font-size: 0.875rem;
  background: var(--ui-surface-solid);
  border: 1px solid var(--ui-border);
}
.market-preset-editor-intro strong {
  font-weight: 600;
}
.market-preset-templates {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
}
.market-preset-templates small {
  color: var(--ui-text-muted);
}
.market-preset-editor-error {
  color: var(--ui-danger);
}
.market-preset-editor-layout {
  display: flex;
  flex-wrap: wrap;
  gap: 1.5rem;
  align-items: flex-start;
}
.market-preset-editor-form {
  display: flex;
  flex: 1 1 32rem;
  flex-direction: column;
  gap: 1.5rem;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}
.market-preset-section {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin: 0;
  padding: 0;
  border: 0;
}
.market-preset-section legend {
  padding: 0 0 0.625rem;
  color: var(--ui-text-muted);
  font-size: 0.75rem;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}
.market-preset-section legend span {
  letter-spacing: 0;
  text-transform: none;
}
.market-preset-kinds {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
  gap: 0.5rem;
}
.market-preset-kind {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  min-height: 4.75rem;
  padding: 0.625rem 0.75rem;
  background: var(--ui-control);
  border: 1px solid var(--ui-border-strong);
  cursor: pointer;
}
.market-preset-kind[data-selected='true'] {
  background: color-mix(in srgb, var(--ui-primary) 12%, var(--ui-control));
  border-color: var(--ui-primary);
}
.market-preset-kind:has(input:focus-visible) {
  outline: var(--ui-focus-ring-width, 2px) solid var(--ui-focus-ring, var(--ui-primary));
}
.market-preset-kind input {
  position: absolute;
  opacity: 0;
}
.market-preset-kind strong {
  font-weight: 500;
}
.market-preset-kind span {
  color: var(--ui-text-muted);
  font-size: 0.8125rem;
}
.market-preset-kind code {
  color: var(--ui-text-faint, var(--ui-text-muted));
  font-family: var(--ui-font-mono);
  font-size: 0.6875rem;
}
.market-preset-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  align-items: flex-end;
}
.market-preset-row > * {
  flex: 1 1 11rem;
}
.market-preset-grow {
  flex: 2 1 17rem;
}
.market-preset-input {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}
.market-preset-input span {
  color: var(--ui-text-muted);
  font-size: 0.8125rem;
}
.market-preset-input input {
  min-height: 2.75rem;
  padding: 0 0.75rem;
  font: inherit;
  color: var(--ui-text);
  background: var(--ui-control);
  border: 1px solid var(--ui-border-strong);
  box-sizing: border-box;
}
.market-preset-preview {
  display: flex;
  flex: 1 1 26rem;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
}
.market-preset-preview-card {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}
.market-preset-preview-widget {
  background: var(--ui-surface-solid);
  border: 1px solid var(--ui-border);
}
.market-preset-preview-widget header {
  padding: 0.875rem 1rem 0.625rem;
  border-bottom: 1px solid var(--ui-border);
}
.market-preset-preview-widget h3 {
  margin: 0;
  font-size: 1.125rem;
  font-weight: 500;
}
.market-preset-preview-widget header p {
  margin: 0;
  color: var(--ui-text-muted);
  font-size: 0.8125rem;
}
.market-preset-preview-widget output {
  display: block;
  padding: 0.5rem 1rem;
}
.market-preset-query {
  padding: 0.75rem 0.875rem;
  background: var(--ui-control);
  border: 1px solid var(--ui-border);
}
.market-preset-query pre {
  margin: 0.375rem 0 0;
  color: var(--ui-text-muted);
  font-family: var(--ui-font-mono);
  font-size: 0.78125rem;
  line-height: 1.55;
  white-space: pre-wrap;
}
</style>
