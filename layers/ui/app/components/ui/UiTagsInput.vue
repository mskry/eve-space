<script setup lang="ts">
import {
  TagsInputRoot,
  TagsInputInput,
  TagsInputItem,
  TagsInputItemText,
  TagsInputItemDelete,
} from 'reka-ui'
withDefaults(defineProps<{ label: string; disabled?: boolean; maximum?: number }>(), {
  disabled: false,
  maximum: 100,
})
const modelValue = defineModel<string[]>({ required: true })
const inputId = useId()
const update = (values: unknown[]) => {
  modelValue.value = values.filter((value): value is string => typeof value === 'string')
}
</script>
<template>
  <div class="ui-field">
    <label :for="inputId">{{ label }}</label
    ><TagsInputRoot
      :model-value="modelValue"
      class="ui-tags-input"
      :disabled="disabled"
      :max="maximum"
      @update:model-value="update"
    >
      <TagsInputItem
        v-for="value in modelValue"
        :key="value"
        :value="value"
        class="ui-tags-input-item"
        ><TagsInputItemText /><TagsInputItemDelete :aria-label="`Remove ${value}`"
          >×</TagsInputItemDelete
        ></TagsInputItem
      >
      <TagsInputInput :id="inputId" :aria-label="label" :max-length="100" @keypress.enter.prevent />
    </TagsInputRoot>
  </div>
</template>
