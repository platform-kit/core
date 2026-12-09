<script setup lang="ts">
import type { PropType } from 'vue'
/* a block of a form's free copy: markdown with its bindings, rendered over the answers so far and
   sanitised before it lands (a document is content, but a binding carries what a reader typed). DOMPurify needs a
   document, which a server render has not got: the copy is drawn once the page is in the browser, and the server's
   render and the browser's first one agree on an empty block */
import { computed, ref, onMounted } from 'vue'
import DOMPurify from 'dompurify'
import { renderMarkdown } from 'platformkit/lib/forms/markdown.js'
const props = defineProps({ md: { type: String, default: '' }, ctx: { type: Object as PropType<any>, default: () => ({}) } })
const inBrowser = ref(false)
onMounted(() => { inBrowser.value = true })
const html = computed(() => (inBrowser.value ? DOMPurify.sanitize(renderMarkdown(props.md, props.ctx), { ADD_ATTR: ['target'] }) : ''))
</script>

<template>
  <div class="fcopy" v-html="html" />
</template>
