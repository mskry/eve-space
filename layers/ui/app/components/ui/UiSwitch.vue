<script setup lang="ts">
import { SwitchRoot, SwitchThumb } from 'reka-ui'
withDefaults(defineProps<{ label: string; disabled?: boolean }>(), { disabled: false })
const modelValue = defineModel<boolean>({ required: true })
</script>
<template>
  <label class="ui-switch-label"
    ><span>{{ label }}</span
    ><SwitchRoot v-model="modelValue" class="ui-switch" :aria-label="label" :disabled="disabled"
      ><SwitchThumb class="ui-switch-thumb" /></SwitchRoot
  ></label>
</template>
