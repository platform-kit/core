<script setup lang="ts">
/* The /app page when the site registers no shell of its own (the `shell` its app.tabs module
   exports): the tabs alone — the kit's tabs (accomplishments, coaching, chat)
   and any the site adds — with nothing to start. A site with more to run wraps the tabs in its
   own component. */
import AppTabs from './AppTabs.vue'
import '../forms/runner/runner.css'
</script>

<template>
  <!-- the runner's read mode, as a site's own shell renders the tabs (runner.css: .qz.qzread) -->
  <div class="qz qzread">
    <div class="qzstage"><div><AppTabs /></div></div>
  </div>
</template>
