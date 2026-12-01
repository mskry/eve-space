<script setup lang="ts">
import type { RecordSectionNavigationEntry } from '../types/record-navigation'

const props = defineProps<{
  entries: readonly RecordSectionNavigationEntry[]
  label: string
  currentId?: string
}>()

const emit = defineEmits<{
  intent: [entry: RecordSectionNavigationEntry]
}>()

const route = useRoute()
const navigation = useTemplateRef<HTMLElement>('navigation')
const indicatorStyle = ref<Record<string, string>>()
const indicatorTransitionEnabled = ref(false)
let resizeObserver: ResizeObserver | undefined
let indicatorHasInitialPosition = false

function normalizedPath(path: string) {
  return path.length > 1 ? path.replace(/\/$/, '') : path
}

const isCurrent = (entry: RecordSectionNavigationEntry) => {
  if (props.currentId !== undefined) return entry.id === props.currentId
  const currentPath = normalizedPath(route.path)
  const targetPath = normalizedPath(entry.to)
  return entry.exact
    ? currentPath === targetPath
    : currentPath === targetPath || currentPath.startsWith(`${targetPath}/`)
}

function preventHorizontalWheel(event: WheelEvent) {
  if (event.deltaX !== 0 || event.shiftKey) {
    event.preventDefault()
  }
}

function updateIndicator() {
  const currentLink = navigation.value?.querySelector<HTMLElement>('a[aria-current="page"]')
  if (!currentLink) {
    indicatorStyle.value = { opacity: '0' }
    return
  }

  indicatorStyle.value = {
    '--record-section-indicator-position': `${currentLink.offsetLeft}px`,
    '--record-section-indicator-size': `${currentLink.offsetWidth}px`,
  }
}

function observeNavigation() {
  resizeObserver?.disconnect()
  if (!navigation.value || typeof ResizeObserver === 'undefined') {
    return
  }

  resizeObserver = new ResizeObserver(updateIndicator)
  resizeObserver.observe(navigation.value)
  for (const link of navigation.value.querySelectorAll('a')) {
    resizeObserver.observe(link)
  }
}

watch(
  [() => route.path, () => props.entries, () => props.currentId],
  async ([path, , currentId], [previousPath, , previousCurrentId]) => {
    await nextTick()
    if (indicatorHasInitialPosition && (path !== previousPath || currentId !== previousCurrentId)) {
      indicatorTransitionEnabled.value = true
      await nextTick()
    }
    updateIndicator()
    observeNavigation()
  },
  { flush: 'post' },
)

onMounted(async () => {
  await nextTick()
  updateIndicator()
  observeNavigation()
  indicatorHasInitialPosition = true
})
onBeforeUnmount(() => {
  resizeObserver?.disconnect()
})
</script>

<template>
  <nav
    ref="navigation"
    :class="[
      'record-section-navigation',
      { 'record-section-navigation--indicator-transition': indicatorTransitionEnabled },
    ]"
    :aria-label="label"
    @wheel="preventHorizontalWheel"
  >
    <span
      class="record-section-navigation-indicator"
      :style="indicatorStyle"
      aria-hidden="true"
    ></span>
    <NuxtLink
      v-for="entry in props.entries"
      :key="entry.id"
      :to="entry.to"
      :class="{ 'is-current': isCurrent(entry) }"
      :aria-current="isCurrent(entry) ? 'page' : undefined"
      draggable="false"
      prefetch-on="interaction"
      @pointerenter="emit('intent', entry)"
      @focus="emit('intent', entry)"
    >
      {{ entry.label }}
    </NuxtLink>
  </nav>
</template>

<style scoped>
.record-section-navigation {
  position: relative;
  width: 100%;
  max-width: 100%;
  margin-bottom: 1.375rem;
  display: flex;
  overflow-x: auto;
  overflow-y: hidden;
  overscroll-behavior-inline: contain;
  border: 0.0625rem solid var(--ui-border);
  background: var(--ui-surface);
}

.record-section-navigation a {
  position: relative;
  flex: 0 0 auto;
  min-width: 8.25rem;
  padding: 0.9375rem 1.25rem;
  border-right: 0.0625rem solid var(--ui-border);
  color: var(--ui-text-muted);
  font: 700 0.75rem/1 var(--ui-font-mono);
  letter-spacing: 0.12em;
  text-align: center;
  text-decoration: none;
  user-select: none;
  white-space: nowrap;
  -webkit-user-drag: none;
}

.record-section-navigation-indicator {
  position: absolute;
  z-index: 1;
  bottom: -0.0625rem;
  left: 0;
  width: calc(var(--record-section-indicator-size, 0px) - 2.25rem);
  height: 0.125rem;
  pointer-events: none;
  background: var(--ui-primary);
  box-shadow: 0 0 0.625rem color-mix(in srgb, var(--ui-primary) 65%, transparent);
  transform: translateX(calc(var(--record-section-indicator-position, 0px) + 1.125rem));
}

.record-section-navigation--indicator-transition .record-section-navigation-indicator {
  transition:
    width 180ms ease,
    transform 180ms ease;
}

.record-section-navigation a:hover,
.record-section-navigation a.is-current {
  background: color-mix(in srgb, var(--ui-primary) 7%, transparent);
  color: var(--ui-primary);
}

.record-section-navigation a:focus-visible {
  z-index: 1;
  outline: 0.125rem solid var(--ui-primary);
  outline-offset: -0.1875rem;
}

@media (prefers-reduced-motion: reduce) {
  .record-section-navigation-indicator {
    transition: none;
  }
}

@media (max-width: 32.5rem) {
  .record-section-navigation a {
    min-width: max-content;
    padding-inline: 1rem;
  }
}
</style>
