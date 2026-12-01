<script setup lang="ts">
withDefaults(defineProps<{ label: string; disabled?: boolean; required?: boolean }>(), {
  disabled: false,
  required: false,
})
const modelValue = defineModel<string>({ required: true })
const inputId = useId()
const update = (event: Event) => {
  if (event.target instanceof HTMLInputElement) modelValue.value = event.target.value
}
</script>
<template>
  <div class="ui-field">
    <label :for="inputId">{{ label }}</label
    ><input
      :id="inputId"
      class="ui-decimal-field"
      :value="modelValue"
      type="text"
      inputmode="decimal"
      :disabled="disabled"
      :required="required"
      pattern="[0-9]+(\.[0-9]+)?"
      maxlength="80"
      @input="update"
    />
  </div>
</template>
