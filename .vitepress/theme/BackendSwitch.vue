<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, withBase } from 'vitepress'
import { backends, hasPage } from '../backends'

const route = useRoute()
/** `/backends/laravel-php/pages` → `laravel-php` and `pages`. */
const current = computed(() => route.path.match(/^\/backends\/([^/]+)\/?(.*)$/))
</script>

<template>
  <nav v-if="current" class="backend-switch" aria-label="Backend">
    <a v-for="backend in backends" :key="backend.id" :href="withBase(`/backends/${backend.id}/${hasPage(backend.id, current[2].replace(/\.html$/, '')) ? current[2] : ''}`)"
      :aria-current="backend.id === current[1] ? 'page' : undefined">{{ backend.name }}</a>
  </nav>
</template>

<style scoped>
.backend-switch { display: flex; flex-wrap: wrap; gap: 4px 20px; margin-bottom: 24px; padding-bottom: 12px; border-bottom: 1px solid var(--vp-c-divider); }
.backend-switch a { font-size: 14px; font-weight: 500; color: var(--vp-c-text-2); text-decoration: none; padding-bottom: 12px; margin-bottom: -13px; border-bottom: 2px solid transparent; }
.backend-switch a:hover { color: var(--vp-c-text-1); }
.backend-switch a[aria-current] { color: var(--vp-c-brand-1); border-bottom-color: var(--vp-c-brand-1); }
</style>
