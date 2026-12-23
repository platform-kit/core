<script setup lang="ts">
import type { PropType } from 'vue'
/*
 * AN AGREEMENT (the kit's AgreementInput; openspec: form-agreement-field): the text of the form's div the field names,
 * in a box that scrolls, and a box to tick. With `read: required`, the default, the box stays unticked until the text
 * has been scrolled to its end — a text short enough to need no scrolling counts as read. The value is true or false;
 * the server keeps what was agreed to, from the form as it has it, never from here.
 */
import { ref, computed, onMounted, nextTick } from 'vue'
import FmLabel from './FmLabel.vue'
import FmCopy from './FmCopy.vue'
const props = defineProps({ field: { type: Object as PropType<any>, required: true }, modelValue: { type: [Boolean, String] as PropType<boolean | string>, default: false }, ctx: { type: Object as PropType<any>, default: () => ({}) }, words: { type: Object as PropType<any>, default: () => ({}) }, error: { type: String, default: '' }, autofocus: { type: Boolean, default: false } })
const emit = defineEmits(['update:modelValue', 'enter'])
const p = props.field.params || {}
const id = 'f_' + props.field.name
const w = (k: string, fallback: string) => props.words[k] || fallback
const agreed = computed(() => props.modelValue === true || props.modelValue === 'true')
const box = ref<HTMLElement | null>(null)
const read = ref(p.read === 'optional' || agreed.value)
/* the end reached, or nothing to scroll: a pixel's slack for rounding */
function check() { const el = box.value; if (el && el.scrollTop + el.clientHeight >= el.scrollHeight - 2) read.value = true }
onMounted(async () => { await nextTick(); check() })
function toggle(e: Event) { emit('update:modelValue', (e.target as HTMLInputElement).checked) }
</script>

<template>
  <div class="ff ff-agreement" :class="{ 'ff-err': error }">
    <FmLabel :field="field" :ctx="ctx" :words="words" :id="id + '_text'" tag="p" />
    <div :id="id + '_text'" ref="box" class="ff-agreement-text" tabindex="0" role="document" @scroll.passive="check">
      <FmCopy :md="p.agreement || ''" :ctx="ctx" />
    </div>
    <label class="ff-agreement-agree" :class="{ 'is-waiting': !read }">
      <input :id="id" type="checkbox" :checked="agreed" :disabled="!read" :aria-describedby="id + '_text'" @change="toggle" />
      <span>{{ p.agree || w('agreement-agree', 'I have read and agree to this.') }}</span>
    </label>
    <p v-if="!read" class="ff-agreement-hint">{{ w('agreement-read', 'Scroll to the end to agree.') }}</p>
    <p v-if="error" class="ff-msg" role="alert">{{ error }}</p>
  </div>
</template>
