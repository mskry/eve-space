<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { parseMarketWidgetId } from '../market-widget-ids'
import { marketWidgetAge } from '../market-widget-presentation'
import { marketWidgetKindLabel } from '../market-widget-sizes'
import type {
  MarketWidgetHealthProfile,
  MarketWidgetManagement,
  MarketWidgetWatchEdit,
} from '../useMarketWidgetManagement'
const props = defineProps<{
  profiles: readonly MarketWidgetHealthProfile[]
  allowed: boolean
  management: MarketWidgetManagement
}>()
const editSnapshot = ref<MarketWidgetWatchEdit | null>(null)
const watchProfile = ref('')
const watched = ref<string[]>([])
const error = ref('')
const pending = ref(false)
const now = ref(0)
onMounted(() => {
  now.value = Date.now()
})
const profile = computed(() =>
  props.profiles.find((value) => value.profile.profileId === watchProfile.value),
)
const edit = (value: MarketWidgetHealthProfile) => {
  editSnapshot.value = props.management.beginWatchEdit(value)
  watchProfile.value = value.profile.profileId
  watched.value = value.profile.watchedTypeIds.map(String)
  error.value = ''
}
const save = async () => {
  if (!props.allowed || !editSnapshot.value || pending.value) return
  pending.value = true
  try {
    const outcome = await props.management.replaceWatchList(
      editSnapshot.value,
      watched.value.map(parseMarketWidgetId),
    )
    if (outcome.status !== 'success') {
      error.value = outcome.message
      return
    }
    watchProfile.value = ''
    editSnapshot.value = null
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : 'Save failed'
  } finally {
    pending.value = false
  }
}
watch(props.management.editContext, () => {
  watchProfile.value = ''
  editSnapshot.value = null
  watched.value = []
})
type Work = MarketWidgetHealthProfile['materializations'][number]
type Book = MarketWidgetHealthProfile['books'][number]
const profileName = (value: MarketWidgetHealthProfile) => `Region ${value.profile.regionId}`
const profileScope = (value: MarketWidgetHealthProfile) =>
  value.profile.mode === 'watched-types' ? 'Watched items' : value.profile.mode
const bookLabels = new Map<string, readonly [string, string]>([
  ['current', ['Fresh', 'good']],
  ['stale', ['Stale', 'caution']],
  ['uncollected', ['Not collected', 'muted']],
])
const bookState = (book: Book) =>
  bookLabels.get(book.state?.status ?? '') ?? (['Unavailable', 'muted'] as const)
const worstBook = (value: MarketWidgetHealthProfile) => {
  const order = ['uncollected', 'stale', 'current']
  return value.books.toSorted(
    (left, right) =>
      order.indexOf(left.state?.status ?? 'uncollected') -
      order.indexOf(right.state?.status ?? 'uncollected'),
  )[0]
}
const bookSummary = (value: MarketWidgetHealthProfile) => {
  const book = worstBook(value)
  if (!book) return { label: 'No books', tone: 'muted', note: 'No order books are configured' }
  const [label, tone] = bookState(book)
  const age = marketWidgetAge(book.state?.observation?.validatedAt, now.value)
  if (book.state?.replacement)
    return {
      label: 'Refreshing',
      tone: 'muted',
      note: 'Showing the current book until the new one is ready',
    }
  return {
    label: age ? `${label} · ${age}` : label,
    tone,
    note: value.profile.lastFailureClass
      ? `Last refresh failed: ${value.profile.lastFailureClass}`
      : `${value.books.length} ${value.books.length === 1 ? 'book' : 'books'} tracked`,
  }
}
const coverage = (value: MarketWidgetHealthProfile) => {
  const live = value.coverage?.live
  if (!live) return null
  const parts = [
    live.freshSuccess,
    live.staleSuccess,
    live.neverAttempted + live.emptySource,
    live.failedWithoutSuccess,
  ]
  return { parts, text: parts.join(' / '), live }
}
const oldest = (value: MarketWidgetHealthProfile) =>
  value.materializations
    .filter((work) => !work.completedAt)
    .map((work) => work.firstPendingAt)
    .toSorted((left, right) => left.localeCompare(right))[0]
const visitorView = (work: Work) => {
  if (work.completedAt) return 'Published'
  if (work.failureCount) return 'Refresh failed; previous published result stays visible'
  return 'Waiting for a published result'
}
const workTone = (work: Work) => (work.completedAt ? 'good' : work.failureCount ? 'bad' : 'muted')
const workName = (value: MarketWidgetHealthProfile, work: Work) => {
  const preset = value.presets.find((entry) => entry.presetId === work.presetId)
  if (preset) return preset.definition.title
  if (work.typeId) return `Book summary · type ${work.typeId}`
  return marketWidgetKindLabel(work.kind)
}
const allWork = computed(() => props.profiles.flatMap((value) => value.materializations))
const computedCount = computed(() => allWork.value.filter((work) => work.completedAt).length)
const oldestPending = computed(
  () =>
    props.profiles
      .map(oldest)
      .filter((value): value is string => Boolean(value))
      .toSorted()[0],
)
const attention = computed(() =>
  props.profiles.flatMap((value) => {
    const items: { key: string; title: string; detail: string }[] = []
    const name = profileName(value)
    if (!value.profile.enabled)
      items.push({
        key: `${value.profile.profileId}-disabled`,
        title: `${name} is disabled`,
        detail: 'Visitors cannot use its data until it is enabled again.',
      })
    if (value.profile.lastFailureClass)
      items.push({
        key: `${value.profile.profileId}-book`,
        title: `${name} order book refresh failed (${value.profile.lastFailureClass})`,
        detail:
          'Members see the age of the last published book, for example “Updated 3 h ago · prices may have moved”. Current prices stay visible.',
      })
    for (const book of value.books.filter((entry) => entry.state?.status === 'stale'))
      items.push({
        key: `${value.profile.profileId}-${book.typeId}`,
        title: `${name} book for type ${book.typeId} is stale`,
        detail: 'Members see “prices may have moved” beside its age.',
      })
    const failedHistory = value.coverage?.live.failedLastAttempt ?? 0
    if (failedHistory)
      items.push({
        key: `${value.profile.profileId}-history`,
        title: `${failedHistory} types failed history collection in ${name}`,
        detail:
          'Their 30- and 365-date metrics are marked incomplete. They are never shown as zero.',
      })
    for (const work of value.materializations.filter(
      (entry) => !entry.completedAt && entry.failureCount,
    ))
      items.push({
        key: work.workId,
        title: `${workName(value, work)} failed ${work.failureCount} ${work.failureCount === 1 ? 'time' : 'times'}`,
        detail: `${work.lastFailureClass ?? 'Unknown failure'}. Members keep the previous published result. Next retry ${work.nextAttemptAt}.`,
      })
    return items
  }),
)
</script>
<template>
  <section class="market-widget-health" aria-label="Market data health">
    <h2 id="data-health">Data health</h2>
    <p v-if="!allowed" class="market-widget-muted">Market management permission is required.</p>
    <template v-else>
      <div class="market-health-summary">
        <div>
          <span>Presets computed</span>
          <strong>{{ computedCount }} / {{ allWork.length }}</strong>
          <small>Widget work items with a published result</small>
        </div>
        <div>
          <span>Oldest unprocessed work</span>
          <strong>{{
            oldestPending ? (marketWidgetAge(oldestPending, now) ?? '—') : 'None'
          }}</strong>
          <small>{{ oldestPending ?? 'Nothing waiting' }}</small>
        </div>
        <div>
          <span>Needs attention</span>
          <strong :data-tone="attention.length ? 'danger' : undefined">{{
            attention.length
          }}</strong>
          <small>Worded as what members see</small>
        </div>
      </div>

      <section id="profiles" class="market-health-panel" aria-labelledby="market-health-profiles">
        <header>
          <h3 id="market-health-profiles">Profiles</h3>
          <p>Order books and trade history are collected on separate schedules</p>
        </header>
        <div class="market-health-scroll">
          <table class="market-health-table">
            <thead>
              <tr>
                <th scope="col">Profile</th>
                <th scope="col">Order book</th>
                <th scope="col">History</th>
                <th scope="col">Type coverage</th>
                <th scope="col">Watched</th>
                <th scope="col">Presets</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="value in profiles" :key="value.profile.profileId">
                <th scope="row">
                  {{ profileName(value) }}
                  <small
                    >{{ profileScope(value) }} · profile revision
                    {{ value.profile.revision }}</small
                  >
                </th>
                <td>
                  <span class="market-health-state" :data-tone="bookSummary(value).tone">{{
                    bookSummary(value).label
                  }}</span>
                  <small>{{ bookSummary(value).note }}</small>
                </td>
                <td>
                  {{
                    value.coverage?.live.latestAttemptAt
                      ? `Checked ${marketWidgetAge(value.coverage.live.latestAttemptAt, now) ?? value.coverage.live.latestAttemptAt}`
                      : 'Not checked yet'
                  }}
                  <small>Next due {{ value.coverage?.live.oldestDueAt ?? '—' }}</small>
                </td>
                <td>
                  <template v-if="coverage(value)">
                    <span class="market-health-coverage" aria-hidden="true">
                      <span
                        v-for="(part, index) in coverage(value)!.parts"
                        :key="index"
                        :style="{ flex: part }"
                      />
                    </span>
                    <small
                      >{{ coverage(value)!.text }} of
                      {{ coverage(value)!.live.eligibleCount }}</small
                    >
                  </template>
                  <small v-else>Disabled</small>
                </td>
                <td>{{ value.profile.watchedTypeIds.length }}</td>
                <td>{{ value.presets.length }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <footer class="market-health-legend">
          <span><i data-part="fresh" />Fresh</span>
          <span><i data-part="stale" />Stale</span>
          <span><i data-part="missing" />Missing</span>
          <span><i data-part="failed" />Failed</span>
          <span>Counts are fresh / stale / missing / failed out of the eligible types</span>
        </footer>
      </section>

      <section class="market-health-panel" aria-labelledby="market-health-attention">
        <header><h3 id="market-health-attention">Needs attention</h3></header>
        <ul v-if="attention.length" class="market-health-attention">
          <li v-for="item in attention" :key="item.key">
            <strong>{{ item.title }}</strong>
            <span>{{ item.detail }}</span>
          </li>
        </ul>
        <p v-else class="market-health-empty">Everything members can see is fresh.</p>
      </section>

      <section
        v-for="value in profiles"
        :key="value.profile.profileId"
        class="market-health-panel"
        :aria-label="`${profileName(value)} widget work`"
      >
        <header class="market-health-panel-header">
          <div>
            <h3>{{ profileName(value) }} · widget work</h3>
            <p>
              {{ value.profile.watchedTypeIds.length }} watched items ·
              {{ value.presets.length }} presets · oldest pending widget:
              {{ oldest(value) ?? 'None' }}
            </p>
          </div>
          <button
            v-if="value.profile.mode === 'watched-types'"
            type="button"
            class="market-widget-button"
            @click="edit(value)"
          >
            Edit watch list
          </button>
        </header>
        <ul v-if="value.books.length" class="market-health-books" aria-label="Order books">
          <li v-for="book in value.books" :key="book.typeId">
            <span
              class="market-health-state"
              :data-tone="bookState(book)[1]"
              :data-status="book.state?.status"
            >
              {{ bookState(book)[0] }}</span
            >
            Type {{ book.typeId
            }}<template v-if="book.state?.replacement">
              · a complete replacement is pending</template
            ><template v-if="book.state?.observation">
              · checked
              {{
                marketWidgetAge(book.state.observation.validatedAt, now) ??
                book.state.observation.validatedAt
              }}</template
            >
          </li>
        </ul>
        <div v-if="value.materializations.length" class="market-health-scroll">
          <table class="market-health-table">
            <thead>
              <tr>
                <th scope="col">Widget work</th>
                <th scope="col">Members see</th>
                <th scope="col">First pending</th>
                <th scope="col">Last attempt</th>
                <th scope="col">Failures</th>
                <th scope="col">Next retry</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="work in value.materializations" :key="work.workId">
                <th scope="row">
                  {{ workName(value, work)
                  }}<small v-if="work.presetRevision"> revision {{ work.presetRevision }}</small>
                </th>
                <td>
                  <span class="market-health-state" :data-tone="workTone(work)">{{
                    visitorView(work)
                  }}</span>
                </td>
                <td>{{ work.firstPendingAt }}</td>
                <td>{{ work.lastAttemptAt ?? 'Not attempted' }}</td>
                <td>
                  {{ work.failureCount
                  }}<small v-if="work.lastFailureClass"> {{ work.lastFailureClass }}</small>
                </td>
                <td>{{ work.completedAt ? 'Complete' : work.nextAttemptAt }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else class="market-health-empty">No widget work recorded for this profile.</p>
      </section>

      <form v-if="profile" class="market-health-panel market-health-watch" @submit.prevent="save">
        <header>
          <h3>Watch list for {{ profileName(profile) }}</h3>
          <p>Only these items are collected. Viewing a widget never adds to the list.</p>
        </header>
        <div class="market-health-watch-body">
          <UiTagsInput v-model="watched" label="Published type IDs" :maximum="16" />
          <div class="market-widget-actions">
            <button type="button" class="market-widget-button" @click="watchProfile = ''">
              Cancel
            </button>
            <button
              type="submit"
              class="market-widget-button market-widget-button--primary"
              :disabled="pending"
            >
              Save watch list
            </button>
          </div>
          <output v-if="error" class="market-health-error">{{ error }}</output>
        </div>
      </form>
    </template>
  </section>
</template>
<style scoped>
.market-widget-health {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}
.market-widget-health > h2 {
  margin: 0;
  font-size: 1.375rem;
  font-weight: 500;
}
.market-health-summary {
  display: flex;
  flex-wrap: wrap;
  gap: 1px;
  background: var(--ui-border);
  border: 1px solid var(--ui-border);
}
.market-health-summary > div {
  display: flex;
  flex: 1 1 12rem;
  flex-direction: column;
  padding: 0.75rem 1rem;
  background: var(--ui-surface-solid);
}
.market-health-summary span {
  color: var(--ui-text-muted);
  font-size: 0.75rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.market-health-summary strong {
  font-family: var(--ui-font-mono);
  font-size: 1.25rem;
  font-weight: 400;
}
.market-health-summary strong[data-tone='danger'] {
  color: var(--ui-danger);
}
.market-health-summary small,
.market-health-table small {
  display: block;
  color: var(--ui-text-muted);
  font-size: 0.75rem;
}
.market-health-panel {
  background: var(--ui-surface-solid);
  border: 1px solid var(--ui-border);
}
.market-health-panel > header {
  padding: 0.875rem 1rem 0.625rem;
  border-bottom: 1px solid var(--ui-border);
}
.market-health-panel-header {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  align-items: center;
  justify-content: space-between;
}
.market-health-panel h3 {
  margin: 0;
  font-size: 1.125rem;
  font-weight: 500;
}
.market-health-panel header p {
  margin: 0;
  color: var(--ui-text-muted);
  font-size: 0.8125rem;
}
.market-health-scroll {
  overflow-x: auto;
}
.market-health-table {
  width: 100%;
  min-width: 56rem;
  border-collapse: collapse;
}
.market-health-table th,
.market-health-table td {
  padding: 0.625rem 1rem;
  text-align: left;
  vertical-align: top;
  border-top: 1px solid var(--ui-border);
}
.market-health-table thead th {
  color: var(--ui-text-muted);
  font-size: 0.75rem;
  font-weight: 400;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  border-top: 0;
}
.market-health-table tbody th {
  font-weight: 400;
}
.market-health-state {
  display: inline-flex;
  gap: 0.375rem;
  align-items: center;
}
.market-health-state::before {
  content: '';
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: currentcolor;
}
[data-tone='good'] {
  color: var(--ui-primary);
}
[data-tone='caution'] {
  color: var(--ui-caution-text, var(--ui-warning));
}
[data-tone='bad'] {
  color: var(--ui-danger);
}
[data-tone='muted'] {
  color: var(--ui-text-muted);
}
.market-health-coverage {
  display: flex;
  gap: 2px;
  height: 8px;
  margin-bottom: 0.25rem;
}
.market-health-coverage span:nth-child(1),
.market-health-legend [data-part='fresh'] {
  background: var(--ui-primary);
}
.market-health-coverage span:nth-child(2),
.market-health-legend [data-part='stale'] {
  background: var(--ui-loader);
}
.market-health-coverage span:nth-child(3),
.market-health-legend [data-part='missing'] {
  border: 1px solid var(--ui-text-muted);
  background: repeating-linear-gradient(
    45deg,
    color-mix(in srgb, var(--ui-text-muted) 60%, transparent) 0 2px,
    transparent 2px 5px
  );
}
.market-health-coverage span:nth-child(4),
.market-health-legend [data-part='failed'] {
  background: var(--ui-danger);
}
.market-health-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 0.375rem 1.125rem;
  padding: 0.625rem 1rem;
  color: var(--ui-text-muted);
  font-size: 0.75rem;
  border-top: 1px solid var(--ui-border);
}
.market-health-legend span {
  display: flex;
  gap: 0.375rem;
  align-items: center;
}
.market-health-legend i {
  width: 10px;
  height: 10px;
}
.market-health-attention,
.market-health-books {
  margin: 0;
  padding: 0;
  list-style: none;
}
.market-health-attention li {
  display: flex;
  flex-direction: column;
  padding: 0.75rem 1rem;
  border-top: 1px solid var(--ui-border);
}
.market-health-attention li:first-child,
.market-health-books li:first-child {
  border-top: 0;
}
.market-health-attention span {
  color: var(--ui-text-muted);
  font-size: 0.8125rem;
}
.market-health-books li {
  padding: 0.5rem 1rem;
  font-size: 0.875rem;
  border-top: 1px solid var(--ui-border);
}
.market-health-empty {
  margin: 0;
  padding: 0.875rem 1rem;
  color: var(--ui-text-muted);
  font-size: 0.875rem;
}
.market-health-watch-body {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 1rem;
}
.market-health-error {
  color: var(--ui-danger);
}
</style>
