<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import { computed, ref, watch } from 'vue'
import { MarketWidgetDefinitionsDocument } from '../market-graphql'
import { marketWidgetQueryOptions } from '../market-widget-query-options'
import { marketField } from '../market-graphql-adapters'
import { marketWidgetKindLabel } from '../market-widget-sizes'
import {
  useMarketWidgetManagement,
  type MarketWidgetManagedPreset,
} from '../useMarketWidgetManagement'
import MarketWidgetPresetEditor from '../components/MarketWidgetPresetEditor.vue'
import MarketWidgetHealth from '../components/MarketWidgetHealth.vue'
definePageMeta({ layout: 'headerless', title: 'Market widget management' })
useHead({ title: 'Market widget management · EVE Space' })
const management = useMarketWidgetManagement()
const execute = usePlatformGraphQL()
const definitions = useQuery(() =>
  marketWidgetQueryOptions(
    'MarketWidgetDefinitions',
    [],
    import.meta.client && management.allowed.value,
    async ({ signal }) => {
      const envelope = await execute(MarketWidgetDefinitionsDocument, {}, signal)
      return marketField(
        envelope,
        ['market', 'intelligenceMetricDefinitions'],
        envelope.data?.market?.intelligenceMetricDefinitions,
      )
    },
  ),
)
const editing = ref(false)
const editSession = ref(0)
const selected = ref<MarketWidgetManagedPreset | null>(null)
const presets = computed(() => management.configuration.data.value?.presets ?? [])
const profiles = computed(() => management.health.data.value?.profiles ?? [])
const availableDefaults = computed(() =>
  presets.value.filter((preset) => preset.definition.enabled),
)
const withdrawnDefaults = computed(() =>
  management.defaultEntries.value
    .filter((id) => !availableDefaults.value.some((preset) => preset.presetId === id))
    .map((id) => ({
      presetId: id,
      title:
        presets.value.find((preset) => preset.presetId === id)?.definition.title ??
        'Deleted preset',
    })),
)
const edit = (preset: MarketWidgetManagedPreset | null) => {
  editSession.value++
  selected.value = preset
  editing.value = true
}
watch(management.editContext, () => {
  editing.value = false
  selected.value = null
})
const saved = () => {
  editing.value = false
}
const changeDefault = (presetId: string, event: Event) => {
  if (event.target instanceof HTMLInputElement)
    management.selectDefault(presetId, event.target.checked)
}
const profileLabel = (profileId: string) => {
  const value = profiles.value.find((entry) => entry.profile.profileId === profileId)
  return value ? `Region ${value.profile.regionId}` : 'Unknown profile'
}
const defaultPosition = (presetId: string) => management.defaultEntries.value.indexOf(presetId) + 1
</script>
<template>
  <main class="market-widget-management">
    <header class="market-management-header">
      <div>
        <NuxtLink
          class="market-management-back"
          :to="{ path: '/market', query: { section: 'dashboards' } }"
          >← Market dashboards</NuxtLink
        >
        <div class="market-management-title">
          <h1>Market data</h1>
          <span class="market-management-badge">Market admin</span>
        </div>
      </div>
      <div v-if="management.allowed.value" class="market-management-commands">
        <button type="button" class="market-widget-button" @click="management.refresh">
          Refresh health and definitions
        </button>
        <button
          type="button"
          class="market-widget-button market-widget-button--primary"
          :disabled="presets.length >= 24"
          @click="edit(null)"
        >
          New preset
        </button>
      </div>
    </header>
    <nav
      v-if="management.allowed.value"
      class="market-management-nav"
      aria-label="Market administration"
    >
      <a href="#data-health">Data health</a>
      <a href="#profiles">Profiles and watch lists</a>
      <a href="#presets">Presets</a>
    </nav>
    <UiStatePanel
      v-if="!management.allowed.value"
      title="Market management permission is required."
      role="status"
    >
      <p>Ask an organization administrator for the market.manage permission.</p>
      <template #action>
        <button
          type="button"
          class="market-widget-button"
          :disabled="!management.canRefresh.value"
          @click="management.refresh"
        >
          Recheck management access
        </button>
      </template>
    </UiStatePanel>
    <output
      v-if="management.outcome.value"
      class="market-management-outcome"
      :data-status="management.outcome.value.status"
      >{{ management.outcome.value.message }}</output
    >
    <template v-if="management.allowed.value">
      <output
        v-if="management.configuration.error.value || management.health.error.value"
        class="market-management-outcome"
        data-status="failed"
        >Management data is unavailable. Your permission or the current organization may have
        changed.</output
      >
      <MarketWidgetPresetEditor
        v-if="editing"
        :key="editSession"
        :preset="selected"
        :profiles="profiles"
        :allowed="management.allowed.value"
        :management="management"
        :metrics="definitions.data.value ?? []"
        :preset-count="presets.length"
        @saved="saved"
        @cancel="editing = false"
      />
      <MarketWidgetHealth
        :profiles="profiles"
        :allowed="management.allowed.value"
        :management="management"
      />
      <section id="presets" class="market-management-presets" aria-label="Published presets">
        <header>
          <h2>Presets</h2>
          <p>
            Presets are the only queries members can run. Each one is computed once per report
            snapshot and shared by every dashboard. {{ presets.length }} of 24 preset slots used.
          </p>
        </header>
        <ul class="market-management-preset-list">
          <li v-for="preset in presets" :key="preset.presetId">
            <div>
              <strong>{{ preset.definition.title }}</strong>
              <span
                >{{ marketWidgetKindLabel(preset.definition.kind) }} ·
                {{ profileLabel(preset.definition.profileId) }} · revision
                {{ preset.revision }}</span
              >
            </div>
            <span
              class="market-management-availability"
              :data-enabled="preset.definition.enabled"
              >{{ preset.definition.enabled ? 'Available' : 'Disabled' }}</span
            >
            <span class="market-widget-actions">
              <button type="button" class="market-widget-button" @click="edit(preset)">Edit</button>
              <button
                type="button"
                class="market-widget-button market-management-danger"
                @click="management.deletePreset(preset)"
              >
                Delete
              </button>
            </span>
          </li>
        </ul>
        <p v-if="!presets.length" class="market-widget-muted">No presets published yet.</p>
        <form class="market-management-default" @submit.prevent="management.publishDefault">
          <h3>Default dashboard</h3>
          <p>New members start with these widgets, in the order you select them.</p>
          <div class="market-management-default-options">
            <label
              v-for="preset in availableDefaults"
              :key="preset.presetId"
              :data-selected="defaultPosition(preset.presetId) > 0"
              ><input
                :checked="management.defaultEntries.value.includes(preset.presetId)"
                type="checkbox"
                :value="preset.presetId"
                @change="changeDefault(preset.presetId, $event)"
              /><span v-if="defaultPosition(preset.presetId)" class="market-management-order">{{
                defaultPosition(preset.presetId)
              }}</span
              >{{ preset.definition.title }}</label
            >
            <div v-for="preset in withdrawnDefaults" :key="preset.presetId">
              <span>{{ defaultPosition(preset.presetId) }} · {{ preset.title }} (unavailable)</span>
              <button
                type="button"
                class="market-widget-button"
                @click="management.selectDefault(preset.presetId, false)"
              >
                Remove unavailable widget
              </button>
            </div>
          </div>
          <div class="market-widget-actions">
            <button
              type="button"
              class="market-widget-button"
              @click="management.discardDefaultEdit"
            >
              Discard default edits
            </button>
            <button
              type="submit"
              class="market-widget-button market-widget-button--primary"
              :disabled="management.pending.value"
            >
              Publish default dashboard
            </button>
          </div>
        </form>
      </section>
    </template>
  </main>
</template>
<style scoped>
.market-widget-management {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
  max-width: 1440px;
  margin: 0 auto;
  padding: 1.5rem 2rem 3rem;
  color: var(--ui-text);
}
.market-management-header {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem;
  align-items: flex-end;
  justify-content: space-between;
}
.market-management-back {
  color: var(--ui-text-muted);
  font-size: 0.8125rem;
  letter-spacing: 0.12em;
  text-decoration: none;
  text-transform: uppercase;
}
.market-management-title {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  align-items: center;
}
.market-management-title h1 {
  margin: 0;
  font-size: var(--ui-font-display-size);
  font-weight: var(--ui-font-display-weight);
}
.market-management-badge {
  padding: 0.1875rem 0.5rem;
  color: var(--ui-accent, var(--ui-primary));
  font-size: 0.75rem;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  border: 1px solid var(--ui-accent, var(--ui-primary));
}
.market-management-commands {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.market-management-commands button {
  min-height: 2.75rem;
}
.market-management-nav {
  display: flex;
  flex-wrap: wrap;
  border-bottom: 1px solid var(--ui-border);
}
.market-management-nav a {
  display: flex;
  align-items: center;
  min-height: 2.75rem;
  padding: 0 1rem;
  color: var(--ui-text-muted);
  text-decoration: none;
}
.market-management-nav a:hover,
.market-management-nav a:focus-visible {
  color: var(--ui-text);
  box-shadow: inset 0 -2px 0 var(--ui-primary);
}
.market-management-outcome {
  padding: 0.625rem 0.875rem;
  font-size: 0.875rem;
  border: 1px solid var(--ui-border-strong);
}
.market-management-outcome[data-status='success'] {
  border-color: var(--ui-primary);
}
.market-management-outcome[data-status='failed'],
.market-management-outcome[data-status='denied'],
.market-management-outcome[data-status='conflict'] {
  border-color: var(--ui-danger);
}
.market-management-presets {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  scroll-margin-top: 1rem;
}
.market-management-presets h2 {
  margin: 0;
  font-size: 1.375rem;
  font-weight: 500;
}
.market-management-presets header p,
.market-management-default > p {
  margin: 0;
  color: var(--ui-text-muted);
  font-size: 0.875rem;
}
.market-management-preset-list {
  margin: 0;
  padding: 0;
  list-style: none;
  background: var(--ui-surface-solid);
  border: 1px solid var(--ui-border);
}
.market-management-preset-list li {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 1rem;
  align-items: center;
  padding: 0.75rem 1rem;
  border-top: 1px solid var(--ui-border);
}
.market-management-preset-list li:first-child {
  border-top: 0;
}
.market-management-preset-list li > div {
  display: flex;
  flex: 1 1 18rem;
  flex-direction: column;
}
.market-management-preset-list strong {
  font-weight: 500;
}
.market-management-preset-list li > div span {
  color: var(--ui-text-muted);
  font-size: 0.8125rem;
}
.market-management-availability {
  color: var(--ui-text-muted);
  font-size: 0.8125rem;
}
.market-management-availability[data-enabled='true'] {
  color: var(--ui-primary);
}
.market-management-danger {
  color: var(--ui-danger);
}
.market-management-default {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 1rem;
  background: var(--ui-surface-solid);
  border: 1px solid var(--ui-border);
}
.market-management-default h3 {
  margin: 0;
  font-size: 1.125rem;
  font-weight: 500;
}
.market-management-default-options {
  display: flex;
  flex-wrap: wrap;
  gap: 0.375rem;
}
.market-management-default-options label {
  display: inline-flex;
  gap: 0.5rem;
  align-items: center;
  min-height: 2.5rem;
  padding: 0 0.75rem;
  border: 1px solid var(--ui-border-strong);
  cursor: pointer;
}
.market-management-default-options label[data-selected='true'] {
  color: var(--ui-primary);
  border-color: var(--ui-primary);
}
.market-management-default-options input {
  accent-color: var(--ui-primary);
}
.market-management-order {
  font-family: var(--ui-font-mono);
  font-size: 0.75rem;
}
@media (max-width: 700px) {
  .market-widget-management {
    padding: 1rem;
  }
}
</style>
<style src="../assets/market-widgets.css"></style>
