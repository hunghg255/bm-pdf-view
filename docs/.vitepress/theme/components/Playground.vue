<script setup lang="ts">
/**
 * The playground: the framework-free viewer element (`@bm-pdf-view/viewer`, the same build the
 * `pdf-viewer` registry block wraps for React) mounted client-only. The engine's WebAssembly and
 * workers are files of this site's build, so they load from under the site's base path.
 */
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { useData, withBase } from 'vitepress';

type Theme = 'site' | 'light' | 'dark';
type Zoom = 'automatic' | 'fit-width' | 'fit-page' | '1';
type Scroll = 'vertical' | 'horizontal' | 'paged';

const FEATURES = [
  'search',
  'annotations',
  'thumbnails',
  'forms',
  'comments',
  'signatures',
  'outline',
  'text',
  'redaction',
  'measurement',
] as const;
type FeatureName = (typeof FEATURES)[number];
/** What the viewer turns on when `features` leaves a name out. */
const DEFAULT_ON: Record<FeatureName, boolean> = {
  search: true,
  annotations: true,
  thumbnails: true,
  forms: true,
  comments: true,
  signatures: true,
  outline: true,
  text: true,
  redaction: false,
  measurement: false,
};

const { isDark, lang } = useData();
const vi = computed(() => lang.value.startsWith('vi'));
const t = (en: string, viText: string) => (vi.value ? viText : en);

const host = ref<HTMLElement | null>(null);
const fileInput = ref<HTMLInputElement | null>(null);
const status = ref<'loading' | 'ready' | 'error'>('loading');
const errorText = ref('');
const dragging = ref(false);
const urlText = ref('');

const sampleUrl = withBase('/sample.pdf');
/** The document: the sample, a URL typed in, or a file picked or dropped. */
const src = shallowRef<string | File>(sampleUrl);
const srcLabel = computed(() =>
  typeof src.value === 'string' ? (src.value === sampleUrl ? 'sample.pdf' : src.value) : src.value.name,
);

const theme = ref<Theme>('site');
const zoom = ref<Zoom>('automatic');
const scroll = ref<Scroll>('vertical');
const features = ref<Record<FeatureName, boolean>>({ ...DEFAULT_ON });

const resolvedTheme = computed(() => (theme.value === 'site' ? (isDark.value ? 'dark' : 'light') : theme.value));
/** Only the features that differ from the viewer's defaults. */
const featureDiff = computed(() => {
  const diff: Partial<Record<FeatureName, boolean>> = {};
  for (const name of FEATURES) if (features.value[name] !== DEFAULT_ON[name]) diff[name] = features.value[name];
  return diff;
});
const stageSettings = computed(() => ({
  zoom: zoom.value === '1' ? { level: 1 } : { mode: zoom.value },
  ...(scroll.value === 'paged'
    ? { flow: 'paged' as const }
    : { layout: scroll.value, flow: 'continuous' as const }),
}));

/** The config the element gets; `src`, `theme` and `features` follow live, `plugins` remounts. */
const config = computed(() => ({
  src: src.value,
  theme: resolvedTheme.value,
  features: featureDiff.value,
  plugins: { stage: stageSettings.value },
  warnBeforeLeaving: false,
}));

/** The config as code, for the snippet. */
function show(value: unknown, indent = ''): string {
  if (typeof value === 'string') return `'${value}'`;
  if (typeof value !== 'object' || value === null) return String(value);
  const entries = Object.entries(value);
  if (!entries.length) return '{}';
  const inner = entries.map(([key, item]) => `${indent}  ${key}: ${show(item, `${indent}  `)}`);
  const flat = `{ ${entries.map(([key, item]) => `${key}: ${show(item, indent)}`).join(', ')} }`;
  return flat.length < 60 && !flat.includes('\n') ? flat : `{\n${inner.join(',\n')}\n${indent}}`;
}
const snippetSrc = computed(() => (typeof src.value === 'string' ? `'${src.value === sampleUrl ? '/sample.pdf' : src.value}'` : 'file /* a File from <input type="file"> */'));
const snippetBody = computed(() => {
  const lines = [`src: ${snippetSrc.value}`, `theme: '${resolvedTheme.value}'`];
  if (Object.keys(featureDiff.value).length) lines.push(`features: ${show(featureDiff.value, '  ')}`);
  lines.push(`plugins: ${show({ stage: stageSettings.value }, '  ')}`);
  return lines;
});
const tab = ref<'element' | 'react'>('react');
const snippet = computed(() =>
  tab.value === 'element'
    ? [
        `// The framework-free element of this repository (packages/viewer/main, not on npm)`,
        `import EmbedPDF from '@bm-pdf-view/viewer';`,
        ``,
        `EmbedPDF.init({`,
        `  target: '#viewer',`,
        ...snippetBody.value.map((line) => `  ${line},`),
        `});`,
      ].join('\n')
    : [
        `// npx shadcn@latest add https://hunghg255.github.io/bm-pdf-view/r/pdf-viewer.json`,
        `import { PDFViewer } from '@/components/bm-pdf-view/pdf-viewer';`,
        ``,
        `<PDFViewer`,
        ...snippetBody.value.map((line) => {
          const [key, ...rest] = line.split(': ');
          const value = rest.join(': ');
          return value.startsWith("'") ? `  ${key}=${value.replace(/^'|'$/g, '"')}` : `  ${key}={${value}}`;
        }),
        `  style={{ height: '100vh' }}`,
        `/>`,
      ].join('\n'),
);

interface ViewerElement extends HTMLElement {
  config: Record<string, unknown>;
}
const element = shallowRef<ViewerElement | null>(null);

onMounted(async () => {
  if (import.meta.env.SSR || !host.value) return;
  try {
    const { default: EmbedPDF } = await import('@bm-pdf-view/viewer');
    const viewer = EmbedPDF.init({ target: host.value, ...config.value }) as unknown as ViewerElement;
    viewer.style.height = '100%';
    viewer.style.display = 'block';
    viewer.addEventListener('epdf:ready', () => (status.value = 'ready'));
    element.value = viewer;
  } catch (error) {
    status.value = 'error';
    errorText.value = error instanceof Error ? error.message : String(error);
  }
});
onBeforeUnmount(() => {
  element.value?.remove();
  element.value = null;
});
watch(config, (next) => {
  if (element.value) element.value.config = next;
});

function openFile(file: File | undefined | null) {
  if (file) src.value = file;
}
function onPick(event: Event) {
  openFile((event.target as HTMLInputElement).files?.[0]);
}
function onDrop(event: DragEvent) {
  dragging.value = false;
  openFile(event.dataTransfer?.files?.[0]);
}
function openUrl() {
  const url = urlText.value.trim();
  if (url) src.value = url;
}
const copied = ref(false);
async function copy() {
  await navigator.clipboard?.writeText(snippet.value);
  copied.value = true;
  setTimeout(() => (copied.value = false), 1200);
}
</script>

<template>
  <div class="pg">
    <div class="pg-controls">
      <section>
        <h4>{{ t('Document', 'Tài liệu') }}</h4>
        <div class="pg-row">
          <button type="button" class="pg-btn" @click="src = sampleUrl">{{ t('Sample PDF', 'PDF mẫu') }}</button>
          <button type="button" class="pg-btn" @click="fileInput?.click()">{{ t('Open file…', 'Mở tệp…') }}</button>
          <input ref="fileInput" class="pg-file" type="file" accept="application/pdf,.pdf" data-testid="pg-file" @change="onPick" />
        </div>
        <form class="pg-row" @submit.prevent="openUrl">
          <input v-model="urlText" class="pg-input" type="url" :placeholder="t('https://… (CORS must allow this site)', 'https://… (máy chủ phải cho phép CORS)')" />
          <button type="submit" class="pg-btn">{{ t('Open URL', 'Mở URL') }}</button>
        </form>
        <p class="pg-hint">{{ t('Showing', 'Đang xem') }}: <code>{{ srcLabel }}</code> · {{ t('or drop a PDF on the viewer', 'hoặc kéo thả PDF vào trình xem') }}</p>
      </section>
      <section>
        <h4>{{ t('View', 'Hiển thị') }}</h4>
        <label class="pg-field">
          <span>{{ t('Theme', 'Giao diện') }}</span>
          <select v-model="theme" data-testid="pg-theme">
            <option value="site">{{ t('Follow the site', 'Theo trang') }}</option>
            <option value="light">{{ t('Light', 'Sáng') }}</option>
            <option value="dark">{{ t('Dark', 'Tối') }}</option>
          </select>
        </label>
        <label class="pg-field">
          <span>{{ t('Zoom', 'Thu phóng') }}</span>
          <select v-model="zoom">
            <option value="automatic">{{ t('Automatic', 'Tự động') }}</option>
            <option value="fit-width">{{ t('Fit width', 'Vừa chiều rộng') }}</option>
            <option value="fit-page">{{ t('Fit page', 'Vừa trang') }}</option>
            <option value="1">100%</option>
          </select>
        </label>
        <label class="pg-field">
          <span>{{ t('Scroll', 'Cuộn') }}</span>
          <select v-model="scroll">
            <option value="vertical">{{ t('Vertical', 'Dọc') }}</option>
            <option value="horizontal">{{ t('Horizontal', 'Ngang') }}</option>
            <option value="paged">{{ t('One page at a time', 'Từng trang') }}</option>
          </select>
        </label>
      </section>
      <section>
        <h4>{{ t('Features', 'Tính năng') }}</h4>
        <div class="pg-features">
          <label v-for="name in FEATURES" :key="name" class="pg-check">
            <input v-model="features[name]" type="checkbox" />
            <code>{{ name }}</code>
          </label>
        </div>
      </section>
    </div>

    <div
      class="pg-stage"
      :class="{ 'pg-dragging': dragging }"
      @dragover.prevent="dragging = true"
      @dragleave="dragging = false"
      @drop.prevent="onDrop"
    >
      <div ref="host" class="pg-host" data-testid="pg-host" />
      <div v-if="status === 'error'" class="pg-overlay" role="alert">{{ errorText }}</div>
      <div v-if="dragging" class="pg-overlay">{{ t('Drop the PDF to open it', 'Thả PDF để mở') }}</div>
    </div>

    <div class="pg-code">
      <div class="pg-tabs">
        <button type="button" :class="{ active: tab === 'react' }" @click="tab = 'react'">React (shadcn)</button>
        <button type="button" :class="{ active: tab === 'element' }" @click="tab = 'element'">{{ t('Web component', 'Web component') }}</button>
        <button type="button" class="pg-copy" @click="copy">{{ copied ? t('Copied', 'Đã chép') : t('Copy', 'Chép') }}</button>
      </div>
      <pre><code>{{ snippet }}</code></pre>
    </div>
  </div>
</template>

<style scoped>
.pg {
  display: grid;
  gap: 16px;
}
.pg-controls {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 16px;
  padding: 16px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  background: var(--vp-c-bg-soft);
}
.pg-controls h4 {
  margin: 0 0 8px;
  font-size: 13px;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--vp-c-text-2);
}
.pg-row {
  display: flex;
  gap: 8px;
  margin-bottom: 8px;
}
.pg-btn,
.pg-tabs button {
  padding: 4px 10px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 6px;
  background: var(--vp-c-bg);
  font-size: 13px;
  white-space: nowrap;
}
.pg-btn:hover,
.pg-tabs button:hover {
  border-color: var(--vp-c-brand-1);
}
.pg-file {
  display: none;
}
.pg-input,
.pg-field select {
  flex: 1;
  min-width: 0;
  padding: 4px 8px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 6px;
  background: var(--vp-c-bg);
  font-size: 13px;
}
.pg-hint {
  margin: 0;
  font-size: 12px;
  color: var(--vp-c-text-2);
}
.pg-field {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  font-size: 13px;
}
.pg-field span {
  width: 72px;
}
.pg-features {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px 12px;
}
.pg-check {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
}
.pg-stage {
  position: relative;
  height: 72vh;
  min-height: 480px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  overflow: hidden;
}
.pg-host {
  height: 100%;
}
.pg-dragging {
  outline: 2px dashed var(--vp-c-brand-1);
  outline-offset: 2px;
}
.pg-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: color-mix(in srgb, var(--vp-c-bg) 85%, transparent);
  font-weight: 500;
}
.pg-code {
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  overflow: hidden;
}
.pg-tabs {
  display: flex;
  gap: 6px;
  padding: 8px;
  background: var(--vp-c-bg-soft);
  border-bottom: 1px solid var(--vp-c-divider);
}
.pg-tabs button.active {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}
.pg-copy {
  margin-left: auto;
}
.pg-code pre {
  margin: 0;
  padding: 16px;
  overflow-x: auto;
  font-size: 13px;
  line-height: 1.6;
  background: var(--vp-code-block-bg);
}
</style>
