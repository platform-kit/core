<script setup lang="ts">
/*
 * A landing page, assembled from its markdown: the sections it names, in
 * order, each with its props. The root page and any other page route land
 * here. Where an experiment names several pages on the route as its variants,
 * the experiments module decides which one this visitor sees. A draft from the
 * admin's live preview arrives through inject in place of the compiled page.
 */
import { computed, inject, watch, nextTick, onBeforeUnmount, watchEffect } from 'vue'
import SiteLayout from '../layouts/SiteLayout.vue'
import { ROUTES } from '../router.js'
import { SECTIONS, resolve, preloadSections } from '../components/landing/index.js'
import { look } from 'platformkit/lib/look.js'
import { initLanding } from '../components/landingEffects.js'
import { choosePage, expose } from 'platformkit/lib/experiments.js'
import { headForPage } from 'platformkit/lib/seo.js'
import ScrollProgress from '../components/landing/ScrollProgress.vue'
import { siteFooterOff } from 'platformkit/lib/chrome.js'
import { askContent, readContent } from 'platformkit/lib/content-query.js'
import { pagesAtQuery } from 'platformkit/lib/content.js'

const props = defineProps({ path: { type: String, default: '/' } })
/* the sections every page on this route names, each variant's included, fetched before the page is drawn (lib/page-code.ts) */
/* the pages themselves through their query (lib/content.ts, pagesAtQuery): the page file carries them */
defineOptions({ preload: async (path: string) => preloadSections(((await askContent(pagesAtQuery, path)) || []).flatMap((p: any) => p.sections || []), look.value) })
const preview = inject<any>('dl-preview', null)
const page = computed(() => (preview ? preview.value : choosePage(readContent(pagesAtQuery, props.path) || [])))
/* a variant dealt by a running A/B test: the page file carries every variant and puts this visitor's in place before the first paint (build/prerender-app.mts) */
const experimentShown = computed(() => (!preview && page.value?.experiment && ['assigned', 'built'].includes(page.value?.decided) ? page.value.experiment : undefined))
/* each section as the current look renders it; the key carries the look so a
   change of look remounts the sections (and restarts the effects below) */
/* a section marked `hidden: true` stays in the page file and off the page (the admin preview included) */
const sections = computed(() => ((page.value && page.value.sections) || []).filter((s: any) => !(s && s.hidden)).map((s: any, i: string) => {
  const comp = resolve(s.component, look.value)
  if (!SECTIONS[s.component] && import.meta.env.DEV) console.warn('[pages] unknown section', s.component)
  /* a section's tone and anchor are the page's to set and the ground's to draw: stamped on the section's root, never handed to it as props */
  const { tone, anchor, glow, ground, spacing, width, reveal, ...props } = s.props || {}
  const or = (v: string, none: string) => (v && v !== none ? v : undefined)
  return comp ? { key: look.value + ':' + i + ':' + s.component, comp, props, tone: or(tone, 'paper'), anchor: anchor || undefined, glow: or(glow, 'none'), ground: or(ground, 'none'), spacing: or(spacing, 'normal'), width: or(width, 'normal'), reveal: or(reveal, 'none') } : null
}).filter(Boolean))

/* the effects read the DOM the sections just produced, so they wait a tick;
   a page change (another variant in the preview) restarts them */
let teardown: any = null
watch([page, look], async ([p]) => {
  if (teardown) { teardown(); teardown = null }
  if (!preview) headForPage(p)
  if (!p || import.meta.env.SSR) return   /* the server only needs the head; the effects belong to the browser */
  await nextTick()
  teardown = initLanding()
  if (!preview) expose(p)
}, { immediate: true, flush: 'post' })
onBeforeUnmount(() => { if (teardown) teardown() })

/* THE LAYOUT DRAWS THE SITE'S FOOTER unless this page says otherwise — because its markdown says
   footer: false, or because its own sections name a Footer and it would otherwise end in two. Read
   from the page's OWN sections, not the rendered ones, which carry only a resolved component; and
   it follows the page rather than the mount, so switching variants in the preview cannot leave the
   flag saying the wrong thing. */
watchEffect(() => {
  const pg = page.value || {}
  siteFooterOff.value = pg.footer === false
    || ((pg.sections || []).some((x: { component: any }) => String((x && x.component) || '') === 'Footer'))
})
onBeforeUnmount(() => { siteFooterOff.value = false })
</script>

<template>
  <SiteLayout transparent :current="ROUTES.home">
    <section data-tab="landing" class="lpsection lpsectionfull" :data-experiment="experimentShown">
      <div class="lproot lpfull">
        <div class="lpbg"></div>
        <div class="lpblobs"><span class="lpblob lpb1"></span><span class="lpblob lpb2"></span><span class="lpblob lpb3"></span></div>
        <div class="lpgrain"></div>
        <component v-for="(s, i) in sections" :is="s.comp" :key="s.key" v-bind="s.props" :data-tone="s.tone" :data-glow="s.glow" :data-ground="s.ground" :data-spacing="s.spacing" :data-width="s.width" :data-reveal="s.reveal" :id="s.anchor" :data-section="preview ? i : undefined" />
        <!-- the page's own extras: a thin progress bar as it is read -->
        <ScrollProgress v-if="page && page.progress" />
      </div>
    </section>
  </SiteLayout>
</template>
