<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ARTICLES_BASE, articleHref } from 'platformkit/lib/articles-path.js'
/* pageAddress(path): the slash form of a page's address, '/content/articles?kind=audio' → '/content/articles/?kind=audio' (src/lib/address.ts) */
import { pageAddress } from 'platformkit/lib/address.js'
import { articleIndex } from 'platformkit/lib/content.js'
import { mediaBadge, pieceKinds, longDate } from './meta'
import { us } from 'platformkit/lib/content.js'
import { lookUpAll, runtimeText, totalSeconds } from '../../lib/media-runtime.js'
/*
 * THE ARTICLES INDEX. The newest piece leads as a cover, its title set over its own picture the way its page's
 * hero is; the rest follow in one grid that always fills the reading width (two pieces take two columns, three
 * take three), every card the same frame. A video, a recording or a playlist says so on a chip with its mark;
 * reading time is shown only for a piece that is read; a piece with audio or video shows its running time instead.
 */
/* THE KIND FILTERS: Text, Audio, Video and Playlists (components/content/meta.ts pieceKinds decides a piece's kinds: a
   playlist of only audio, YouTube/Vimeo forced to audio included, is also Audio, one of only video also Video), any number on
   at once, a piece listed when any of its kinds is on; none on (All) lists everything. The choice lives in the address, /content/articles?kind=audio,video (the segment is the site's), so it
   can be shared; the older ?media (a landing page's "browse audio and video" link) means every kind with media. Only the
   kinds the site has are offered, and the bar is hidden when there is only one. */
const T = us('library').article.index
const KINDS = ['text', 'audio', 'video', 'playlist'] as const
type Kind = typeof KINDS[number]
const all = computed(() => articleIndex())
const kindsOf = (a: any): Kind[] => pieceKinds(a.data.media)
const present = computed(() => KINDS.filter((k) => all.value.some((a: any) => kindsOf(a).includes(k))))
const label: Record<Kind, string> = { text: T.text, audio: T.audio, video: T.video, playlist: T.playlists }
const fromQuery = (): Kind[] => {
  if (typeof location === 'undefined') return []
  const q = new URLSearchParams(location.search)
  if (q.has('media')) return present.value.filter((k) => k !== 'text')
  return (q.get('kind') || '').split(',').filter((k): k is Kind => (present.value as readonly string[]).includes(k))
}
const chosen = ref<Kind[]>(fromQuery())
const articles = computed(() => chosen.value.length ? all.value.filter((a: any) => kindsOf(a).some((k) => chosen.value.includes(k))) : all.value)
const hrefFor = (ks: Kind[]) => ARTICLES_BASE + (ks.length ? '?kind=' + KINDS.filter((k) => ks.includes(k)).join(',') : '')
const setChosen = (ks: Kind[]) => {
  chosen.value = ks
  /* the index's address in its slash form, the one its file answers at (openspec: slash-addresses) */
  history.replaceState(history.state, '', pageAddress(hrefFor(ks)))
}
const toggle = (k: Kind) => setChosen(chosen.value.includes(k) ? chosen.value.filter((c) => c !== k) : [...chosen.value, k])
const syncQuery = () => { chosen.value = fromQuery() }
onMounted(() => {
  window.addEventListener('platformkit:navigate', syncQuery)
  window.addEventListener('popstate', syncQuery)
})
onBeforeUnmount(() => {
  window.removeEventListener('platformkit:navigate', syncQuery)
  window.removeEventListener('popstate', syncQuery)
})
const img = (a: any) => a.data.image || (Array.isArray(a.data.media) ? a.data.media.find((m: any) => m.poster)?.poster : a.data.media?.poster) || null
const badge = (a: any) => mediaBadge(a.data.media)
const lead = () => articles.value[0]
const rest = () => articles.value.slice(1)
/* a read piece gives its reading time; one with audio or video its running time (lib/media-runtime.ts), once every track is known */
const RUNTIME = us('library').media.runtime
const looked = ref<Record<string, number>>({})
onMounted(async () => { looked.value = await lookUpAll(all.value.filter((a: any) => badge(a)).map((a: any) => a.data.media)) })
const lengthOf = (a: any) => { if (!badge(a)) return a.readingTime ? a.readingTime + ' min read' : ''; const s = totalSeconds(a.data.media, looked.value); return s ? runtimeText(s, RUNTIME) : '' }
const meta = (a: any) => [a.date ? longDate(a.date) : '', lengthOf(a)].filter(Boolean)
</script>

<template>
  <div class="wrapwide">
    <header class="pk-head ai-head">
      <p v-if="T.eyebrow" class="lpeyebrow pk-eyebrow">{{ T.eyebrow }}</p>
      <h1>{{ T.heading }}</h1>
      <p class="subtitle">{{ T.subtitle }}</p>
      <div v-if="present.length > 1" class="ai-tabs" role="group" :aria-label="T['filter-aria']">
        <button type="button" :class="{ on: !chosen.length }" :aria-pressed="!chosen.length" @click="setChosen([])">{{ T.all }}</button>
        <button v-for="k in present" :key="k" type="button" :class="{ on: chosen.includes(k) }" :aria-pressed="chosen.includes(k)" @click="toggle(k)">{{ label[k] }}</button>
      </div>
    </header>
  </div>

  <div class="wrapwide ai">
    <a v-if="lead()" class="ai-lead" :class="{ 'no-img': !img(lead()) }" :href="articleHref(lead().id)">
      <img v-if="img(lead())" class="ai-lead-img" :src="img(lead())" alt="" />
      <span class="ai-lead-scrim" aria-hidden="true" />
      <span class="ai-lead-body">
        <span v-if="badge(lead())" class="ai-chip ai-chip-on-dark">
          <svg v-if="badge(lead()) === 'Audio'" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M2 6.5v3M5 4v8M8 2v12M11 5v6M14 7v2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" fill="none" /></svg>
          <svg v-else viewBox="0 0 16 16" width="11" height="11" aria-hidden="true"><path d="M4 2.8v10.4a.8.8 0 0 0 1.2.7l8.3-5.2a.8.8 0 0 0 0-1.4L5.2 2.1a.8.8 0 0 0-1.2.7z" fill="currentColor" /></svg>
          {{ badge(lead()) }}
        </span>
        <h2>{{ lead().title }}</h2>
        <p v-if="lead().description">{{ lead().description }}</p>
        <span class="ai-meta"><span v-for="(m, i) in meta(lead())" :key="i">{{ m }}</span></span>
      </span>
    </a>

    <div v-if="rest().length" class="ai-grid" :style="{ '--n': Math.min(3, rest().length) }">
      <a v-for="a in rest()" :key="a.id" class="ai-card" :href="articleHref(a.id)">
        <span class="ai-pic" :class="{ ph: !img(a) }">
          <img v-if="img(a)" :src="img(a)" alt="" loading="lazy" />
          <span v-if="badge(a)" class="ai-chip ai-chip-on-pic">
            <svg v-if="badge(a) === 'Audio'" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M2 6.5v3M5 4v8M8 2v12M11 5v6M14 7v2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" fill="none" /></svg>
            <svg v-else viewBox="0 0 16 16" width="11" height="11" aria-hidden="true"><path d="M4 2.8v10.4a.8.8 0 0 0 1.2.7l8.3-5.2a.8.8 0 0 0 0-1.4L5.2 2.1a.8.8 0 0 0-1.2.7z" fill="currentColor" /></svg>
            {{ badge(a) }}
          </span>
        </span>
        <span class="ai-body">
          <h2>{{ a.title }}</h2>
          <p v-if="a.description">{{ a.description }}</p>
          <span class="ai-meta"><span v-for="(m, i) in meta(a)" :key="i">{{ m }}</span></span>
        </span>
      </a>
    </div>
  </div>
</template>

<style scoped>
.ai-head { padding-bottom: 8px }
.ai-head h1 { font-family: var(--fd); font-optical-sizing: auto }   /* size, weight and tracking: the page title's (atlas.css h1) */
.ai-tabs { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 22px }
.ai-tabs button { font: inherit; font-size: 14px; cursor: pointer; border: 0; background: none; font-weight: 500; text-decoration: none; color: var(--ink2); padding: 8px 16px; border-radius: 999px;
  box-shadow: inset 0 0 0 1px var(--hair); transition: background 160ms ease, color 160ms ease, transform 120ms ease }
.ai-tabs button:hover { color: var(--ink); background: var(--wash) }
.ai-tabs button:active { transform: scale(.97) }
.ai-tabs button.on { color: var(--paper); background: var(--ink); box-shadow: none }
.ai-tabs button:focus-visible { outline: 2px solid var(--accent, currentColor); outline-offset: 2px }
.ai { display: grid; gap: 28px; padding-top: 28px; padding-bottom: 112px }

/* ── the lead: a cover, as the piece's own page opens ───────────────────────── */
.ai-lead {
  position: relative; display: flex; align-items: flex-end; min-height: clamp(380px, 46vw, 540px);
  border-radius: 24px; overflow: hidden; isolation: isolate; text-decoration: none; color: #fff;
  background: #0b0b10; box-shadow: 0 1px 2px #0000000f, 0 34px 70px -44px #000000a6;
  transition: transform 220ms cubic-bezier(.2, .7, .2, 1), box-shadow 220ms ease;
}
.ai-lead-img { position: absolute; inset: 0; z-index: -2; width: 100%; height: 100%; object-fit: cover;
  transition: scale 700ms cubic-bezier(.2, .7, .2, 1) }
.ai-lead-scrim { position: absolute; inset: 0; z-index: -1; background:
  radial-gradient(130% 120% at 0% 100%, #06060af0 0%, #06060ab8 34%, #06060a52 62%, #06060a00 84%),
  linear-gradient(180deg, #06060a00 40%, #06060a8c 100%) }
.ai-lead.no-img { background: linear-gradient(150deg, var(--accentbg), var(--wash)); color: var(--ink) }
.ai-lead.no-img .ai-lead-scrim { display: none }
.ai-lead-body { display: grid; justify-items: start; gap: 14px; padding: clamp(28px, 4.4vw, 56px); max-width: 760px }
.ai-lead h2 { font-family: var(--fd); font-optical-sizing: auto; font-weight: 600; font-size: clamp(34px, 4.6vw, 58px);
  line-height: 1.02; letter-spacing: -.025em; margin: 0; text-wrap: balance }
.ai-lead p { font-size: clamp(16px, 1.5vw, 18.5px); line-height: 1.5; margin: 0; max-width: 54ch; color: #ffffffd9; text-wrap: pretty }
.ai-lead .ai-meta { color: #ffffffa6 }
.ai-lead.no-img p { color: var(--ink2) }
.ai-lead.no-img .ai-meta { color: var(--ink3) }
.ai-lead:hover { transform: translateY(-2px); box-shadow: 0 1px 2px #0000000f, 0 42px 80px -44px #000000b3 }
.ai-lead:hover .ai-lead-img { scale: 1.03 }

/* ── the rest: one grid that fills the width, one frame for every card ──────── */
.ai-grid { display: grid; grid-template-columns: repeat(var(--n, 3), minmax(0, 1fr)); gap: 28px }
.ai-card {
  display: flex; flex-direction: column; text-decoration: none; color: var(--ink);
  background: var(--paper); border: 1px solid var(--hair); border-radius: 22px; overflow: hidden;
  box-shadow: 0 1px 2px #0000000a, 0 30px 60px -44px #00000040;
  transition: transform 220ms cubic-bezier(.2, .7, .2, 1), box-shadow 220ms ease, border-color 220ms ease;
}
.ai-card:hover { transform: translateY(-2px); border-color: color-mix(in srgb, var(--ink) 18%, transparent);
  box-shadow: 0 1px 2px #0000000a, 0 36px 70px -40px #00000059 }
.ai-pic { position: relative; display: block; aspect-ratio: 16 / 9; overflow: hidden; background: #0b0b10 }
.ai-pic.ph { background: linear-gradient(150deg, var(--accentbg), var(--wash)) }
.ai-pic img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block;
  transition: scale 700ms cubic-bezier(.2, .7, .2, 1) }
.ai-card:hover .ai-pic img { scale: 1.03 }
.ai-body { display: grid; align-content: start; gap: 10px; flex: 1; padding: 24px 28px 26px }
.ai-card h2 { font-family: var(--fd); font-optical-sizing: auto; font-weight: 600; font-size: clamp(21px, 1.9vw, 26px);
  line-height: 1.15; letter-spacing: -.018em; margin: 0; text-wrap: balance }
.ai-card p { font-size: 15px; line-height: 1.55; color: var(--ink2); margin: 0; max-width: 60ch; text-wrap: pretty }
.ai-card .ai-meta { margin-top: auto; padding-top: 8px }

/* ── shared pieces ─────────────────────────────────────────────────────────── */
.ai-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 0 10px; font-family: var(--m); font-size: 11px;
  letter-spacing: .04em; color: var(--ink3) }
.ai-meta span + span::before { content: ''; display: inline-block; width: 3px; height: 3px; border-radius: 50%;
  background: currentColor; opacity: .6; margin-right: 10px; vertical-align: middle }
.ai-chip { display: inline-flex; align-items: center; gap: 7px; font-family: var(--m); font-size: 10.5px; font-weight: 500;
  letter-spacing: .12em; text-transform: uppercase; border-radius: 999px; padding: 6px 11px 6px 9px; line-height: 1 }
.ai-chip-on-dark { color: #fff; background: #ffffff1f; box-shadow: inset 0 0 0 1px #ffffff33; backdrop-filter: blur(10px) }
.ai-chip-on-pic { position: absolute; left: 14px; top: 14px; color: #14110e; background: #fffdf8f2;
  box-shadow: 0 6px 16px -8px #00000080 }

@media (max-width: 980px) { .ai-grid { grid-template-columns: repeat(min(var(--n, 3), 2), minmax(0, 1fr)) } }
@media (max-width: 640px) {
  .ai { gap: 20px }
  .ai-grid { grid-template-columns: 1fr; gap: 20px }
  .ai-lead { min-height: 440px; border-radius: 20px }
  .ai-card { border-radius: 20px }
  .ai-body { padding: 20px 22px 22px }
}
@media (prefers-reduced-motion: reduce) {
  .ai-lead, .ai-card, .ai-lead-img, .ai-pic img { transition: none }
}
</style>
