<script setup lang="ts">
import { uiSortableGridKey } from '../../composables/ui-sortable-grid-context'
const props = withDefaults(
  defineProps<{
    keys: readonly string[]
    disabled?: boolean
    label?: string
    columns?: number
    labels?: Readonly<Record<string, string>>
  }>(),
  { disabled: false, label: 'Widgets', columns: 4, labels: () => ({}) },
)
const emit = defineEmits<{ move: [key: string, target: string, after: boolean] }>()
const instanceId = useId()
const zone = ref<HTMLElement | null>(null)
const announcement = ref('')
const focus = async (key: string) => {
  await nextTick()
  const item = [...(zone.value?.querySelectorAll<HTMLElement>('[data-grid-key]') ?? [])].find(
    (node) => node.dataset.gridKey === key,
  )
  item?.querySelector<HTMLElement>('[data-grid-handle]')?.focus()
}
const move = (key: string, target: string, after: boolean) => {
  if (props.disabled || key === target || !props.keys.includes(key) || !props.keys.includes(target))
    return
  emit('move', key, target, after)
  const name = (value: string) => props.labels[value] ?? value
  announcement.value = `${name(key)} moved ${after ? 'after' : 'before'} ${name(target)}.`
  void focus(key)
}
provide(uiSortableGridKey, {
  instanceId,
  keys: computed(() => props.keys),
  disabled: computed(() => props.disabled),
  columns: computed(() => props.columns),
  announce: (message) => {
    announcement.value = message
  },
  move,
  keyboardMove: (key, event) => {
    if (!event.altKey || event.shiftKey || event.ctrlKey || event.metaKey) return
    const direction = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key]
    if (!direction) return
    const target = props.keys[props.keys.indexOf(key) + direction]
    event.preventDefault()
    if (target) move(key, target, direction > 0)
  },
})
let cleanup: (() => void) | undefined
let disposed = false
onMounted(async () => {
  const [
    { monitorForElements },
    { extractClosestEdge },
    { autoScrollWindowForElements },
    { combine },
  ] = await Promise.all([
    import('@atlaskit/pragmatic-drag-and-drop/adapter/element-adapter'),
    import('@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge'),
    import('@atlaskit/pragmatic-drag-and-drop-auto-scroll/element'),
    import('@atlaskit/pragmatic-drag-and-drop/combine'),
  ])
  if (disposed) return
  cleanup = combine(
    monitorForElements({
      canMonitor: ({ source }) => source.data.gridId === instanceId,
      onDrop: ({ source, location }) => {
        const target = location.current.dropTargets[0]
        if (!target || target.data.gridId !== instanceId) return
        const sourceKey = props.keys.find((key) => key === source.data.key)
        const targetKey = props.keys.find((key) => key === target.data.key)
        if (!sourceKey || !targetKey) return
        const edge = extractClosestEdge(target.data)
        if (edge) move(sourceKey, targetKey, edge === 'right' || edge === 'bottom')
      },
    }),
    autoScrollWindowForElements({
      canScroll: ({ source }) => !props.disabled && source.data.gridId === instanceId,
    }),
  )
})
onBeforeUnmount(() => {
  disposed = true
  cleanup?.()
})
</script>
<template>
  <div
    ref="zone"
    class="ui-sortable-grid"
    :data-editing="!disabled"
    :style="{ '--grid-columns': columns }"
    :aria-label="label"
  >
    <slot />
  </div>
  <output class="ui-visually-hidden" aria-live="polite">{{ announcement }}</output>
</template>
