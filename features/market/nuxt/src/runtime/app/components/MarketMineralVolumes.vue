<script setup lang="ts">
import { useMarketMineralVolumes, type MineralMarketProfile } from '../useMarketMineralVolumes'

const props = defineProps<{
  profiles: readonly MineralMarketProfile[]
  requestedProfileId: string
  profilesLoading: boolean
  profilesUnavailable: boolean
}>()
const emit = defineEmits<{ selectProfile: [profileId: string]; retryProfiles: [] }>()
const profile = computed(
  () =>
    props.profiles.find((value) => value.profileId === props.requestedProfileId) ??
    props.profiles[0] ??
    null,
)
const { query, rows, window, supported, resource, retry } = useMarketMineralVolumes(profile)
const selectProfile = (event: Event) => {
  if (event.target instanceof HTMLSelectElement) emit('selectProfile', event.target.value)
}
</script>

<template>
  <section class="market-mineral-volumes" aria-label="Mineral traded volume">
    <h2>Mineral traded volume</h2>
    <p>{{ window.from }} through {{ window.through }} · 30 completed UTC dates</p>
    <p>
      Ranked by recorded traded units. Missing dates are unknown, not zero. Partial totals may
      understate volume and are not directly comparable. This read-only view does not request
      collection.
    </p>
    <output v-if="profilesLoading && !profiles.length">Loading regional markets</output>
    <template v-else-if="profilesUnavailable && !profiles.length">
      <output>Regional markets are unavailable</output>
      <button type="button" @click="emit('retryProfiles')">Retry markets</button>
    </template>
    <output v-else-if="!profile"
      >No public regional market is configured. Global PLEX does not provide mineral
      history.</output
    >
    <template v-if="profile">
      <label>
        Regional market
        <select
          aria-label="Mineral regional market"
          :value="profile.profileId"
          @change="selectProfile"
        >
          <option v-for="option in profiles" :key="option.profileId" :value="option.profileId">
            {{ option.label }}
          </option>
        </select>
      </label>
      <output v-if="profilesUnavailable"
        >Showing previously loaded regional profiles; discovery could not be refreshed.</output
      >
      <output v-if="!supported.length">This watched profile includes no supported minerals.</output>
      <template v-else>
        <button type="button" :disabled="query.asyncStatus.value === 'loading'" @click="retry">
          {{ query.error.value ? 'Retry mineral history' : 'Check again' }}
        </button>
        <output v-if="query.asyncStatus.value === 'loading'"
          >Loading recorded mineral history</output
        >
        <output v-else-if="query.error.value"
          >Mineral history is unavailable. Retry to recheck stored history.</output
        >
        <template v-if="resource && !query.error.value">
          <output v-if="rows.every((row) => row.total === null)"
            >No validated recorded mineral totals are available for this date range.</output
          >
          <div class="market-mineral-volumes__table">
            <table>
              <caption>
                Recorded units in
                {{
                  profile.label
                }}
                · descending volume; unavailable minerals are unranked
              </caption>
              <thead>
                <tr>
                  <th scope="col">Mineral</th>
                  <th scope="col">Recorded units</th>
                  <th scope="col">Recorded dates</th>
                  <th scope="col">Evidence</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in rows" :key="row.typeId">
                  <th scope="row">
                    <NuxtLink
                      :to="{
                        path: '/market',
                        query: { typeId: String(row.typeId), profileId: profile.profileId },
                      }"
                      >{{ row.name }}</NuxtLink
                    >
                  </th>
                  <td>{{ row.total ?? 'Unranked' }}</td>
                  <td>{{ row.recordedDays }}/30</td>
                  <td>
                    {{ row.status }}
                    <template v-if="row.evidence">
                      <span>Source: {{ row.evidence.state }}</span>
                      <span>Validated: {{ row.evidence.validatedAt ?? 'unknown' }}</span>
                      <span>Fresh until: {{ row.evidence.freshUntil ?? 'unknown' }}</span>
                    </template>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </template>
    </template>
  </section>
</template>

<style scoped>
.market-mineral-volumes {
  display: grid;
  gap: 1rem;
  padding-block: 1rem;
  color: var(--ui-text);
}
.market-mineral-volumes h2,
.market-mineral-volumes p {
  margin: 0;
}
.market-mineral-volumes p,
.market-mineral-volumes output {
  color: var(--ui-text-muted);
}
.market-mineral-volumes label {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
}
.market-mineral-volumes select,
.market-mineral-volumes button {
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--ui-border-strong);
  background: var(--ui-control);
  color: var(--ui-text);
  font: inherit;
}
.market-mineral-volumes button {
  justify-self: start;
  cursor: pointer;
}
.market-mineral-volumes :focus-visible {
  outline: 2px solid var(--ui-primary);
  outline-offset: 2px;
}
.market-mineral-volumes__table {
  overflow-x: auto;
}
.market-mineral-volumes table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
}
.market-mineral-volumes caption {
  padding-block: 0.75rem;
  text-align: left;
  color: var(--ui-text-muted);
}
.market-mineral-volumes th,
.market-mineral-volumes td {
  padding: 0.75rem;
  border-bottom: 1px solid var(--ui-border);
  vertical-align: top;
}
.market-mineral-volumes td {
  font-variant-numeric: tabular-nums;
}
.market-mineral-volumes td span {
  display: block;
  color: var(--ui-text-muted);
  overflow-wrap: anywhere;
}
.market-mineral-volumes a {
  color: var(--ui-primary);
}
</style>
