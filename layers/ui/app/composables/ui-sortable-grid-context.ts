import { inject, type InjectionKey, type Ref } from 'vue'

export interface UiSortableGridContext {
  readonly instanceId: string
  readonly keys: Readonly<Ref<readonly string[]>>
  readonly disabled: Readonly<Ref<boolean>>
  readonly columns: Readonly<Ref<number>>
  readonly move: (key: string, target: string, after: boolean) => void
  readonly keyboardMove: (key: string, event: KeyboardEvent) => void
  readonly announce: (message: string) => void
}
export const uiSortableGridKey: InjectionKey<UiSortableGridContext> = Symbol('ui-sortable-grid')
export const useUiSortableGridContext = () => {
  const context = inject(uiSortableGridKey)
  if (!context) throw new Error('Sortable grid items require UiSortableGrid')
  return context
}
