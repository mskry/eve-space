<script setup lang="ts">
import { useUiSortableGridItem } from '../../composables/useUiSortableGridItem'
import { useUiResizeHandle } from '../../composables/useUiResizeHandle'
import { useUiSortableGridContext } from '../../composables/ui-sortable-grid-context'
const props = withDefaults(
  defineProps<{
    itemKey: string
    span: number
    editable?: boolean
    /** Shows the remove control; defaults to `editable`. */
    removable?: boolean
    label: string
    description?: string
    spans?: readonly number[]
    spanLabel?: (span: number) => string
  }>(),
  {
    editable: false,
    removable: undefined,
    description: '',
    spans: () => [1, 2, 3, 4],
    spanLabel: (span: number) => `${span} columns`,
  },
)
const emit = defineEmits<{ resize: [span: number]; remove: []; earlier: []; later: [] }>()
const grid = useUiSortableGridContext()
const element = ref<HTMLElement | null>(null)
const handle = ref<HTMLElement | null>(null)
const { dragging, closestEdge, keyboardMove } = useUiSortableGridItem(
  element,
  handle,
  computed(() => props.itemKey),
)
const resize = useUiResizeHandle({
  span: computed(() => props.span),
  spans: props.spans,
  disabled: computed(() => !props.editable),
  cellWidth: () =>
    (element.value?.parentElement?.getBoundingClientRect().width ?? 1) / grid.columns.value,
  bounds: () => element.value?.parentElement?.getBoundingClientRect(),
  commit: (span) => {
    emit('resize', span)
    grid.announce(`${props.label} resized to ${props.spanLabel(span)}.`)
  },
})
const phoneMove = async (direction: 'earlier' | 'later', event: MouseEvent) => {
  const button = event.currentTarget
  if (direction === 'earlier') emit('earlier')
  else emit('later')
  await nextTick()
  if (button instanceof HTMLElement && button.isConnected) button.focus()
}
</script>
<template>
  <article
    ref="element"
    class="ui-sortable-grid-item"
    :data-grid-key="itemKey"
    :data-edge="closestEdge"
    :data-dragging="dragging"
    :data-editable="editable"
    :data-removable="removable ?? editable"
    :data-resizing="resize.preview.value !== null"
    :style="{ '--grid-span': resize.preview.value ?? span }"
  >
    <header class="ui-sortable-grid-item-heading">
      <button
        v-if="editable"
        ref="handle"
        type="button"
        class="ui-grid-move-handle"
        data-grid-handle
        :aria-label="`Move ${label}`"
        aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown"
        title="Drag, or press Alt and an arrow key"
        @keydown="keyboardMove"
      >
        <svg width="12" height="18" viewBox="0 0 12 18" fill="currentColor" aria-hidden="true">
          <circle cx="3" cy="3" r="1.5" />
          <circle cx="9" cy="3" r="1.5" />
          <circle cx="3" cy="9" r="1.5" />
          <circle cx="9" cy="9" r="1.5" />
          <circle cx="3" cy="15" r="1.5" />
          <circle cx="9" cy="15" r="1.5" />
        </svg>
      </button>
      <div class="ui-sortable-grid-item-title">
        <h3>{{ label }}</h3>
        <p v-if="description || $slots.description">
          <slot name="description">{{ description }}</slot>
        </p>
      </div>
      <div class="ui-sortable-grid-item-actions">
        <slot name="actions" />
        <template v-if="editable">
          <button
            type="button"
            class="ui-grid-phone-move"
            :aria-label="`Move ${label} earlier`"
            @click="phoneMove('earlier', $event)"
          >
            <svg
              width="12"
              height="12"
              viewBox="0 0 12 12"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              aria-hidden="true"
            >
              <path d="M6 10V2M2.5 5.5 6 2l3.5 3.5" />
            </svg>
          </button>
          <button
            type="button"
            class="ui-grid-phone-move"
            :aria-label="`Move ${label} later`"
            @click="phoneMove('later', $event)"
          >
            <svg
              width="12"
              height="12"
              viewBox="0 0 12 12"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              aria-hidden="true"
            >
              <path d="M6 2v8M2.5 6.5 6 10l3.5-3.5" />
            </svg>
          </button>
        </template>
        <button
          v-if="removable ?? editable"
          type="button"
          class="ui-grid-remove"
          :aria-label="`Remove ${label}`"
          @click="emit('remove')"
        >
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
        </button>
      </div>
    </header>
    <slot />
    <div v-if="resize.preview.value !== null" class="ui-grid-resize-preview" aria-hidden="true">
      <strong>{{ spanLabel(resize.preview.value) }}</strong>
      <span>Release to apply · Esc cancels</span>
    </div>
    <button
      v-if="editable"
      type="button"
      class="ui-grid-resize-handle"
      :aria-label="`Resize ${label}`"
      aria-keyshortcuts="Alt+Shift+ArrowLeft Alt+Shift+ArrowRight"
      title="Drag, or press Alt+Shift and an arrow key"
      @pointerdown="resize.pointerDown"
      @pointermove="resize.pointerMove"
      @pointerup="resize.pointerUp"
      @pointercancel="resize.pointerCancel"
      @lostpointercapture="resize.lostPointerCapture"
      @keydown="resize.keyboard"
    >
      <svg
        width="12"
        height="12"
        viewBox="0 0 12 12"
        fill="none"
        stroke="currentColor"
        stroke-width="1.6"
        aria-hidden="true"
      >
        <path d="M11 4 4 11M11 8 8 11" />
      </svg>
    </button>
  </article>
</template>
