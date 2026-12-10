<script setup lang="ts">
/* THE DETAILS OF AN OPEN CONVERSATION, behind one button. A title bar carries the conversation's
   name and the actions on it, and nothing else: when it was opened, where it came from, who the
   contact is, why it is held. Those open here, in a modal, one line each, so the bar never
   crowds. A native <dialog> gives the focus trap, Escape and the backdrop for free. */
import { ref } from 'vue'

type Line = { text: string, title?: string, href?: string, tone?: string }
const props = defineProps<{ label: string, heading: string, lines: Line[], closeLabel: string }>()
const box = ref<HTMLDialogElement | null>(null)
const open = () => box.value?.showModal()
const shut = () => box.value?.close()
/* a click on the backdrop lands on the dialog itself, never on its panel */
const outside = (e: MouseEvent) => { if (e.target === box.value) shut() }
</script>

<template>
  <button v-if="props.lines.length" type="button" class="td-btn" :aria-label="props.label" :title="props.label" aria-haspopup="dialog" @click="open">
    <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="10" cy="10" r="7.25"/><path d="M10 9v4.5"/><circle cx="10" cy="6.4" r=".5" fill="currentColor"/></svg>
  </button>
  <dialog ref="box" class="td" :aria-label="props.heading" @click="outside">
    <div class="td-panel">
      <header class="td-head">
        <h3>{{ props.heading }}</h3>
        <button type="button" class="td-x" :aria-label="props.closeLabel" :title="props.closeLabel" @click="shut"><svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg></button>
      </header>
      <ul class="td-lines">
        <li v-for="(l, i) in props.lines" :key="i" :class="l.tone">
          <a v-if="l.href" :href="l.href" :title="l.title">{{ l.text }}</a>
          <span v-else :title="l.title">{{ l.text }}</span>
        </li>
      </ul>
    </div>
  </dialog>
</template>

<style scoped>
.td-btn { flex: none; display: inline-grid; place-items: center; width: 32px; height: 32px; padding: 0; border: 1px solid transparent; border-radius: 8px; background: none; color: var(--ink2, var(--ink)); cursor: pointer; transition: background .15s, border-color .15s }
.td-btn:hover { background: color-mix(in srgb, var(--ink) 6%, transparent) }
.td-btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px }
.td { width: min(420px, calc(100vw - 32px)); max-height: min(70vh, 560px); padding: 0; border: 1px solid var(--hair); border-radius: 12px; background: var(--paper); color: var(--ink); box-shadow: 0 24px 60px -20px rgba(0,0,0,.35) }
.td::backdrop { background: color-mix(in srgb, #000 38%, transparent) }
.td[open] { animation: td-in .16s ease-out }
@keyframes td-in { from { opacity: 0; transform: translateY(6px) scale(.985) } }
@media (prefers-reduced-motion: reduce) { .td[open] { animation: none } }
.td-panel { display: flex; flex-direction: column }
.td-head { display: flex; align-items: center; gap: 12px; padding: 14px 14px 10px 20px; border-bottom: 1px solid var(--hair) }
.td-head h3 { flex: 1; min-width: 0; margin: 0; font: 600 15px/1.35 var(--fb, inherit); overflow-wrap: anywhere }
.td-x { flex: none; display: grid; place-items: center; width: 32px; height: 32px; padding: 0; border: 0; border-radius: 8px; background: none; color: var(--ink2, var(--ink)); line-height: 0; cursor: pointer }
.td-x:hover { background: color-mix(in srgb, var(--ink) 6%, transparent) }
.td-x:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px }
.td-lines { list-style: none; margin: 0; padding: 6px 0 10px }
.td-lines li { padding: 9px 20px; font: 400 14px/1.45 var(--fb, inherit); overflow-wrap: anywhere }
.td-lines li + li { border-top: 1px solid color-mix(in srgb, var(--hair) 60%, transparent) }
.td-lines li.over { color: #a3160d }
[data-theme='dark'] .td-lines li.over { color: #ff9b8f }
@media (prefers-color-scheme: dark) { :root:not([data-theme='light']) .td-lines li.over { color: #ff9b8f } }
.td-lines a { color: var(--accent); text-decoration: none }
.td-lines a:hover { text-decoration: underline }
</style>
