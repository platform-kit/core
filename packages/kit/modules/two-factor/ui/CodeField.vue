<script setup lang="ts">
/*
 * THE 6-DIGIT CODE, one field (openspec: two-factor-auth): numeric, the phone's one-time-code autofill, a pasted code with
 * spaces taken as it is, and sent the moment the sixth digit lands — nobody presses a button for a code they just typed.
 */
import { ref, onMounted, watch } from 'vue'

const props = defineProps<{ label: string; busy?: boolean; error?: string; autofocus?: boolean }>()
const emit = defineEmits<{ (e: 'code', code: string): void }>()
const value = ref('')
const el = ref<HTMLInputElement | null>(null)
onMounted(() => { if (props.autofocus !== false) el.value?.focus() })
const digits = () => value.value.replace(/\D/g, '')
function input() {
  value.value = digits().slice(0, 6)
  if (value.value.length === 6 && !props.busy) emit('code', value.value)
}
/* a wrong code clears the field and puts the cursor back, ready for the next one */
watch(() => props.error, (e) => { if (e) { value.value = ''; el.value?.focus() } })
defineExpose({ submit: () => { if (digits().length === 6) emit('code', digits()) }, focus: () => el.value?.focus() })
</script>

<template>
  <label class="tfc">
    <span class="tfc-label">{{ label }}</span>
    <input
      ref="el" v-model="value" class="tfc-input" type="text" inputmode="numeric" autocomplete="one-time-code"
      pattern="[0-9 ]*" maxlength="9" spellcheck="false" :aria-invalid="!!error" :disabled="busy" placeholder="000000"
      @input="input" />
    <span v-if="error" class="tfc-error" role="alert">{{ error }}</span>
  </label>
</template>

<style>
.tfc { display: grid; gap: 8px; }
.tfc-label { font: 600 13px/1.3 var(--f); color: var(--ink2, var(--ink)); }
.tfc-input { box-sizing: border-box; width: 100%; max-width: 15rem; padding: 12px 14px; border: 1px solid var(--hair); border-radius: 12px;
  background: var(--paper); color: var(--ink); font: 600 24px/1 var(--m, ui-monospace, monospace); letter-spacing: .32em; text-align: center; }
.tfc-input::placeholder { color: var(--ink3, var(--ink)); opacity: .35; }
.tfc-input:focus { outline: 2px solid var(--accent, var(--ink)); outline-offset: 1px; border-color: transparent; }
.tfc-input[aria-invalid="true"] { border-color: var(--bad, #b3261e); }
.tfc-error { font: 400 13.5px/1.45 var(--f); color: var(--bad, #b3261e); max-width: 34rem; }
</style>
