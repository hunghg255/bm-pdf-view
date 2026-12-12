<script setup lang="ts">
/**
 * The device benchmark: one button that writes large test PDFs in the browser, runs the viewer
 * through the headless harness's scenario on this machine, and gives back numbers to paste.
 * See docs/guide/device-benchmark.md; the run itself is ../device-bench/runner.ts.
 */
import { computed, onMounted, ref, shallowRef } from 'vue';
import { useData } from 'vitepress';
import viewerPackage from '@bm-pdf-view/viewer/package.json';
import { collectDevice, measureRefresh, type DeviceInfo } from '../device-bench/device';
import { generateReport, generateScans } from '../device-bench/pdfgen';
import { Cancelled, LIMITS, PHASES, overallGrade, runDoc, type DocResult, type DocSpec, type Grade, type PhaseName } from '../device-bench/runner';

const { lang } = useData();
const vi = computed(() => lang.value.startsWith('vi'));
const t = (en: string, viText: string) => (vi.value ? viText : en);
const num = (x: number | null | undefined, d = 1) =>
  x === null || x === undefined || !Number.isFinite(x) ? '–' : x.toLocaleString(vi.value ? 'vi-VN' : 'en-US', { maximumFractionDigits: d, minimumFractionDigits: 0 });

type Size = 'standard' | 'light' | 'quick';
const SIZES: Record<Size, { report: number; scans: number; timeScale: number }> = {
  standard: { report: 500, scans: 1000, timeScale: 1 },
  light: { report: 200, scans: 300, timeScale: 1 },
  // For checking the page itself (?quick in the URL): small documents, a quarter of the time.
  quick: { report: 40, scans: 40, timeScale: 0.25 },
};

const device = shallowRef<DeviceInfo | null>(null);
const size = ref<Size>('standard');
const quickAllowed = ref(false);
const useGenerated = ref(true);
const ownFile = shallowRef<File | null>(null);
const fileInput = ref<HTMLInputElement | null>(null);
const host = ref<HTMLElement | null>(null);

const state = ref<'idle' | 'running' | 'done'>('idle');
const status = ref('');
const step = ref('');
const progress = ref('');
const results = ref<DocResult[]>([]);
const errorText = ref('');
const startedAt = ref('');
const control = { timeScale: 1, cancelled: false, onPhase: (name: string) => (step.value = name) };

onMounted(async () => {
  const query = new URLSearchParams(location.search);
  quickAllowed.value = query.has('quick');
  if (quickAllowed.value) size.value = 'quick';
  else if ((navigator as Navigator & { deviceMemory?: number }).deviceMemory! <= 4) size.value = 'light';
  device.value = await collectDevice();
});

const STEP_LABELS: Record<string, [string, string]> = {
  generate: ['Writing the test document', 'Đang tạo tài liệu thử'],
  open: ['Opening the document', 'Đang mở tài liệu'],
  scrollMedium: ['Scroll (3,000 px/s)', 'Cuộn (3.000 px/s)'],
  settle: ['Pause', 'Tạm dừng'],
  scrollFast: ['Fast scroll (15,000 px/s)', 'Cuộn nhanh (15.000 px/s)'],
  zoomIn: ['Zoom in', 'Phóng to'],
  scrollZoomed: ['Scroll, zoomed in', 'Cuộn khi đang phóng to'],
  zoomOut: ['Zoom out', 'Thu nhỏ'],
  scrollBack: ['Fast scroll back up', 'Cuộn nhanh ngược lên'],
  render: ['Timing page renders', 'Đo thời gian vẽ trang'],
};
const stepLabel = (name: string) => {
  const label = STEP_LABELS[name];
  return label ? t(label[0], label[1]) : name;
};
const DOC_LABELS: Record<string, [string, string]> = {
  report: ['Text report', 'Báo cáo văn bản'],
  scans: ['Scanned record', 'Hồ sơ scan'],
  own: ['Your PDF', 'PDF của bạn'],
};
const docLabel = (r: { id: string; pages: number | null }) => {
  const label = DOC_LABELS[r.id] ?? [r.id, r.id];
  return `${t(label[0], label[1])}${r.pages ? ` (${num(r.pages, 0)} ${t('pages', 'trang')})` : ''}`;
};

function onPick(event: Event) {
  ownFile.value = (event.target as HTMLInputElement).files?.[0] ?? null;
}

const canStart = computed(() => useGenerated.value || ownFile.value !== null);

async function start() {
  if (!host.value || !canStart.value) return;
  state.value = 'running';
  results.value = [];
  errorText.value = '';
  copied.value = false;
  startedAt.value = new Date().toISOString();
  control.cancelled = false;
  control.timeScale = SIZES[size.value].timeScale;
  document.documentElement.classList.add('db-running');
  status.value = t('Preparing', 'Đang chuẩn bị');
  step.value = '';
  try {
    const { default: EmbedPDF } = await import('@bm-pdf-view/viewer');
    // The refresh rate again, now that the page is quiet.
    const hz = await measureRefresh();
    if (device.value) device.value = { ...device.value, refreshHz: hz, viewport: `${innerWidth}x${innerHeight}` };
    const plan: (() => Promise<DocSpec>)[] = [];
    const { report, scans } = SIZES[size.value];
    const gen = async (id: string, make: typeof generateReport) => {
      step.value = 'generate';
      const doc = await make(id === 'report' ? report : scans, (done, total) => (progress.value = `${Math.round((100 * done) / total)}%`));
      progress.value = '';
      return { id, file: doc.file, pages: doc.pages, genMs: doc.ms };
    };
    if (useGenerated.value) {
      plan.push(() => gen('report', generateReport));
      plan.push(() => gen('scans', generateScans));
    }
    if (ownFile.value) {
      const file = ownFile.value;
      plan.push(async () => ({ id: 'own', file }));
    }
    for (let i = 0; i < plan.length; i++) {
      status.value = `${t('Document', 'Tài liệu')} ${i + 1}/${plan.length}`;
      step.value = 'generate';
      let spec: DocSpec | null = await plan[i]();
      const result = await runDoc(EmbedPDF, host.value, spec, control);
      spec = null; // let the generated document go before the next one
      results.value = [...results.value, result];
    }
    state.value = 'done';
  } catch (error) {
    if (error instanceof Cancelled) {
      state.value = results.value.length ? 'done' : 'idle';
    } else {
      errorText.value = error instanceof Error ? error.message : String(error);
      state.value = 'done';
    }
  } finally {
    document.documentElement.classList.remove('db-running');
    host.value.replaceChildren();
    step.value = '';
  }
}
function stop() {
  control.cancelled = true;
}

const grade = computed<Grade>(() => overallGrade(results.value));
const interrupted = computed(() => results.value.some((r) => r.interrupted));
const lowRefresh = computed(() => (device.value?.refreshHz ?? 60) < 55);

const VERDICT: Record<Grade, [string, string]> = {
  pass: ['Smooth: this computer shows these documents at 60 frames per second.', 'Mượt: máy này hiển thị các tài liệu ở 60 khung hình/giây.'],
  warn: ['Mostly smooth: some stutter while scrolling or zooming.', 'Khá mượt: đôi lúc bị giật khi cuộn hoặc thu phóng.'],
  fail: ['Not smooth: scrolling or zooming stutters, or pages stay blank.', 'Không mượt: cuộn hoặc thu phóng bị giật, hoặc trang hiện trắng lâu.'],
};
const GRADE_WORD: Record<Grade, [string, string]> = { pass: ['PASS', 'ĐẠT'], warn: ['BORDERLINE', 'TẠM ĐƯỢC'], fail: ['FAIL', 'KHÔNG ĐẠT'] };

/** The report to paste back: compact JSON with a one-line summary above it. */
const report = computed(() => {
  const d = device.value;
  const data = {
    bench: 'bm-pdf-view device-bench',
    v: 1,
    viewer: viewerPackage.version,
    date: startedAt.value,
    size: size.value,
    grade: grade.value,
    interrupted: interrupted.value || undefined,
    error: errorText.value || undefined,
    device: d && {
      ua: d.userAgent,
      hints: d.hints,
      cores: d.cores,
      memGB: d.memoryGB,
      gpu: d.gpu,
      softGpu: d.softwareGpu || undefined,
      screen: d.screen,
      dpr: d.dpr,
      viewport: d.viewport,
      hz: d.refreshHz,
      simd: d.wasmSimd,
      threads: d.threads,
    },
    docs: results.value.map((r) => ({
      id: r.id,
      pages: r.pages,
      MB: r.sizeMB,
      genMs: r.genMs,
      bootMs: r.bootMs,
      ttfpMs: r.ttfpMs,
      grade: r.grade,
      issues: r.issues.length ? Object.fromEntries(r.issues) : undefined,
      error: r.error,
      interrupted: r.interrupted || undefined,
      renderMs: r.renderMs,
      heapPeakMB: r.heapPeakMB,
      uaMemMB: r.uaMemoryMB ?? undefined,
      phases: Object.fromEntries(
        Object.entries(r.phases).map(([name, p]) => [
          name,
          {
            fps: p.fps,
            over16: p.over16,
            p50: p.p50,
            p95: p.p95,
            p99: p.p99,
            max: p.maxFrame,
            blank: p.blankPct,
            blankMaxMs: p.longestBlankMs,
            paintP50: p.paintP50,
            paintP95: p.paintP95,
            work: p.longestFrameWork,
          },
        ]),
      ),
    })),
  };
  const line =
    `bm-pdf-view device benchmark: ${GRADE_WORD[grade.value][0]} | ` +
    results.value
      .map((r) => {
        const fast = r.phases.scrollFast;
        return `${r.id}: ${fast ? `fast scroll ${fast.over16}% slow frames, p99 ${fast.p99} ms, ${fast.blankPct}% blank` : r.error ?? '-'}`;
      })
      .join(' | ');
  return `${line}\n${JSON.stringify(data)}`;
});

const copied = ref(false);
const reportBox = ref<HTMLTextAreaElement | null>(null);
async function copy() {
  try {
    await navigator.clipboard.writeText(report.value);
  } catch {
    // No clipboard API (or refused): copy from the selected text box.
    reportBox.value?.select();
    document.execCommand('copy');
  }
  copied.value = true;
  setTimeout(() => (copied.value = false), 2000);
}
function download() {
  const url = URL.createObjectURL(new Blob([report.value], { type: 'text/plain' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `bm-pdf-view-device-bench-${startedAt.value.slice(0, 10)}.txt`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const phaseLabel = (name: PhaseName) => stepLabel(name);
const cell = (r: DocResult, name: PhaseName, key: 'over16' | 'blankPct') => {
  const v = r.phases[name]?.[key];
  if (v === undefined) return '';
  const limit = key === 'over16' ? LIMITS.frames : LIMITS.blank;
  return v <= limit.pass ? 'db-pass' : v <= limit.warn ? 'db-warn' : 'db-fail';
};
const blankApplies = (name: PhaseName) => name === 'scrollMedium' || name === 'scrollFast' || name === 'scrollBack';
</script>

<template>
  <div class="db">
    <section class="db-card">
      <h3>{{ t('1. This computer', '1. Máy tính này') }}</h3>
      <p v-if="!device" class="db-muted">{{ t('Reading…', 'Đang đọc…') }}</p>
      <table v-else class="db-device" data-testid="db-device">
        <tbody>
          <tr><th>{{ t('Browser', 'Trình duyệt') }}</th><td>{{ device.hints || device.userAgent }}</td></tr>
          <tr><th>{{ t('CPU threads', 'Luồng CPU') }}</th><td>{{ device.cores ?? '–' }}</td></tr>
          <tr><th>{{ t('Memory', 'Bộ nhớ') }}</th><td>{{ device.memoryGB ? `${device.memoryGB} GB${device.memoryGB >= 8 ? ' ' + t('or more', 'trở lên') : ''}` : t('not reported by this browser', 'trình duyệt không cho biết') }}</td></tr>
          <tr>
            <th>{{ t('Graphics', 'Đồ hoạ') }}</th>
            <td>{{ device.gpu }}<span v-if="device.softwareGpu" class="db-warn-text"> · {{ t('no graphics acceleration', 'không có tăng tốc đồ hoạ') }}</span></td>
          </tr>
          <tr><th>{{ t('Screen', 'Màn hình') }}</th><td>{{ device.screen }} · {{ t('pixel ratio', 'tỉ lệ điểm ảnh') }} {{ device.dpr }} · {{ device.refreshHz ?? '?' }} Hz</td></tr>
          <tr><th>{{ t('Window', 'Cửa sổ') }}</th><td>{{ device.viewport }}</td></tr>
          <tr>
            <th>WebAssembly</th>
            <td>SIMD {{ device.wasmSimd ? t('yes', 'có') : t('no', 'không') }} · threads {{ device.threads ? t('yes', 'có') : t('no', 'không') }}</td>
          </tr>
        </tbody>
      </table>
    </section>

    <section class="db-card">
      <h3>{{ t('2. Test documents', '2. Tài liệu thử') }}</h3>
      <label class="db-check">
        <input v-model="useGenerated" type="checkbox" data-testid="db-generated" />
        <span>{{ t('Generated in this browser: a text report and a scanned record', 'Tạo ngay trong trình duyệt: một báo cáo văn bản và một hồ sơ scan') }}</span>
      </label>
      <div class="db-sizes" :class="{ 'db-disabled': !useGenerated }">
        <label class="db-check">
          <input v-model="size" type="radio" value="standard" :disabled="!useGenerated" />
          <span>{{ t('Standard: 500-page report + 1,000-page scan (about 9 MB + 280 MB in memory; as in our lab tests)', 'Chuẩn: báo cáo 500 trang + hồ sơ scan 1.000 trang (khoảng 9 MB + 280 MB trong bộ nhớ; như bài đo của chúng tôi)') }}</span>
        </label>
        <label class="db-check">
          <input v-model="size" type="radio" value="light" :disabled="!useGenerated" />
          <span>{{ t('Light: 200-page report + 300-page scan (for computers with 4 GB of memory or less)', 'Nhẹ: báo cáo 200 trang + hồ sơ scan 300 trang (cho máy có 4 GB bộ nhớ trở xuống)') }}</span>
        </label>
        <label v-if="quickAllowed" class="db-check">
          <input v-model="size" type="radio" value="quick" :disabled="!useGenerated" />
          <span>{{ t('Quick check of this page (40 + 40 pages, short scenario; numbers not comparable)', 'Kiểm tra nhanh trang này (40 + 40 trang, kịch bản ngắn; số liệu không so sánh được)') }}</span>
        </label>
      </div>
      <div class="db-own">
        <button type="button" class="db-btn" @click="fileInput?.click()">{{ t('Also test my own PDF…', 'Thử thêm PDF của tôi…') }}</button>
        <input ref="fileInput" class="db-file" type="file" accept="application/pdf,.pdf" data-testid="db-file" @change="onPick" />
        <span v-if="ownFile" class="db-muted">
          {{ ownFile.name }} ({{ num(ownFile.size / 1e6) }} MB)
          <button type="button" class="db-link" @click="ownFile = null">{{ t('remove', 'bỏ') }}</button>
        </span>
      </div>
      <p class="db-muted db-small">
        {{
          t(
            'Your PDF is opened in this browser only. It is never uploaded, and its name is not part of the results.',
            'PDF của bạn chỉ được mở trong trình duyệt này. Tệp không bao giờ được tải lên, và tên tệp không có trong kết quả.',
          )
        }}
      </p>
    </section>

    <section class="db-card db-start">
      <button type="button" class="db-go" :disabled="!canStart || state === 'running' || !device" data-testid="db-start" @click="start">
        {{ state === 'done' ? t('Run the test again', 'Chạy lại bài thử') : t('Start the test', 'Bắt đầu thử') }}
      </button>
      <p class="db-muted">
        {{
          t(
            'Takes 1 to 3 minutes. The viewer fills the window and scrolls by itself: do not touch the mouse or keyboard, and do not switch to another window or tab until it finishes.',
            'Mất 1 đến 3 phút. Trình xem sẽ chiếm cả cửa sổ và tự cuộn: đừng chạm chuột hay bàn phím, và đừng chuyển sang cửa sổ hoặc tab khác cho đến khi xong.',
          )
        }}
      </p>
    </section>

    <!-- The viewer under test: the whole window while the test runs, as in the harness. -->
    <div class="db-overlay" :class="{ 'db-overlay-on': state === 'running' }" :aria-hidden="state !== 'running'">
      <div class="db-bar">
        <strong>{{ t('Testing', 'Đang thử') }}</strong>
        <span data-testid="db-status">{{ status }}<template v-if="step"> · {{ stepLabel(step) }} {{ progress }}</template></span>
        <button type="button" class="db-btn" @click="stop">{{ t('Stop', 'Dừng') }}</button>
      </div>
      <div ref="host" class="db-host" />
    </div>

    <section v-if="state === 'done'" class="db-card" data-testid="db-results">
      <h3>{{ t('3. Results', '3. Kết quả') }}</h3>
      <div class="db-verdict" :class="`db-verdict-${grade}`" data-testid="db-verdict">
        <strong>{{ t(GRADE_WORD[grade][0], GRADE_WORD[grade][1]) }}</strong>
        <span>{{ t(VERDICT[grade][0], VERDICT[grade][1]) }}</span>
      </div>
      <p v-if="errorText" class="db-fail-text" role="alert">{{ errorText }}</p>
      <p v-if="interrupted" class="db-warn-text">
        {{ t('The tab was hidden during the test, and browsers slow hidden tabs down: please run it again without switching away.', 'Tab đã bị ẩn trong lúc thử, và trình duyệt làm chậm các tab bị ẩn: vui lòng chạy lại và không chuyển đi nơi khác.') }}
      </p>
      <p v-if="lowRefresh" class="db-warn-text">
        {{ t(`This screen refreshes ${device?.refreshHz} times per second, so 60 frames per second can't show on it: the frame numbers are limited by the screen.`, `Màn hình này làm mới ${device?.refreshHz} lần mỗi giây nên không thể hiển thị 60 khung hình/giây: số liệu khung hình bị giới hạn bởi màn hình.`) }}
      </p>

      <div v-for="r in results" :key="r.id" class="db-doc">
        <h4>
          {{ docLabel(r) }} <span class="db-badge" :class="`db-${r.error ? 'fail' : r.grade}`">{{ t(GRADE_WORD[r.error ? 'fail' : r.grade][0], GRADE_WORD[r.error ? 'fail' : r.grade][1]) }}</span>
        </h4>
        <p v-if="r.error" class="db-fail-text">{{ r.error }}</p>
        <p class="db-facts">
          {{ num(r.sizeMB) }} MB<template v-if="r.genMs !== undefined"> · {{ t('written in', 'tạo trong') }} {{ num(r.genMs / 1000) }} s</template>
          · {{ t('viewer start', 'khởi động trình xem') }} {{ num(r.bootMs, 0) }} ms · {{ t('first page', 'trang đầu') }} {{ num(r.ttfpMs, 0) }} ms
          <template v-if="r.renderMs"> · {{ t('render', 'vẽ') }} {{ num(r.renderMs.p50, 0) }} ms/{{ t('page', 'trang') }} (p95 {{ num(r.renderMs.p95, 0) }})</template>
          <template v-if="r.heapPeakMB !== null"> · {{ t('JS heap peak', 'JS heap cao nhất') }} {{ num(r.heapPeakMB, 0) }} MB</template>
          <template v-if="r.uaMemoryMB !== null"> · {{ t('page memory', 'bộ nhớ trang') }} {{ num(r.uaMemoryMB, 0) }} MB</template>
        </p>
        <div class="db-table-wrap">
          <table class="db-table">
            <thead>
              <tr>
                <th>{{ t('Step', 'Bước') }}</th>
                <th>{{ t('Frames > 16.7 ms', 'Khung > 16,7 ms') }}</th>
                <th>p95 (ms)</th>
                <th>p99 (ms)</th>
                <th>{{ t('Blank visible pages', 'Trang trắng đang hiện') }}</th>
                <th>{{ t('Page paint p95 (ms)', 'Hiện trang p95 (ms)') }}</th>
                <th>{{ t('Longest frame work (ms)', 'Khung bận nhất (ms)') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="name in PHASES.filter((p) => r.phases[p])" :key="name">
                <td>{{ phaseLabel(name) }}</td>
                <td :class="cell(r, name, 'over16')">{{ num(r.phases[name]!.over16) }}%</td>
                <td>{{ num(r.phases[name]!.p95) }}</td>
                <td>{{ num(r.phases[name]!.p99) }}</td>
                <td :class="blankApplies(name) ? cell(r, name, 'blankPct') : ''">{{ num(r.phases[name]!.blankPct) }}%</td>
                <td>{{ num(r.phases[name]!.paintP95, 0) }}</td>
                <td>{{ num(r.phases[name]!.longestFrameWork, 0) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <h4>{{ t('Send us these results', 'Gửi cho chúng tôi kết quả này') }}</h4>
      <p class="db-muted">{{ t('Press “Copy results” and paste them into your message to us.', 'Bấm “Chép kết quả” rồi dán vào tin nhắn gửi chúng tôi.') }}</p>
      <div class="db-row">
        <button type="button" class="db-go db-go-small" data-testid="db-copy" @click="copy">{{ copied ? t('Copied', 'Đã chép') : t('Copy results', 'Chép kết quả') }}</button>
        <button type="button" class="db-btn" @click="download">{{ t('Save as a file', 'Lưu thành tệp') }}</button>
      </div>
      <textarea ref="reportBox" class="db-report" readonly :value="report" data-testid="db-report" @focus="($event.target as HTMLTextAreaElement).select()" />
    </section>
  </div>
</template>

<style scoped>
.db {
  display: grid;
  gap: 16px;
  margin-top: 16px;
}
.db-card {
  padding: 16px 20px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  background: var(--vp-c-bg-soft);
}
.db-card h3 {
  margin: 0 0 12px;
  padding: 0;
  border: 0;
  font-size: 17px;
}
.db-card h4 {
  margin: 20px 0 8px;
  font-size: 15px;
}
.db-muted {
  color: var(--vp-c-text-2);
}
.db-small {
  font-size: 13px;
  margin: 8px 0 0;
}
.db-device {
  display: table;
  width: 100%;
  margin: 0;
  font-size: 14px;
}
.db-device th {
  width: 140px;
  text-align: left;
  vertical-align: top;
}
.db-device th,
.db-device td {
  border: 0;
  padding: 4px 8px 4px 0;
  background: transparent;
}
.db-device tr {
  background: transparent !important;
  border: 0;
}
.db-check {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  margin: 6px 0;
  font-size: 14px;
}
.db-check input {
  margin-top: 4px;
}
.db-sizes {
  margin-left: 24px;
}
.db-disabled {
  opacity: 0.5;
}
.db-own {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
  font-size: 14px;
}
.db-file {
  display: none;
}
.db-btn {
  padding: 4px 12px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 6px;
  background: var(--vp-c-bg);
  font-size: 14px;
}
.db-btn:hover {
  border-color: var(--vp-c-brand-1);
}
.db-link {
  color: var(--vp-c-brand-1);
  text-decoration: underline;
}
.db-start {
  text-align: center;
}
.db-go {
  padding: 12px 36px;
  border-radius: 10px;
  background: var(--vp-c-brand-3);
  color: var(--vp-c-white);
  font-size: 18px;
  font-weight: 600;
}
.db-go:hover:not(:disabled) {
  background: var(--vp-c-brand-2);
}
.db-go:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.db-go-small {
  padding: 6px 20px;
  font-size: 15px;
}
.db-start p {
  max-width: 560px;
  margin: 12px auto 0;
  font-size: 14px;
}
.db-overlay {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  flex-direction: column;
  background: var(--vp-c-bg);
  visibility: hidden;
}
.db-overlay-on {
  visibility: visible;
}
.db-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  height: 40px;
  padding: 0 12px;
  border-bottom: 1px solid var(--vp-c-divider);
  font-size: 14px;
}
.db-bar span {
  flex: 1;
}
.db-host {
  flex: 1;
  min-height: 0;
}
.db-verdict {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: baseline;
  padding: 12px 16px;
  border-radius: 8px;
  font-size: 16px;
}
.db-verdict strong {
  font-size: 20px;
}
.db-verdict-pass,
.db-pass {
  background: var(--vp-c-green-soft);
}
.db-verdict-warn,
.db-warn {
  background: var(--vp-c-yellow-soft);
}
.db-verdict-fail,
.db-fail {
  background: var(--vp-c-red-soft);
}
.db-badge {
  margin-left: 8px;
  padding: 2px 8px;
  border-radius: 6px;
  font-size: 12px;
}
.db-warn-text {
  color: var(--vp-c-yellow-1);
}
.db-fail-text {
  color: var(--vp-c-red-1);
}
.db-facts {
  margin: 4px 0 8px;
  font-size: 14px;
}
.db-table-wrap {
  overflow-x: auto;
}
.db-table {
  display: table;
  width: 100%;
  margin: 0;
  font-size: 13px;
}
.db-table th,
.db-table td {
  padding: 4px 8px;
  text-align: right;
}
.db-table th:first-child,
.db-table td:first-child {
  text-align: left;
}
.db-row {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-bottom: 8px;
}
.db-report {
  width: 100%;
  height: 140px;
  padding: 8px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 6px;
  background: var(--vp-c-bg);
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
}
</style>

<style>
/* While the test runs the page under the viewer stays still. */
html.db-running,
html.db-running body {
  overflow: hidden;
}
</style>
