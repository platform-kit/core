<script setup lang="ts">
/*
 * THE STATUS PICKER (openspec: community-places-one-look): how every inbox chooses which state of its conversations to show
 * (open, waiting on us, resolved, done, all). One control for all of them, so an inbox of two states and one of four look and
 * work alike: a button naming the state shown and how many are in it, and a list of every state with its count. Its words are
 * the inbox's own (each passes its options); it says nothing of its own.
 *
 * A listbox in the WAI-ARIA sense: the button opens it, the arrows move, Enter or a click chooses, Escape or a click outside
 * closes and gives the focus back to the button.
 */
import { ref, computed, nextTick, onMounted, onBeforeUnmount, type PropType } from 'vue'

type Option = { value: string; label: string; count?: number | null }
const props = defineProps({
  modelValue: { type: String, required: true },
  options: { type: Array as PropType<Option[]>, required: true },
  /* what the list chooses, for a screen reader ("State") */
  label: { type: String, default: '' },
})
const emit = defineEmits<{ (e: 'update:modelValue', v: string): void }>()

const open = ref(false)
const at = ref(0)
const root = ref<HTMLElement | null>(null)
const button = ref<HTMLButtonElement | null>(null)
const list = ref<HTMLElement | null>(null)
const uid = 'stp-' + Math.random().toString(36).slice(2, 8)
const current = computed(() => props.options.find((o) => o.value === props.modelValue) || props.options[0])
const shown = (n: any) => n != null && n !== ''

async function show() {
  at.value = Math.max(0, props.options.findIndex((o) => o.value === props.modelValue))
  open.value = true
  await nextTick()
  list.value?.focus()
}
function hide(back = true) { open.value = false; if (back) button.value?.focus() }
function choose(i: number) { const o = props.options[i]; if (o) emit('update:modelValue', o.value); hide() }
function key(e: KeyboardEvent) {
  const n = props.options.length
  if (e.key === 'ArrowDown') { e.preventDefault(); at.value = (at.value + 1) % n }
  else if (e.key === 'ArrowUp') { e.preventDefault(); at.value = (at.value - 1 + n) % n }
  else if (e.key === 'Home') { e.preventDefault(); at.value = 0 }
  else if (e.key === 'End') { e.preventDefault(); at.value = n - 1 }
  else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(at.value) }
  else if (e.key === 'Escape' || e.key === 'Tab') { hide(e.key === 'Escape') }
}
const outside = (e: Event) => { if (open.value && root.value && !root.value.contains(e.target as Node)) hide(false) }
onMounted(() => document.addEventListener('pointerdown', outside))
onBeforeUnmount(() => document.removeEventListener('pointerdown', outside))
</script>

<template>
  <div ref="root" class="stp" :class="{ open }">
    <button ref="button" type="button" class="stp-btn" aria-haspopup="listbox" :aria-expanded="open" :aria-label="label ? label + ': ' + (current ? current.label : '') : undefined"
            @click="open ? hide() : show()" @keydown.down.prevent="show()">
      <span class="stp-word">{{ current ? current.label : '' }}</span>
      <i v-if="current && shown(current.count)" class="stp-n">{{ current.count }}</i>
      <svg class="stp-chev" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg>
    </button>
    <Transition name="stp-drop">
      <ul v-if="open" :id="uid" ref="list" class="stp-list" role="listbox" tabindex="-1" :aria-label="label || undefined"
          :aria-activedescendant="uid + '-' + at" @keydown="key">
        <li v-for="(o, i) in options" :id="uid + '-' + i" :key="o.value" role="option" :aria-selected="o.value === modelValue"
            :class="{ at: i === at, on: o.value === modelValue }" @pointerenter="at = i" @click="choose(i)">
          <svg class="stp-tick" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3.5 8.5 3 3 6-7" /></svg>
          <span class="stp-word">{{ o.label }}</span>
          <i v-if="shown(o.count)" class="stp-n">{{ o.count }}</i>
        </li>
      </ul>
    </Transition>
  </div>
</template>

<style scoped>
.stp { position: relative; display: inline-block; max-width: 100% }
.stp-btn { display: inline-flex; align-items: center; gap: 8px; max-width: 100%; height: 32px; padding: 0 8px 0 11px; box-sizing: border-box;
  font: inherit; font-size: 13.5px; font-weight: 600; color: var(--ink); background: var(--paper);
  border: 1px solid var(--hair); border-radius: 9px; cursor: pointer; transition: border-color .15s, background .15s }
.stp-btn:hover, .stp.open .stp-btn { border-color: color-mix(in srgb, var(--ink) 28%, transparent) }
.stp-btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px }
.stp-word { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.stp-n { flex: none; font-style: normal; font-size: 12px; font-weight: 600; line-height: 19px; padding: 0 6px;
  color: var(--ink2); background: color-mix(in srgb, var(--ink) 7%, transparent); border-radius: 999px; font-variant-numeric: tabular-nums }
.stp-chev { flex: none; color: var(--ink2); transition: transform .2s }
.stp.open .stp-chev { transform: rotate(180deg) }
.stp-list { position: absolute; z-index: 40; top: calc(100% + 6px); left: 0; min-width: max(100%, 200px); margin: 0; padding: 5px; list-style: none;
  background: var(--paper); border: 1px solid var(--hair); border-radius: 11px; box-shadow: 0 12px 32px color-mix(in srgb, var(--ink) 16%, transparent); outline: none }
.stp-list li { display: flex; align-items: center; gap: 8px; padding: 8px 10px 8px 8px; border-radius: 7px; font-size: 13.5px; color: var(--ink2); cursor: pointer }
.stp-list li.at { background: color-mix(in srgb, var(--ink) 6%, transparent); color: var(--ink) }
.stp-list li.on { color: var(--ink); font-weight: 600 }
.stp-list li .stp-word { flex: 1 }
.stp-tick { flex: none; visibility: hidden; color: var(--accent) }
.stp-list li.on .stp-tick { visibility: visible }
.stp-drop-enter-active, .stp-drop-leave-active { transition: opacity .14s, transform .14s cubic-bezier(.2, .8, .2, 1) }
.stp-drop-enter-from, .stp-drop-leave-to { opacity: 0; transform: translateY(-4px) }
@media (prefers-reduced-motion: reduce) { .stp-drop-enter-active, .stp-drop-leave-active, .stp-chev { transition: none } }
</style>
