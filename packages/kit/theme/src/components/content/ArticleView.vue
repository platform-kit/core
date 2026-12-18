<script setup lang="ts">
import { computed, watch, inject, ref } from 'vue'
import { ARTICLES_BASE } from 'platformkit/lib/articles-path.js'
import { articleView } from 'platformkit/lib/content.js'
import { article } from 'platformkit/lib/content.js'
import { contentView } from 'platformkit/lib/analytics.js'
import MarkdownDoc from '../MarkdownDoc.vue'
import MediaBlock from './MediaBlock.vue'
import Gate from '../Gate.vue'
import ArticleCta from '../ArticleCta.vue'
import ArticleTTS from './ArticleTTS.vue'
import { can, entrySubject } from 'platformkit/lib/auth.js'
import SiteClose from '../SiteClose.vue'
import CommentThread from './CommentThread.vue'
import { mediaBadge, longDate, shortDate } from './meta'
import { allowedBy, requiredBy } from 'platformkit/lib/access.js'
import { useGatedPage } from 'platformkit/lib/gated.js'
import { us } from 'platformkit/lib/content.js'
import { lookUpAll, runtimeText, totalSeconds } from '../../lib/media-runtime.js'

const props = defineProps({ id: { type: String, required: true } })
/* the admin's live preview provides a draft entry in place of the compiled one */
const preview = inject<any>('dl-preview', null)
const a = computed(() =>
  preview ? (preview.value ? articleView(preview.value) : null) : article(props.id),
)
/* a canAccess bar in the frontmatter closes the body (hero stays) until the reader clears it */
/* ASKED, NOT DECIDED: the entry carries its own bar and the ability answers (lib/permissions.js).
   The answer is the ladder's — permissions.test.mjs pins the two together — and a site that narrows
   what may be read narrows this with it. */
const allowed = computed(() => can('read', entrySubject({ kind: 'articles', slug: a.value && a.value.slug, canAccess: a.value && a.value.data.canAccess })))
/* a gated article ships without its body (_shared/gate.js); a reader who may read it is sent it by reader-content */
const GW = us('library').reader.gated || {}
const body = useGatedPage('articles', () => !preview && a.value && { id: a.value.id, html: a.value.html, gated: a.value.data.gated }, () => allowed.value)
watch(
  a,
  (v) => {
    if (v && !preview)
      contentView({ kind: 'article', id: props.id, title: v.title, tags: v.data.tags })
  },
  { immediate: true },
)
const img = computed(
  () =>
    a.value &&
    (a.value.data.image ||
      (Array.isArray(a.value.data.media)
        ? a.value.data.media.find((m: { poster: any }) => m.poster)?.poster
        : a.value.data.media?.poster) ||
      null),
)
const badge = computed(() => mediaBadge(a.value && a.value.data.media))
/* a piece with audio or video gives its running time, its tracks added together, in place of a reading time (lib/media-runtime.ts) */
const RUNTIME = us('library').media.runtime
const looked = ref<Record<string, number>>({})
watch(() => a.value && a.value.data.media, async (media) => { looked.value = {}; if (media) looked.value = await lookUpAll([media]) }, { immediate: true })
const runtime = computed(() => { const s = badge.value ? totalSeconds(a.value && a.value.data.media, looked.value) : null; return s ? runtimeText(s, RUNTIME) : '' })
</script>

<template>
  <template v-if="a">
    <!-- full-bleed image hero when the piece has one; a soft gradient otherwise -->
    <div class="art-hero" :class="{ 'has-img': img, 'art-hero-audio': badge === 'Audio' }">
      <img v-if="img" class="art-img" :src="img" alt="" />
      <div class="art-scrim" v-if="img" />
      <div class="wrapwide art-hero-in">
        <a class="art-crumb" :href="ARTICLES_BASE"
          ><span aria-hidden="true">&larr;</span> Articles</a
        >
        <h1>{{ a.title }}</h1>
        <p v-if="a.description" class="art-subtitle">{{ a.description }}</p>
        <div class="art-meta">
          <span v-if="badge" class="art-badge">{{ badge }}</span>
          <!-- the date in words; no byline — everything here is the site's -->
          <template v-if="a.date"
            ><span class="art-meta-item"><span class="art-date-long">{{ longDate(a.date) }}</span><span class="art-date-short">{{ shortDate(a.date) }}</span></span></template
          >
          <template v-if="badge"
            ><span v-if="runtime" class="art-meta-item">{{ runtime }}</span></template
          >
          <template v-else-if="a.readingTime"
            ><span class="art-meta-item">{{ a.readingTime }} min read</span></template
          >
        </div>
      </div>
    </div>

    <div class="art-body">
      <div v-if="a.data.media && allowed" class="art-media" :class="{ 'art-media-audio': badge === 'Audio' }">
        <MediaBlock :media="a.data.media" />
      </div>
      <div v-if="a.data.tts && allowed" class="art-tts">
        <ArticleTTS :slug="a.id" :body="preview ? a.html : body.html.value" :settings="a.data.tts" />
      </div>
      <div class="art-col">
        <div v-if="allowed && body.waiting.value" class="art-prose art-wait" role="status">
          <p class="art-wait-line">{{ body.state.value === 'error' ? GW['page-error'] : GW['page-loading'] }}</p>
          <button v-if="body.state.value === 'error'" type="button" class="art-wait-retry" @click="body.retry">{{ GW.retry }}</button>
        </div>
        <div v-else-if="allowed" class="art-prose"><MarkdownDoc :html="preview ? a.html : body.html.value" /></div>
        <Gate v-else kind="doc" :required="requiredBy(a.data.canAccess)" />
        <!-- the targeted call to action, as the organic end of the piece -->
        <ArticleCta v-if="allowed" :key="a.id" :topics="a.data.tags || []" />
      </div>
    </div>
    <!-- what people say about it, where the file says it takes comments. The component asks the
         database whether this thing has a conversation at all, so a page whose file says nothing
         draws nothing and no page has to check. -->
    <div class="art-comments"><CommentThread kind="article" :subject="id" rule /></div>

    <!-- and the site's close: the landing's own section, worded by the footer ad (SiteClose.vue) -->
    <SiteClose :topics="a.data.tags || []" compact />
  </template>

  <div v-else class="wrap">
    <header>
      <h1>Not on this shelf.</h1>
      <p class="subtitle">
        That piece is not here &mdash; <a :href="ARTICLES_BASE">the index</a> has everything that
        is.
      </p>
    </header>
  </div>
</template>

<style scoped>
/* ===================== hero ===================== */
.art-hero {
  position: relative;
  overflow: hidden;
  border-bottom: 1px solid var(--hair);
  background: linear-gradient(160deg, var(--accentbg), transparent 70%);
  padding: 72px 0 72px;
}
/* immersive: the cover runs to the very top of the viewport, behind the floating
   header; the copy clears the header and the foot is roomy so the media below can
   lift away from the metadata without crowding it */
.art-hero.has-img {
  padding: 190px 0 160px;
  min-height: min(660px, 82vh);
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  border-bottom: 0;
}
.art-img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
/* the scrim over the cover, the same in both themes, and only where words or the player sit: the picture keeps its
   colour everywhere else. The cover ends on a clean edge rather than fading into the paper (a dark picture faded into
   a light page passes through a muddy grey), and the player lifts across that edge.
   - a soft shade under the floating header, so the nav reads on any picture
   - a deep, wide shade from the bottom left, where the crumb, title and meta sit, and a side shade across the words
     so a bright picture (a white halftone) never shows through the subtitle
   - a gentle deepening at the foot, under the lifted player */
.art-scrim {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(180deg, #06060a8c 0%, #06060a40 9%, #06060a00 22%),
    radial-gradient(150% 105% at 10% 100%, #06060aeb 0%, #06060ac2 32%, #06060a6b 60%, #06060a00 86%),
    linear-gradient(90deg, #06060a99 0%, #06060a66 38%, #06060a1f 66%, #06060a00 82%),
    linear-gradient(180deg, #06060a00 52%, #06060a26 76%, #06060a80 100%);
}
/* the hero's column is the media's: the same measure and inset as .art-media, so the
   title, subtitle and meta line up on the player's edges */
.art-hero-in {
  position: relative;
  z-index: 1;
  width: 100%;              /* a flex item in the hero: fill to the measure, do not shrink to the words */
  max-width: 912px;
  padding: 0 24px;
}
.has-img .art-hero-in {
  color: #eef2ec;
}

.art-crumb {
  display: inline-block;
  font-family: var(--m);
  font-size: 10.5px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--ink3);
  text-decoration: none;
  margin-bottom: 20px;
}
.art-crumb span {
  display: inline-block;
  transition: transform 0.16s;
}
.art-crumb:hover {
  color: inherit;
}
.art-crumb:hover span {
  transform: translateX(-3px);
}
.has-img .art-crumb {
  color: #c6cdc1;
}

.art-hero h1 {
  font-family: var(--fd);
  font-optical-sizing: auto;
  font-weight: 600;
  font-size: clamp(38px, 5.2vw, 62px);
  max-width: 18ch;
  letter-spacing: -0.016em;
  line-height: 1.03;
  color: var(--ink);
}
.art-hero.has-img h1 {
  color: #fff;
  text-shadow: 0 2px 34px #00000073;
}
.art-subtitle {
  font-size: clamp(17px, 2vw, 21px);
  color: var(--ink2);
  max-width: 56ch;
  line-height: 1.5;
  margin-top: 18px;
}
.has-img .art-subtitle {
  color: #dfe4dc;
}

.art-meta {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 11px;
  margin-top: 24px;
  font-size: 13.5px;
  color: var(--ink3);
  padding: 10px 16px 10px 10px;
  max-width: 100%;
  box-sizing: border-box;
  border-radius: 50px;
  background: linear-gradient(-90deg, #222 0%, #444 100%);
}
.art-meta-item {
  display: inline-flex;
  align-items: center;
  flex: 0 0 auto;
  white-space: nowrap;
}
.art-date-short { display: none }
/* the smoked-glass pill is for a meta line over a cover; with no cover the line is plain words on the page's ground */
.art-hero:not(.has-img) .art-meta {
  padding: 0;
  background: none;
  border-radius: 0;
}
.has-img .art-meta {
  color: #e6ebe4;
  font-size: 14px;
  text-shadow: 0 1px 12px #00000080;
}
.art-badge {
  flex: 0 0 auto;
  font-family: var(--m);
  font-size: 9.5px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  white-space: nowrap;
  color: var(--accent2);
  border: 1px solid var(--hair);
  border-radius: 999px;
  padding: 4px 10px;
}
.has-img .art-badge {
  color: #fff;
  border-color: #ffffff44;
  background: #ffffff1a;
}

/* ===================== body ===================== */
/* a gated body on its way from reader-content, or one that could not be fetched */
.art-wait-line { color: var(--ink3); margin: 0 }
.art-wait-retry { margin-top: 14px; font: inherit; font-size: 14px; font-weight: 600; color: var(--ink); background: none; border: 1.5px solid var(--ink); border-radius: 999px; padding: 8px 18px; cursor: pointer }
.art-wait-retry:hover { background: var(--ink); color: var(--paper) }
.art-body {
  position: relative;
  z-index: 2;
}
.art-col {
  max-width: var(--readw);
  margin: 0 auto;
  padding: 0 var(--readpad) 120px;
}
/* the conversation continues the reading column and draws the join (CommentThread's `rule`), so
   the column's own generous foot is taken back where one follows: 120px of nothing above a
   hairline reads as the page having ended twice */
.art-body:has(+ .art-comments) .art-col {
  padding-bottom: 64px;
}
/* With media, keep the close the same distance from the last body line as the body's first line is from the playlist. */
.art-body:has(.art-media) .art-col {
  padding-bottom: 16px;
}
/* the thread is placed at the page's root here, so this is where its gutter comes from — the same
   one the reading column has, so the two line up at every width */
.art-comments {
  padding: 0 var(--readpad);
}
/* with no media the reading column leads, so it earns its own gap off the hero */
.art-body > .art-col:first-child {
  padding-top: 58px;
}
/* the media breaks out wider than the reading measure and lifts over the foot of
   the hero, reading as a lit card floating off the dark cover */
.art-media {
  position: relative;
  z-index: 2;
  max-width: 912px;
  margin: -48px auto 36px;
  padding: 0 24px;
}
/* with no cover there is no dark foot to float over: the player sits under the meta line instead of lifting into it */
.art-hero:not(.has-img) + .art-body .art-media {
  margin-top: 24px;
}
/* one recording under a cover sits exactly on the cover's edge, half on the picture and half on the page
   (translated by half its own height, so it stays centred whatever its size) */
/* the cover keeps room under its words for the half of the player that rises into it */
@media (max-width: 700px) {
  .art-hero.has-img.art-hero-audio { padding-bottom: 120px }
}
.art-hero.has-img + .art-body .art-media-audio {
  margin-top: 0;
  margin-bottom: 8px;
  translate: 0 -50%;
}
.art-media :deep(.vp-skin) {
  box-shadow:
    0 0 0 1px #ffffff2b,
    0 34px 74px -26px #00000099,
    0 0 68px -10px #ffffff30,
    0 3px 10px -4px #0000005c;
}
.art-media :deep(.playlist) {
  box-shadow:
    0 0 0 1px #ffffff1f,
    0 20px 44px -24px #00000082;
}
.art-tts {
  position: relative;
  z-index: 2;
  max-width: 912px;
  margin: -48px auto 36px;
  padding: 0 24px;
}
.art-hero:not(.has-img) + .art-body .art-tts {
  margin-top: 24px;
}
.art-prose {
  margin-top: 0;
}
.art-prose :deep(.purpose > :first-child) {
  margin-top: 0;
}
/* an editorial lead on the opening paragraph, then a roomy serif body */
.art-prose :deep(.purpose > p:first-child) {
  font-size: clamp(19px, 2.2vw, 21px);
  line-height: 1.6;
  color: var(--ink);
}
.art-prose :deep(.purpose p) {
  font-size: 17.5px;
  line-height: 1.8;
  color: var(--ink2);
  margin: 0 0 20px;
}
.art-prose :deep(.purpose h2) {
  font-family: var(--fd);
  font-optical-sizing: auto;
  font-weight: 700;
  font-size: clamp(24px, 3vw, 30px);
  letter-spacing: -0.02em;
  color: var(--ink);
  margin: 46px 0 14px;
  border: 0;
  padding: 0;
}
.art-prose :deep(.purpose h3) {
  font-family: var(--fd);
  font-weight: 700;
  font-size: clamp(19px, 2.2vw, 22px);
  color: var(--ink);
  margin: 34px 0 8px;
}
.art-prose :deep(.purpose blockquote) {
  font-family: var(--fd);
  font-style: italic;
  font-size: 20px;
  color: var(--ink2);
  border-left: 3px solid var(--accent);
  margin: 26px 0;
  padding: 4px 0 4px 22px;
}

@media (max-width: 640px) {
  .art-body:has(.art-media) .art-col {
    padding-bottom: 0;
  }
  .art-hero.has-img {
    padding: 128px 0 84px;
    min-height: min(520px, 74vh);
  }
  .art-meta {
    display: flex;
    width: fit-content;
    justify-content: center;
    margin-left: auto;
    margin-right: auto;
  }
  .art-date-long { display: none }
  .art-date-short { display: inline }
  .art-media {
    margin-top: -44px;
    margin-bottom: 40px;
    padding: 0 20px;
  }
  .art-tts {
    margin-top: -44px;
    margin-bottom: 40px;
    padding: 0 20px;
  }
  .art-col {
    padding: 0 20px 96px;
  }
}
</style>
