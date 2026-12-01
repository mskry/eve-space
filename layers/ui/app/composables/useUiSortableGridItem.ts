import { onBeforeUnmount, onMounted, ref, watchEffect, type Ref } from 'vue'
import type { Edge } from '@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge'
import { useUiSortableGridContext } from './ui-sortable-grid-context'

export const useUiSortableGridItem = (
  element: Readonly<Ref<HTMLElement | null>>,
  handle: Readonly<Ref<HTMLElement | null>>,
  key: Readonly<Ref<string>>,
) => {
  const grid = useUiSortableGridContext()
  const dragging = ref(false)
  const closestEdge = ref<Edge | null>(null)
  let stop: (() => void) | undefined
  let disposed = false
  onMounted(async () => {
    const [adapter, hitbox, { combine }] = await Promise.all([
      import('@atlaskit/pragmatic-drag-and-drop/adapter/element-adapter'),
      import('@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge'),
      import('@atlaskit/pragmatic-drag-and-drop/combine'),
    ])
    if (disposed) return
    stop = watchEffect((onCleanup) => {
      const node = element.value,
        grip = handle.value
      if (!node || !grip || grid.disabled.value) return
      const cleanup = combine(
        adapter.draggable({
          element: node,
          dragHandle: grip,
          canDrag: () => !grid.disabled.value,
          getInitialData: () => ({ gridId: grid.instanceId, key: key.value }),
          onDragStart: () => {
            dragging.value = true
          },
          onDrop: () => {
            dragging.value = false
          },
        }),
        adapter.dropTargetForElements({
          element: node,
          canDrop: ({ source }) =>
            !grid.disabled.value &&
            source.data.gridId === grid.instanceId &&
            source.data.key !== key.value,
          getData: ({ input, element: target }) =>
            hitbox.attachClosestEdge(
              { gridId: grid.instanceId, key: key.value },
              { input, element: target, allowedEdges: ['left', 'right', 'top', 'bottom'] },
            ),
          onDrag: ({ self }) => {
            closestEdge.value = hitbox.extractClosestEdge(self.data)
          },
          onDragEnter: ({ self }) => {
            closestEdge.value = hitbox.extractClosestEdge(self.data)
          },
          onDragLeave: () => {
            closestEdge.value = null
          },
          onDrop: () => {
            closestEdge.value = null
          },
        }),
      )
      onCleanup(() => {
        cleanup()
        dragging.value = false
        closestEdge.value = null
      })
    })
  })
  onBeforeUnmount(() => {
    disposed = true
    stop?.()
  })
  return {
    dragging,
    closestEdge,
    keyboardMove: (event: KeyboardEvent) => grid.keyboardMove(key.value, event),
  }
}
