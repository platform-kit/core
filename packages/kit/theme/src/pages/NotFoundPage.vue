<script setup lang="ts">
/*
 * THE PAGE FOR AN ADDRESS THAT IS NO PAGE (openspec: serve-with-nginx). The page table's last entry: whatever address no
 * other page claims is drawn here, at that address — never redrawn as the home page under a different one. It tells
 * search engines not to index it, so a wrong address never stands in the index as a copy of another page. Words from
 * the `pages` scope (`not-found`); a site replaces the whole page by name (`overrides: { NotFoundPage: … }`).
 */
import { computed, onMounted } from 'vue'
import { showMissing } from 'platformkit/lib/content-live.js'
import { us } from 'platformkit/lib/content.js'
import { setHead } from 'platformkit/lib/seo.js'
import { ROUTES } from 'platformkit/lib/router.js'
import SiteLayout from '../layouts/SiteLayout.vue'

const W = computed(() => ((us('pages')['not-found'] || {}).main || {}))
/* an address published since the build is drawn in this page's place on the first visit (lib/content-live.ts) */
const here = () => location.pathname.replace(/\/+$/, '') || '/'
onMounted(() => { showMissing((r) => /^content\/pages\//.test(r.path || '') && ((r.data && r.data.route) || '/' + r.slug) === here()) })
setHead({ title: W.value.title || 'This is not the page you’re looking for.', description: '', noindex: true })
</script>

<template>
  <SiteLayout>
    <!-- the site's one content width (.wrap): the text starts at the header's left edge, as every page's does -->
    <section class="wrap nf" aria-labelledby="nf-title">
      <p class="nf-code" aria-hidden="true">404</p>
      <h1 id="nf-title" class="nf-title">{{ W.title }}</h1>
      <p class="nf-lead">{{ W.lead }}</p>
      <p class="btnrow nf-actions"><a class="btn solid" :href="ROUTES.home">{{ W.home }}</a></p>
    </section>
  </SiteLayout>
</template>

<style>
/* centred in the window under the header, with or without a footer below: the page reads the same on every site */
.nf { box-sizing: border-box; min-height: calc(100svh - 140px); display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding-top: 64px; padding-bottom: 80px; font-family: var(--f); color: var(--ink); }
.nf-code { margin: 0 0 18px; font-family: var(--m); font-size: 12px; letter-spacing: .18em; text-transform: uppercase; color: var(--ink3, var(--ink)); }
.nf-title { margin: 0 0 16px; max-width: 16ch; font-family: var(--fd, var(--f)); font-size: clamp(32px, 4.6vw, 54px); line-height: 1.06; letter-spacing: -0.01em; text-wrap: balance; }
.nf-lead { margin: 0 0 32px; max-width: 44ch; font-size: 18px; line-height: 1.6; color: var(--ink2, var(--ink)); text-wrap: balance; }
.nf-actions { margin: 0; justify-content: center; }
.nf-actions .btn { text-decoration: none; }
@media (max-width: 640px) { .nf { min-height: calc(100svh - 200px); padding-top: 40px; padding-bottom: 56px; } .nf-lead { font-size: 17px; } }
</style>
