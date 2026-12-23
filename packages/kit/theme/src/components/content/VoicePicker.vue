<script lang="ts">
import { shallowReactive as shared } from 'vue'
/* the flags, shared by every picker and fetched once each; a page with a picker hidden in a panel asks for them as soon
   as it knows its voices (preloadFlags), so they are there when the panel opens. The pattern must not end in a plain .js:
   a production build's CommonJS step would open it as a file (build/glob-patterns.test.mts) */
const FLAG_MODULES = import.meta.glob<string>('#flags/[A-Z]*.{js,mjs}', { import: 'default' })
const FLAGS = shared<Record<string, string>>({})
function flagFor(code: string) {
  if (code in FLAGS) return
  FLAGS[code] = ''
  const k = Object.keys(FLAG_MODULES).find((p) => p.endsWith('/' + code + '.js'))
  if (k) FLAG_MODULES[k]().then((svg) => { FLAGS[code] = svg }, () => {})
}
export function preloadFlags(options: { country?: string }[]) { for (const e of options) if (e.country) flagFor(e.country) }
</script>

<script setup lang="ts">
/*
 * THE VOICE PICKER (openspec: article-tts). A button that opens a list of voices — a listbox with the keyboard and
 * screen-reader behaviour of a native select (arrow keys, Home and End, type-ahead, Enter or Space to choose, Escape to
 * close, focus back on the button, the chosen voice announced) — because a native select cannot show what a voice is
 * marked with: a female or male symbol where the voice gives a gender, the country's flag where it gives a country, and
 * its credit after the name, small and faint ("Male 1 by Example Labs"). A voice with none of these shows its name alone.
 *
 * Flags are country-flag-icons' (MIT), one small module per country, fetched only for a country a shown voice names.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { us } from 'platformkit/lib/content.js'
import type { VoiceEntry } from 'platformkit/modules/tts/index.js'

/* inline: the list shown open, in place (a settings panel), with no button; the same keys move through it and choose */
const props = withDefaults(defineProps<{ options: VoiceEntry[], modelValue: string, disabled?: boolean, label?: string, inline?: boolean }>(), { disabled: false, label: '', inline: false })
const emit = defineEmits<{ 'update:modelValue': [id: string] }>()
const A = (us('library').reader || {}).audio || {}

/* a voice's name: its own label; the kit's engine's F1–F5 / M1–M5 by the strings' plain labels; else its own name
   (the id, where the id is not its service and its name together), capitalised */
function nameOf(e: VoiceEntry) {
  if (e.label) return e.label
  const id = e.name || e.id
  const own = /^([FM])([0-9]+)$/.exec(id)
  const label = own ? A[own[1] === 'F' ? 'voice-female' : 'voice-male'] : ''
  return label ? String(label).replace('{n}', own![2]) : id.charAt(0).toUpperCase() + id.slice(1)
}
const by = (e: VoiceEntry) => (e.credit ? String(A['voice-by'] || 'by {credit}').replace('{credit}', e.credit) : '')
/* the parts of a country without a code of their own in the browser's region names */
const PARTS: Record<string, string> = { 'GB-ENG': 'England', 'GB-SCT': 'Scotland', 'GB-WLS': 'Wales', 'GB-NIR': 'Northern Ireland', 'ES-CT': 'Catalonia' }
let regions: Intl.DisplayNames | null = null
function countryName(code: string) {
  if (PARTS[code]) return PARTS[code]
  try { regions ||= new Intl.DisplayNames([document?.documentElement?.lang || 'en'], { type: 'region' }); return regions.of(code) || code } catch { return code }
}
const genderName = (g?: string) => (g ? String(A['gender-' + g] || g) : '')
/* what a screen reader hears for a voice: its name, then what the marks show, then the credit */
const spoken = (e: VoiceEntry) => [nameOf(e), genderName(e.gender), e.country ? countryName(e.country) : '', by(e)].filter(Boolean).join(', ')

/* ---- the flags, fetched as they are shown ---- */
const flags = FLAGS
watch(() => props.options.map((e) => e.country).filter(Boolean), (codes) => { for (const c of codes) flagFor(c as string) }, { immediate: true })

/* ---- the listbox ---- */
const uid = 'vp' + Math.random().toString(36).slice(2, 8)
const open = ref(false)
const active = ref(0)
const button = ref<HTMLButtonElement | null>(null)
const list = ref<HTMLUListElement | null>(null)
/* a column of marks is kept only where some voice has one, so a list with no countries has no empty flag slot */
const flagged = computed(() => props.options.some((e) => e.country))
const gendered = computed(() => props.options.some((e) => e.gender))
const current = computed(() => props.options.find((e) => e.id === props.modelValue) || props.options[0])
/* a long list is five rows tall and scrolls, half of the next row showing that there is more; a short one shows whole */
const ROWS = 5
const long = computed(() => props.options.length > ROWS)
const marked = computed(() => props.options.some((e) => e.gender || e.country))

function show() {
  if (props.disabled) return
  active.value = Math.max(0, props.options.findIndex((e) => e.id === props.modelValue))
  open.value = true
  nextTick(() => { list.value?.focus({ preventScroll: true }); scrollActive(true) })
}
function close(focus = true) { open.value = false; if (focus) nextTick(() => button.value?.focus()) }
function choose(i: number) { const e = props.options[i]; if (props.inline) active.value = i; else close(); if (e && e.id !== props.modelValue) emit('update:modelValue', e.id) }
/* only the list itself is moved, never the panel or the page it is in */
function scrollActive(centre = false) {
  const l = list.value, o = l?.children[active.value] as HTMLElement | undefined
  if (!l || !o) return
  const top = o.offsetTop, end = top + o.offsetHeight
  if (centre) l.scrollTop = top - (l.clientHeight - o.offsetHeight) / 2
  else if (top < l.scrollTop) l.scrollTop = top
  else if (end > l.scrollTop + l.clientHeight) l.scrollTop = end - l.clientHeight
}
/* a panel opened, or handed another engine's voices: the chosen one is in view */
onMounted(() => scrollActive(true))
watch(() => props.options, () => { if (props.inline) { active.value = Math.max(0, props.options.findIndex((e) => e.id === props.modelValue)); nextTick(() => scrollActive(true)) } })
let typed = '', typedAt = 0
function onListKey(e: KeyboardEvent) {
  const n = props.options.length
  const go = (i: number) => { active.value = (i + n) % n; scrollActive() }
  if (e.key === 'ArrowDown') { e.preventDefault(); go(active.value + 1) }
  else if (e.key === 'ArrowUp') { e.preventDefault(); go(active.value - 1) }
  else if (e.key === 'Home') { e.preventDefault(); go(0) }
  else if (e.key === 'End') { e.preventDefault(); go(n - 1) }
  else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(active.value) }
  else if (e.key === 'Escape' && !props.inline) { e.preventDefault(); close() }
  else if (e.key === 'Tab' && !props.inline) close(false)
  else if (e.key.length === 1 && /\S/.test(e.key)) {
    /* type-ahead: the next voice whose name starts with what was typed in the last half second */
    const now = Date.now()
    typed = (now - typedAt > 500 ? '' : typed) + e.key.toLowerCase(); typedAt = now
    for (let k = 1; k <= n; k++) { const i = (active.value + (typed.length > 1 ? k - 1 : k)) % n; if (nameOf(props.options[i]).toLowerCase().startsWith(typed)) { go(i); break } }
  }
}
function onButtonKey(e: KeyboardEvent) { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); show() } }
/* a click anywhere else closes it */
function outside(e: PointerEvent) { const t = e.target as Node; if (open.value && !button.value?.contains(t) && !list.value?.contains(t)) close(false) }
/* inline, the active option follows the chosen one */
watch(() => props.modelValue, () => { if (props.inline) active.value = Math.max(0, props.options.findIndex((e) => e.id === props.modelValue)) }, { immediate: true })
watch(open, (o) => { if (o) document.addEventListener('pointerdown', outside, true); else document.removeEventListener('pointerdown', outside, true) })
onBeforeUnmount(() => document.removeEventListener('pointerdown', outside, true))
</script>

<template>
  <span class="vp" :class="{ open, inline, long }">
    <button v-if="!inline" ref="button" type="button" class="vp-button" :disabled="disabled" aria-haspopup="listbox" :aria-expanded="open" :aria-controls="uid"
            :aria-label="(label ? label + ': ' : '') + (current ? spoken(current) : '')" @click="open ? close() : show()" @keydown="onButtonKey">
      <template v-if="current">
        <span v-if="marked" class="vp-marks" aria-hidden="true">
          <span v-if="current.country" class="vp-flag" v-html="flags[current.country] || ''" />
          <svg v-if="current.gender === 'female'" class="vp-g" viewBox="0 0 12 12" width="11" height="11"><circle cx="6" cy="4.2" r="3" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M6 7.2v4M4.2 9.6h3.6" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>
          <svg v-else-if="current.gender === 'male'" class="vp-g" viewBox="0 0 12 12" width="11" height="11"><circle cx="4.8" cy="7.2" r="3" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M7 5l3.6-3.6M7.6 1.4h3v3" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </span>
        <span class="vp-name">{{ nameOf(current) }}</span><span v-if="current.credit" class="vp-by">{{ by(current) }}</span>
      </template>
      <svg class="vp-chev" viewBox="0 0 10 6" width="10" height="6" aria-hidden="true"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>
    </button>
    <ul v-show="open || inline" :id="uid" ref="list" class="vp-list" role="listbox" :tabindex="inline ? 0 : -1" :aria-label="label || undefined"
        :aria-activedescendant="uid + '-' + active" @keydown="onListKey">
      <li v-for="(e, i) in options" :id="uid + '-' + i" :key="e.id" role="option" class="vp-option" :class="{ active: i === active }"
          :aria-selected="e.id === modelValue" :aria-label="spoken(e)" @click="choose(i)" @pointermove="active = i">
        <span v-if="marked" class="vp-marks" aria-hidden="true">
          <span v-if="flagged" class="vp-flag" :class="{ none: !e.country }" v-html="(e.country && flags[e.country]) || ''" />
          <svg v-if="e.gender === 'female'" class="vp-g" viewBox="0 0 12 12" width="11" height="11"><circle cx="6" cy="4.2" r="3" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M6 7.2v4M4.2 9.6h3.6" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>
          <svg v-else-if="e.gender === 'male'" class="vp-g" viewBox="0 0 12 12" width="11" height="11"><circle cx="4.8" cy="7.2" r="3" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M7 5l3.6-3.6M7.6 1.4h3v3" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>
          <span v-else-if="gendered" class="vp-g none" />
        </span>
        <span class="vp-name">{{ nameOf(e) }}</span><span v-if="e.credit" class="vp-by">{{ by(e) }}</span>
        <svg v-if="e.id === modelValue" class="vp-check" viewBox="0 0 12 10" width="11" height="9" aria-hidden="true"><path d="M1 5.5 4.4 8.5 11 1.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </li>
    </ul>
  </span>
</template>

<style scoped>
.vp { position: relative; display: inline-flex; font: 11px var(--m); color: inherit }
.vp-button { display: inline-flex; align-items: center; gap: 6px; border: 1px solid color-mix(in srgb, currentColor 28%, transparent); border-radius: 999px; padding: 4px 10px; background: transparent; color: inherit; font: inherit; cursor: pointer; max-width: 100%; white-space: nowrap }
.vp-button:hover:not(:disabled) { border-color: color-mix(in srgb, currentColor 50%, transparent) }
.vp-button:disabled { opacity: .5; cursor: default }
.vp-button:focus-visible, .vp-list:focus-visible { outline: 2px solid var(--accent, currentColor); outline-offset: 2px }
.vp-chev { flex: none; opacity: .6; margin-left: 2px }
.vp-name { overflow: hidden; text-overflow: ellipsis }
/* the credit: after the name, small and faint */
.vp-by { font-size: 10px; opacity: .5; margin-left: -2px }
.vp-marks { display: inline-flex; align-items: center; gap: 4px; flex: none }
.vp-flag { display: inline-flex; width: 15px; height: 10px; border-radius: 2px; overflow: hidden; box-shadow: 0 0 0 1px color-mix(in srgb, currentColor 15%, transparent) }
.vp-flag.none { box-shadow: none }
.vp-flag :deep(svg) { width: 100%; height: 100%; display: block }
.vp-g { flex: none; opacity: .7 }
.vp-g.none { width: 11px; height: 11px }
.vp-list { position: absolute; z-index: 30; right: 0; top: calc(100% + 6px); min-width: 100%; margin: 0; padding: 4px; list-style: none;
  background: var(--pg, var(--paper, Canvas)); color: var(--pgink, var(--ink, CanvasText)); border: 1px solid var(--pghair, var(--hair, color-mix(in srgb, currentColor 16%, transparent))); border-radius: 10px; box-shadow: 0 10px 30px rgba(0,0,0,.18) }
.vp.inline { display: block }
.vp.inline .vp-list { position: static; box-shadow: none; border: 0; max-height: none; min-width: 0; background: none; color: inherit; padding: 1px; display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 4px }
.vp.inline .vp-option { border: 1px solid color-mix(in srgb, currentColor 14%, transparent) }
.vp.inline .vp-option[aria-selected="true"] { border-color: currentColor }
/* more than five voices: five rows and half of the next, in one column (rows are the same height so the cut is always
   mid-row); taller rows where a finger chooses */
.vp.long { --row: 32px; --gap: 0px }
.vp.long.inline { --gap: 4px }
.vp.long .vp-list { position: relative; max-height: calc(5.5 * var(--row) + 5 * var(--gap) + 4px); overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin }
.vp.long:not(.inline) .vp-list { position: absolute }
.vp.long.inline .vp-list { grid-template-columns: 1fr; grid-auto-rows: var(--row) }
.vp.long .vp-option { height: var(--row); box-sizing: border-box; padding-block: 0 }
@media (pointer: coarse) { .vp.long { --row: 42px } }
.vp-option { display: flex; align-items: center; gap: 6px; padding: 7px 10px; border-radius: 7px; cursor: pointer; white-space: nowrap }
.vp-option.active { background: color-mix(in srgb, currentColor 9%, transparent) }
.vp-option[aria-selected="true"] .vp-name { font-weight: 600 }
.vp-check { margin-left: auto; padding-left: 10px; flex: none; box-sizing: content-box }
@media (prefers-reduced-motion: no-preference) { .vp-button, .vp-option { transition: background-color .12s, border-color .12s } }
</style>
