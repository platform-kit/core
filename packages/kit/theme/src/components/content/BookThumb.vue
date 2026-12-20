<script setup lang="ts">
import Book3D from '../Book3D.vue'
import { coverTint } from 'platformkit/lib/content.js'

const props = defineProps<{
  book: {
    slug: string
    title: string
    author?: string
    cover?: { src: string } | null
    prog?: { opened?: boolean; pct: number } | null
  }
  progressAriaRead: string
  href?: string
}>()
</script>

<template>
  <a class="thumb" :class="{ 'thumb-flat': !book.cover }" :href="href || '/content/books/' + book.slug">
    <span class="thumb-img" :style="book.cover ? null : { backgroundImage: coverTint(book.slug) }">
      <Book3D
        v-if="book.cover"
        :slug="book.slug"
        :art="book.cover.src"
        :alt="book.title + ' cover'"
        :title="book.title"
        :author="book.author"
        mode="still"
      />
      <span v-else class="thumb-ph">{{ book.title }}</span>
    </span>
    <span class="thumb-meta">
      <span
        class="thumb-prog"
        :class="{ 'is-idle': !(book.prog && book.prog.opened) }"
        :aria-hidden="!(book.prog && book.prog.opened)"
        :aria-label="book.prog && book.prog.opened ? book.prog.pct + '% ' + progressAriaRead : undefined"
      >
        <span class="thumb-prog-fill" :style="{ width: (book.prog && book.prog.opened ? book.prog.pct : 0) + '%' }" />
      </span>
      <b>{{ book.title }}</b>
      <span v-if="book.author" class="thumb-author">{{ book.author }}</span>
      <slot name="after-meta" :book="book"></slot>
    </span>
  </a>
</template>

<style scoped>
.thumb { display: block; text-decoration: none; color: var(--ink) }
.thumb-img { position: relative; display: block; padding: 3% 9% 7% 1%; border-radius: 8px 12px 12px 8px; transition: transform .18s ease }
.thumb-img[style] { padding: 0; aspect-ratio: 2 / 3; overflow: hidden; box-shadow: inset 5px 0 0 #00000022, var(--sh) }
.thumb:hover .thumb-img { transform: translateY(-4px) }
.thumb-ph { display: flex; align-items: flex-end; height: 100%; padding: 18px 16px; color: #F6FBF6; font-weight: 700; font-size: 16px; line-height: 1.3; letter-spacing: -.01em }
.thumb-meta { display: block; padding: 0 9% 0 1% }
.thumb-flat .thumb-meta { padding: 0 }
.thumb b { display: block; font-size: 15.5px; letter-spacing: -.01em; margin-top: 10px }
.thumb-author { display: block; font-family: var(--m); font-size: 9.5px; letter-spacing: .1em; text-transform: uppercase; color: var(--ink3); margin-top: 3px }
.thumb-prog { display: block; margin-top: 10px; height: 4px; border-radius: 2px; background: color-mix(in srgb, var(--ink) 14%, transparent); overflow: hidden }
.thumb-prog-fill { display: block; height: 100%; background: var(--accent); transition: width .3s ease }
.thumb-prog.is-idle .thumb-prog-fill { background: transparent }
</style>
