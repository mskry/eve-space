import { onBeforeUnmount, ref, type Ref } from 'vue'

export interface UiResizeHandleOptions {
  readonly span: Readonly<Ref<number>>
  readonly spans: readonly number[]
  readonly disabled: Readonly<Ref<boolean>>
  readonly cellWidth: () => number
  readonly bounds: () => DOMRect | undefined
  readonly commit: (span: number) => void
}
interface ResizeTransaction {
  readonly pointerId: number
  readonly startX: number
  readonly span: number
  readonly target: HTMLElement
}
export const useUiResizeHandle = (options: UiResizeHandleOptions) => {
  const preview = ref<number | null>(null)
  let transaction: ResizeTransaction | null = null
  const snap = (value: number) =>
    options.spans.reduce(
      (nearest, candidate) =>
        Math.abs(candidate - value) < Math.abs(nearest - value) ? candidate : nearest,
      options.spans[0] ?? options.span.value,
    )
  const cancel = () => {
    const previous = transaction
    transaction = null
    preview.value = null
    if (previous?.target.hasPointerCapture?.(previous.pointerId))
      previous.target.releasePointerCapture(previous.pointerId)
    window.removeEventListener('keydown', escape, true)
  }
  const escape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !transaction) return
    event.preventDefault()
    event.stopPropagation()
    cancel()
  }
  const pointerDown = (event: PointerEvent) => {
    if (
      options.disabled.value ||
      event.button !== 0 ||
      !(event.currentTarget instanceof HTMLElement)
    )
      return
    cancel()
    event.preventDefault()
    transaction = {
      pointerId: event.pointerId,
      startX: event.clientX,
      span: options.span.value,
      target: event.currentTarget,
    }
    preview.value = options.span.value
    event.currentTarget.setPointerCapture(event.pointerId)
    window.addEventListener('keydown', escape, true)
  }
  const pointerMove = (event: PointerEvent) => {
    if (!transaction || event.pointerId !== transaction.pointerId) return
    preview.value = snap(
      transaction.span + (event.clientX - transaction.startX) / Math.max(1, options.cellWidth()),
    )
  }
  const pointerUp = (event: PointerEvent) => {
    if (!transaction || event.pointerId !== transaction.pointerId) return
    const bounds = options.bounds()
    const inside =
      bounds &&
      event.clientX >= bounds.left &&
      event.clientX <= bounds.right &&
      event.clientY >= bounds.top &&
      event.clientY <= bounds.bottom
    const value = preview.value
    const original = transaction.span
    cancel()
    if (inside && value !== null && value !== original && !options.disabled.value)
      options.commit(value)
  }
  const keyboard = (event: KeyboardEvent) => {
    if (
      options.disabled.value ||
      !event.altKey ||
      !event.shiftKey ||
      event.ctrlKey ||
      event.metaKey ||
      !['ArrowLeft', 'ArrowRight'].includes(event.key)
    )
      return
    event.preventDefault()
    cancel()
    const index = options.spans.indexOf(options.span.value)
    const value = options.spans[index + (event.key === 'ArrowRight' ? 1 : -1)]
    if (value !== undefined) options.commit(value)
  }
  onBeforeUnmount(cancel)
  return {
    preview,
    pointerDown,
    pointerMove,
    pointerUp,
    pointerCancel: cancel,
    lostPointerCapture: cancel,
    keyboard,
    cancel,
  }
}
