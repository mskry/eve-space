<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import { computed, onMounted, onBeforeUnmount, ref, shallowRef } from 'vue'
import { usePlatformIdentity } from '@eve-space/platform-module-nuxt/runtime'
import { MarketWidgetLibraryDocument } from '../market-graphql'
import { marketField } from '../market-graphql-adapters'
import { adaptMarketWidgetLibrary, type MarketWidgetDefinition } from '../market-widget-adapters'
import { marketWidgetQueryOptions } from '../market-widget-query-options'
import {
  createMarketWidgetLayoutStore,
  defaultMarketWidgetLayouts,
  type MarketWidgetEntry,
  type MarketWidgetLayouts,
} from '../market-widget-layout'
import {
  marketWidgetColumns,
  marketWidgetKindLabel,
  marketWidgetSizeLabel,
  marketWidgetSizes,
  marketWidgetSpan,
} from '../market-widget-sizes'
import { marketWidgetMetricLabel } from '../market-widget-presentation'
import { createMarketWidgetRefreshGroup } from '../useMarketWidgetData'
import MarketDashboardWidget from './MarketDashboardWidget.vue'
import MarketWidgetDisplayOptions from './MarketWidgetDisplayOptions.vue'
import MarketWidgetLibrary from './MarketWidgetLibrary.vue'
const identity = usePlatformIdentity()
const canManage = computed(
  () =>
    identity.authenticated.value &&
    identity.organizationAuthorized.value &&
    identity.modulePermissions?.value.includes('market.manage') === true,
)
const mounted = ref(false)
const execute = usePlatformGraphQL()
const library = useQuery(() =>
  marketWidgetQueryOptions('MarketWidgetLibrary', [], mounted.value, async ({ signal }) => {
    const envelope = await execute(MarketWidgetLibraryDocument, {}, signal)
    return adaptMarketWidgetLibrary(marketField(envelope, ['market'], envelope.data?.market))
  }),
)
const layouts = shallowRef<MarketWidgetLayouts>(defaultMarketWidgetLayouts([]))
let storage: ReturnType<typeof createMarketWidgetLayoutStore> | undefined
const sessionOnly = ref(false)
const editing = ref(false)
const libraryOpen = ref(false)
const refreshing = ref(false)
const resolved = ref<Record<string, MarketWidgetDefinition | null>>({})
const refreshGroup = createMarketWidgetRefreshGroup(() => library.refetch())
const presets = computed(() => library.data.value?.widgetPresets ?? [])
const byId = computed(() => new Map(presets.value.map((preset) => [preset.presetId, preset])))
const dashboard = computed(
  () =>
    layouts.value.dashboards.find((value) => value.id === layouts.value.activeId) ??
    layouts.value.dashboards[0]!,
)
const titles = computed(() =>
  Object.fromEntries(
    dashboard.value.entries.map((entry) => [
      entry.presetId,
      byId.value.get(entry.presetId)?.definition.title ?? 'Preset removed',
    ]),
  ),
)
const description = (entry: MarketWidgetEntry) => {
  const preset = byId.value.get(entry.presetId)
  if (!preset) return 'Withdrawn by a market admin'
  const definition = resolved.value[entry.presetId]
  if (definition?.kind === 'ranked-report' && definition.parameters.sort)
    return `Admin preset · ${marketWidgetMetricLabel(definition.parameters.sort, false)}, ${
      definition.parameters.direction === 'ASC' ? 'ascending' : 'descending'
    }`
  if (definition && definition.parameters.typeId)
    return `${marketWidgetKindLabel(definition.kind)} · type ${definition.parameters.typeId}`
  return `Admin preset · ${marketWidgetKindLabel(preset.definition.kind)}`
}
const update = (next: MarketWidgetLayouts | undefined) => {
  if (!next || !storage) return
  layouts.value = next
  sessionOnly.value = storage.sessionOnly()
}
const display = (entry: MarketWidgetEntry) => update(storage?.display(entry))
const resize = (presetId: string, columns: number) =>
  update(storage?.resize(presetId, marketWidgetSpan(columns)))
const move = (key: string, target: string, after: boolean) =>
  update(storage?.move(key, target, after))
const phoneMove = (key: string, offset: number) => update(storage?.step(key, offset))
const remove = (key: string) => update(storage?.remove(key))
const apply = (presetId: string, span: number) => {
  if (!byId.value.has(presetId)) return
  if (!dashboard.value.entries.some((entry) => entry.presetId === presetId))
    update(storage?.add(presetId))
  update(storage?.resize(presetId, span))
}
const openDashboard = (id: string) => update(storage?.open(id))
const newDashboard = () => update(storage?.createDashboard())
const rename = (event: Event) => {
  if (event.target instanceof HTMLInputElement) update(storage?.rename(event.target.value))
}
const deleteDashboard = () => update(storage?.deleteDashboard())
const reset = () => update(storage?.reset(library.data.value?.widgetDefaultDashboard.entries ?? []))
const refresh = async () => {
  refreshing.value = true
  try {
    await refreshGroup.refresh()
  } finally {
    refreshing.value = false
  }
}
let disposed = false
onBeforeUnmount(() => {
  disposed = true
})
onMounted(async () => {
  mounted.value = true
  await library.refresh()
  if (disposed) return
  storage = createMarketWidgetLayoutStore(
    () => localStorage,
    library.data.value?.widgetDefaultDashboard.entries ?? [],
  )
  layouts.value = storage.read()
  sessionOnly.value = storage.sessionOnly()
})
</script>
<template>
  <section class="market-widget-dashboard" aria-labelledby="market-widget-dashboard-title">
    <div class="market-widget-dashboard-header">
      <div class="market-widget-dashboard-heading">
        <span class="market-widget-eyebrow">Market · My dashboards</span>
        <div class="market-widget-dashboard-name">
          <h2 v-if="!editing || !mounted" id="market-widget-dashboard-title">
            {{ mounted ? dashboard.name : 'Your market dashboard' }}
          </h2>
          <label v-else class="market-widget-dashboard-rename">
            <span id="market-widget-dashboard-title" class="ui-visually-hidden"
              >Dashboard name</span
            >
            <input
              :value="dashboard.name"
              maxlength="120"
              aria-label="Dashboard name"
              @change="rename"
            />
          </label>
          <UiDropdownMenu
            v-if="mounted"
            label="Dashboards"
            :description="`${layouts.dashboards.length} of 8 saved in this browser`"
          >
            <template #trigger>
              <button type="button" class="market-widget-switcher" aria-label="Switch dashboard">
                {{ layouts.dashboards.length }}
                {{ layouts.dashboards.length === 1 ? 'dashboard' : 'dashboards' }}
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 12 12"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.5"
                  aria-hidden="true"
                >
                  <path d="M3 4.5 6 7.5 9 4.5" />
                </svg>
              </button>
            </template>
            <UiDropdownMenuItem
              v-for="value in layouts.dashboards"
              :key="value.id"
              :data-dashboard-id="value.id"
              @select="openDashboard(value.id)"
            >
              {{ value.name
              }}<span v-if="value.id === layouts.activeId" class="ui-visually-hidden">
                (current)</span
              ><span v-if="value.id === layouts.activeId" aria-hidden="true"> ✓</span>
            </UiDropdownMenuItem>
            <UiDropdownMenuItem :disabled="layouts.dashboards.length >= 8" @select="newDashboard">
              New dashboard
            </UiDropdownMenuItem>
            <UiDropdownMenuItem
              tone="danger"
              :disabled="layouts.dashboards.length === 1"
              @select="deleteDashboard"
            >
              Delete this dashboard
            </UiDropdownMenuItem>
          </UiDropdownMenu>
        </div>
      </div>
      <div class="market-widget-dashboard-commands">
        <NuxtLink v-if="canManage" class="market-widget-admin-link" to="/market/widgets"
          >Manage presets and data health</NuxtLink
        >
        <button
          type="button"
          class="market-widget-button market-widget-command"
          :disabled="refreshing"
          @click="refresh"
        >
          Refresh published data
        </button>
        <button
          type="button"
          class="market-widget-button market-widget-command"
          :aria-pressed="editing"
          :disabled="!mounted"
          @click="editing = !editing"
        >
          {{ editing ? 'Done editing' : 'Edit dashboard' }}
        </button>
        <button
          type="button"
          class="market-widget-button market-widget-button--primary market-widget-command"
          :disabled="!mounted"
          @click="libraryOpen = true"
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 14 14"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            aria-hidden="true"
          >
            <path d="M7 2v10M2 7h10" />
          </svg>
          Add widget
        </button>
      </div>
    </div>
    <p v-if="!mounted" class="market-widget-muted">Loading dashboard…</p>
    <p v-if="sessionOnly" class="market-widget-dashboard-note" role="status">
      This browser blocked saving, so layout changes last for this session only.
    </p>
    <p v-if="library.error.value" class="market-widget-dashboard-note" role="status">
      The widget library is temporarily unavailable.
    </p>
    <template v-if="mounted">
      <div v-if="editing" class="market-widget-edit-banner">
        <span
          >Editing dashboard: rename it, remove widgets, or reset to the published default. Drag a
          widget’s handle or corner any time to move or resize it; with the keyboard, Alt+arrow keys
          move and Alt+Shift+arrow keys resize. Your layout is saved in this browser and uses no
          server resources.</span
        >
        <span class="market-widget-actions">
          <button type="button" class="market-widget-button" @click="reset">
            Reset to default
          </button>
          <button
            type="button"
            class="market-widget-button market-widget-button--primary"
            @click="editing = false"
          >
            Done
          </button>
        </span>
      </div>
      <UiSortableGrid
        :keys="dashboard.entries.map((entry) => entry.presetId)"
        :labels="titles"
        :columns="12"
        label="Dashboard widgets"
        @move="move"
      >
        <UiSortableGridItem
          v-for="entry in dashboard.entries"
          :key="entry.presetId"
          :item-key="entry.presetId"
          :span="marketWidgetColumns(entry.span)"
          :spans="marketWidgetSizes.map((size) => size.columns)"
          :span-label="marketWidgetSizeLabel"
          editable
          :removable="editing"
          :label="titles[entry.presetId]!"
          :description="description(entry)"
          @resize="resize(entry.presetId, $event)"
          @remove="remove(entry.presetId)"
          @earlier="phoneMove(entry.presetId, -1)"
          @later="phoneMove(entry.presetId, 1)"
        >
          <template
            v-if="
              resolved[entry.presetId]?.kind === 'ranked-report' &&
              resolved[entry.presetId]?.parameters.availableColumns?.length
            "
            #actions
          >
            <MarketWidgetDisplayOptions
              :title="titles[entry.presetId]!"
              :entry="entry"
              :definition="resolved[entry.presetId] ?? null"
              @display="display"
            />
          </template>
          <MarketDashboardWidget
            v-if="byId.has(entry.presetId)"
            :preset="byId.get(entry.presetId)!"
            :entry="entry"
            :refresh-group="refreshGroup"
            :editable="editing"
            @display="display"
            @resolved="resolved = { ...resolved, [entry.presetId]: $event }"
            @browse="libraryOpen = true"
          />
          <UiStatePanel v-else compact title="Preset withdrawn">
            <p>This preset has been withdrawn. You can remove this placeholder in edit mode.</p>
          </UiStatePanel>
        </UiSortableGridItem>
      </UiSortableGrid>
      <UiStatePanel v-if="!dashboard.entries.length" title="This dashboard is empty">
        <p>Add a published preset from the widget library to start your dashboard.</p>
        <template #action>
          <button
            type="button"
            class="market-widget-button market-widget-button--primary"
            @click="libraryOpen = true"
          >
            Open the widget library
          </button>
        </template>
      </UiStatePanel>
      <MarketWidgetLibrary
        v-model:open="libraryOpen"
        :presets="presets"
        :entries="dashboard.entries"
        :can-manage="canManage"
        @apply="apply"
      />
    </template>
  </section>
</template>
<style scoped>
.market-widget-dashboard {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
  min-height: 24rem;
}
.market-widget-dashboard-header {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem;
  align-items: flex-end;
  justify-content: space-between;
  padding-bottom: 1rem;
  border-bottom: 1px solid var(--ui-border);
}
.market-widget-dashboard-heading {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  min-width: 0;
}
.market-widget-dashboard-name {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  align-items: center;
}
.market-widget-dashboard-name h2 {
  margin: 0;
  font-size: var(--ui-font-display-size);
  font-weight: var(--ui-font-display-weight);
  letter-spacing: 0.01em;
}
.market-widget-dashboard-rename input {
  min-height: 2.75rem;
  padding: 0 0.75rem;
  font: inherit;
  font-size: 1.5rem;
  font-weight: 300;
  color: var(--ui-text);
  background: var(--ui-control);
  border: 1px solid var(--ui-primary);
}
.market-widget-switcher {
  display: inline-flex;
  gap: 0.375rem;
  align-items: center;
  height: 2rem;
  padding: 0 0.625rem;
  font: inherit;
  font-size: 0.8125rem;
  color: var(--ui-text);
  background: transparent;
  border: 1px solid var(--ui-border-strong);
  cursor: pointer;
}
.market-widget-dashboard-commands {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
}
.market-widget-command {
  display: inline-flex;
  gap: 0.5rem;
  align-items: center;
  min-height: 2.75rem;
  padding: 0 1rem;
  font-size: 0.9375rem;
}
.market-widget-command[aria-pressed='true'] {
  color: var(--ui-primary);
  background: color-mix(in srgb, var(--ui-primary) 12%, transparent);
  border-color: var(--ui-primary);
}
.market-widget-dashboard-note {
  margin: 0;
  color: var(--ui-caution-text, var(--ui-warning));
  font-size: 0.875rem;
}
.market-widget-edit-banner {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  align-items: center;
  justify-content: space-between;
  padding: 0.625rem 0.875rem;
  font-size: 0.875rem;
  background: color-mix(in srgb, var(--ui-primary) 6%, transparent);
  border: 1px dashed var(--ui-primary);
}
</style>
