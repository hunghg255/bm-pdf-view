<script setup lang="ts">
import { computed, ref } from 'vue';
import { useData } from 'vitepress';
import { data } from '../../meta.data';

const REGISTRY = 'https://hunghg255.github.io/bm-pdf-view/r';
const { lang } = useData();
const vi = computed(() => lang.value.startsWith('vi'));
const query = ref('');
const type = ref('');
const types = computed(() => [...new Set(data.registry.map((item) => item.type))].sort());
const rows = computed(() => {
  const q = query.value.trim().toLowerCase();
  return data.registry.filter(
    (item) =>
      (!type.value || item.type === type.value) &&
      (!q || item.name.includes(q) || item.description.toLowerCase().includes(q)),
  );
});
</script>

<template>
  <div class="rt">
    <div class="rt-filters">
      <input v-model="query" type="search" :placeholder="vi ? 'Lọc theo tên hoặc mô tả…' : 'Filter by name or description…'" />
      <select v-model="type">
        <option value="">{{ vi ? 'Mọi loại' : 'All types' }}</option>
        <option v-for="t in types" :key="t" :value="t">{{ t }}</option>
      </select>
      <span class="rt-count">{{ rows.length }} / {{ data.registry.length }}</span>
    </div>
    <p v-if="!data.registry.length">{{ vi ? 'Chưa có registry.json: chạy pnpm registry:build.' : 'No registry.json yet: run pnpm registry:build.' }}</p>
    <div v-for="item in rows" :id="item.name" :key="item.name" class="rt-item">
      <div class="rt-head">
        <code class="rt-name">{{ item.name }}</code>
        <span class="rt-type">{{ item.type }}</span>
      </div>
      <p class="rt-desc">{{ item.description }}</p>
      <div class="rt-cmd"><code>npx shadcn@latest add {{ REGISTRY }}/{{ item.name }}.json</code></div>
      <p v-if="item.dependencies.length" class="rt-deps">
        <strong>npm:</strong> <code v-for="d in item.dependencies" :key="d">{{ d }}</code>
      </p>
      <p v-if="item.registryDependencies.length" class="rt-deps">
        <strong>{{ vi ? 'Kèm theo' : 'Adds' }}:</strong>
        <a v-for="d in item.registryDependencies" :key="d" :href="`#${d}`"><code>{{ d }}</code></a>
      </p>
    </div>
  </div>
</template>

<style scoped>
.rt-filters { display: flex; gap: 8px; align-items: center; margin: 16px 0; }
.rt-filters input, .rt-filters select { padding: 6px 10px; border: 1px solid var(--vp-c-divider); border-radius: 6px; background: var(--vp-c-bg); }
.rt-filters input { flex: 1; }
.rt-count { color: var(--vp-c-text-2); font-size: 13px; }
.rt-item { padding: 12px 0; border-top: 1px solid var(--vp-c-divider); }
.rt-head { display: flex; align-items: center; gap: 8px; }
.rt-name { font-size: 15px; font-weight: 600; }
.rt-type { font-size: 12px; padding: 1px 8px; border-radius: 999px; background: var(--vp-c-default-soft); color: var(--vp-c-text-2); }
.rt-desc { margin: 6px 0; }
.rt-cmd code { font-size: 12px; }
.rt-deps { margin: 4px 0; font-size: 13px; }
.rt-deps code { margin-right: 4px; }
</style>
