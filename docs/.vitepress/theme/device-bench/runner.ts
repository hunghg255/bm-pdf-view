/**
 * The device benchmark's run: one document in the real viewer, driven through the scenario of the
 * headless harness (bench/browser/stress.mjs) and measured with the same definitions
 * (bench/browser/metrics.mjs). The harness drives Chromium with real wheel input from outside the
 * page; a page can't, so this dispatches the same wheel events (same deltas, same timing) to the
 * viewer's stage, which handles them in the same code path.
 */
// The harness's metric definitions, shared so the numbers mean the same.
import { SCENARIO, PAGE_BOX_SELECTOR, isPainted, phaseStats, pct } from '../../../../bench/browser/metrics.mjs';

export const PHASES = ['scrollMedium', 'scrollFast', 'zoomIn', 'scrollZoomed', 'zoomOut', 'scrollBack'] as const;
export type PhaseName = (typeof PHASES)[number];
export type Grade = 'pass' | 'warn' | 'fail';

export interface PhaseResult {
  fps: number;
  p50: number;
  p95: number;
  p99: number;
  maxFrame: number;
  over16: number;
  blankPct: number;
  longestBlankMs: number;
  longestFrameWork: number;
  longestTask: number;
  paintP50: number;
  paintP95: number;
  neverPaintedPct: number;
}

export interface DocSpec {
  /** Short id for the report: report, scans or own. */
  id: string;
  file: File;
  pages?: number;
  genMs?: number;
}

export interface DocResult {
  id: string;
  pages: number | null;
  sizeMB: number;
  genMs?: number;
  /** Viewer start (element created) to `epdf:ready`. */
  bootMs: number | null;
  /** Viewer start to the first visible page showing its picture. */
  ttfpMs: number | null;
  phases: Partial<Record<PhaseName, PhaseResult>>;
  /** Sequential renders of 20 pages at 640 px through the viewer's render API. */
  renderMs: { n: number; p50: number; p95: number; mean: number } | null;
  /** performance.memory: peak of the page's JS heap (main thread only). */
  heapPeakMB: number | null;
  /** measureUserAgentSpecificMemory: the page's memory, workers included (cross-origin isolated pages only). */
  uaMemoryMB: number | null;
  /** The tab was hidden during the run: browsers slow hidden tabs down, so the numbers don't count. */
  interrupted: boolean;
  grade: Grade;
  /** What kept the grade from pass, as [phase or metric, value]. */
  issues: [string, number][];
  error?: string;
}

export interface RunControl {
  /** Scales every duration of the scenario (1 = the harness's). */
  timeScale: number;
  cancelled: boolean;
  onPhase(name: string): void;
}

export class Cancelled extends Error {}

interface ViewerElement extends HTMLElement {
  viewer: {
    documents: { getActive(): { pageCount?: number } | null };
    tryGet(name: string): {
      renderPage(page: number, options: { width: number }): Promise<unknown>;
    } | null;
  } | null;
}
interface EmbedPdfApi {
  init(options: Record<string, unknown>): unknown;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const round = (x: number, d = 1) => (Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : x);

/** The thresholds of the summary. Frames: share over 16.7 ms; blank: share of visible page samples. */
export const LIMITS = { frames: { pass: 5, warn: 15 }, blank: { pass: 5, warn: 20 } };

const gradeOf = (value: number, limit: { pass: number; warn: number }): Grade =>
  !Number.isFinite(value) ? 'pass' : value <= limit.pass ? 'pass' : value <= limit.warn ? 'warn' : 'fail';
const worse = (a: Grade, b: Grade): Grade => (a === 'fail' || b === 'fail' ? 'fail' : a === 'warn' || b === 'warn' ? 'warn' : 'pass');

export function gradeDoc(phases: DocResult['phases']): { grade: Grade; issues: [string, number][] } {
  let grade: Grade = 'pass';
  const issues: [string, number][] = [];
  for (const name of PHASES) {
    const p = phases[name];
    if (!p) continue;
    const g = gradeOf(p.over16, LIMITS.frames);
    if (g !== 'pass') issues.push([`${name}.over16`, round(p.over16)]);
    grade = worse(grade, g);
    if (name === 'scrollMedium' || name === 'scrollFast' || name === 'scrollBack') {
      const b = gradeOf(p.blankPct, LIMITS.blank);
      if (b !== 'pass') issues.push([`${name}.blankPct`, round(p.blankPct)]);
      grade = worse(grade, b);
    }
  }
  return { grade, issues };
}

export function overallGrade(results: DocResult[]): Grade {
  return results.reduce<Grade>((g, r) => worse(g, r.error ? 'fail' : r.grade), 'pass');
}

/** The element the pages scroll in: the nearest clipping ancestor of a page that can scroll. */
function findViewport(root: ShadowRoot): HTMLElement | null {
  let e = root.querySelector(PAGE_BOX_SELECTOR)?.parentElement ?? null;
  while (e) {
    if (e.scrollHeight > e.clientHeight + 1 && getComputedStyle(e).overflowY !== 'visible') return e;
    e = e.parentElement;
  }
  return null;
}

export async function runDoc(EmbedPDF: EmbedPdfApi, host: HTMLElement, spec: DocSpec, control: RunControl): Promise<DocResult> {
  const P = {
    frames: [] as number[],
    blank: [] as [number, number, number][],
    pageLatency: [] as [number, number, number][],
    longtasks: [] as [number, number][],
    loafs: [] as [number, number, number][],
    firstPage: null as number | null,
  };
  const heap: number[] = [];
  const perf = performance as Performance & {
    memory?: { usedJSHeapSize: number };
    measureUserAgentSpecificMemory?: () => Promise<{ bytes: number }>;
  };
  let running = true;
  let interrupted = document.hidden;
  let element: ViewerElement | null = null;
  let viewport: HTMLElement | null = null;
  const seen = new Map<Element, { t: number; done: boolean }>();

  // Per frame, as the harness: the frame's time, then which visible pages are still blank.
  const sample = () => {
    const root = element?.shadowRoot;
    if (!root) return;
    if (!viewport?.isConnected) viewport = findViewport(root);
    if (!viewport) return;
    const v = viewport.getBoundingClientRect();
    const top = Math.max(0, v.top);
    const bottom = Math.min(innerHeight, v.bottom);
    const left = Math.max(0, v.left);
    const right = Math.min(innerWidth, v.right);
    const t = performance.now();
    let visible = 0;
    let blank = 0;
    const now = new Set<Element>();
    const boxes = root.querySelectorAll(PAGE_BOX_SELECTOR);
    if (!boxes.length) return;
    for (const box of boxes) {
      const r = box.getBoundingClientRect();
      if (r.bottom <= top || r.top >= bottom || r.right <= left || r.left >= right || r.width < 4) continue;
      visible++;
      now.add(box);
      const painted = isPainted(box);
      if (!painted) blank++;
      let rec = seen.get(box);
      if (!rec) seen.set(box, (rec = { t, done: false }));
      if (painted && !rec.done) {
        rec.done = true;
        P.pageLatency.push([rec.t, t - rec.t, 0]);
      }
    }
    for (const [box, rec] of seen) {
      if (now.has(box)) continue;
      if (!rec.done) P.pageLatency.push([rec.t, t - rec.t, 1]); // left the view still blank
      seen.delete(box);
    }
    P.blank.push([t, visible, blank]);
    if (P.firstPage === null && visible > 0 && blank < visible) P.firstPage = t;
  };
  const tick = (t: number) => {
    if (!running) return;
    P.frames.push(t);
    try {
      sample();
    } catch {
      /* a page box went away mid-sample */
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);

  const observers: PerformanceObserver[] = [];
  const observe = (type: string, push: (e: PerformanceEntry) => void) => {
    try {
      const o = new PerformanceObserver((list) => list.getEntries().forEach(push));
      o.observe({ type, buffered: false });
      observers.push(o);
    } catch {
      /* not supported here */
    }
  };
  observe('longtask', (e) => P.longtasks.push([e.startTime, e.duration]));
  // Long animation frames: frames whose main-thread work took over 50 ms.
  observe('long-animation-frame', (e) =>
    P.loafs.push([e.startTime, e.duration, (e as PerformanceEntry & { blockingDuration?: number }).blockingDuration ?? 0]),
  );
  const memTimer = setInterval(() => {
    if (perf.memory) heap.push(perf.memory.usedJSHeapSize / 1048576);
  }, 500);
  const onVisibility = () => {
    if (document.hidden) interrupted = true;
  };
  document.addEventListener('visibilitychange', onVisibility);

  const check = () => {
    if (control.cancelled) throw new Cancelled();
  };
  const scaled = (secs: number) => secs * 1000 * control.timeScale;
  const wait = async (ms: number) => {
    const end = performance.now() + ms;
    while (performance.now() < end) {
      check();
      await sleep(Math.min(100, end - performance.now()));
    }
  };
  const wheel = (dy: number, ctrlKey = false) => {
    if (!viewport || !element?.shadowRoot) return;
    const r = viewport.getBoundingClientRect();
    const clientX = r.left + r.width / 2;
    const clientY = r.top + r.height / 2;
    const hit = element.shadowRoot.elementFromPoint?.(clientX, clientY);
    const target = hit && viewport.contains(hit) ? hit : viewport;
    target.dispatchEvent(
      new WheelEvent('wheel', { deltaY: dy, deltaMode: 0, clientX, clientY, ctrlKey, bubbles: true, cancelable: true, composed: true }),
    );
  };
  // As the harness: a wheel every 16 ms, its delta the distance due since the last one.
  const scroll = async ({ pxPerSec, secs }: { pxPerSec: number; secs: number }) => {
    const end = performance.now() + scaled(secs);
    let last = performance.now();
    while (performance.now() < end) {
      await sleep(16);
      check();
      const now = performance.now();
      wheel(Math.round((pxPerSec * (now - last)) / 1000));
      last = now;
    }
  };
  const zoom = async (dir: 1 | -1) => {
    for (let i = 0; i < SCENARIO.zoomSteps; i++) {
      for (let k = 0; k < SCENARIO.zoomWheelsPerStep; k++) {
        wheel(dir * SCENARIO.zoomWheelDelta, true);
        await sleep(16);
      }
      check();
      await sleep(SCENARIO.zoomStepPauseMs);
    }
  };

  const result: DocResult = {
    id: spec.id,
    pages: spec.pages ?? null,
    sizeMB: round(spec.file.size / 1e6),
    genMs: spec.genMs === undefined ? undefined : Math.round(spec.genMs),
    bootMs: null,
    ttfpMs: null,
    phases: {},
    renderMs: null,
    heapPeakMB: null,
    uaMemoryMB: null,
    interrupted: false,
    grade: 'pass',
    issues: [],
  };
  const spans: Partial<Record<PhaseName, [number, number]>> = {};
  try {
    control.onPhase('open');
    const t0 = performance.now();
    element = EmbedPDF.init({ target: host, src: spec.file, theme: 'light', warnBeforeLeaving: false }) as ViewerElement;
    element.style.height = '100%';
    element.style.display = 'block';
    element.addEventListener('epdf:ready', () => (result.bootMs = Math.round(performance.now() - t0)), { once: true });
    const deadline = t0 + 120_000;
    while (P.firstPage === null) {
      check();
      if (performance.now() > deadline) throw new Error('The document did not show within 120 s');
      await sleep(50);
    }
    result.ttfpMs = Math.round(P.firstPage - t0);
    result.pages = element.viewer?.documents.getActive()?.pageCount ?? result.pages;
    await wait(scaled(SCENARIO.waitAfterFirstPage));

    const phase = async (name: string, run: () => Promise<void>) => {
      control.onPhase(name);
      const a = performance.now();
      await run();
      if ((PHASES as readonly string[]).includes(name)) spans[name as PhaseName] = [a, performance.now()];
    };
    await phase('scrollMedium', () => scroll(SCENARIO.scrollMedium));
    await phase('settle', () => wait(scaled(SCENARIO.settle)));
    await phase('scrollFast', () => scroll(SCENARIO.scrollFast));
    await phase('settle', () => wait(scaled(SCENARIO.settle)));
    await phase('zoomIn', () => zoom(-1));
    await phase('settle', () => wait(scaled(SCENARIO.settle)));
    await phase('scrollZoomed', () => scroll(SCENARIO.scrollZoomed));
    await phase('zoomOut', () => zoom(1));
    await phase('scrollBack', () => scroll(SCENARIO.scrollBack));
    await phase('settle', () => wait(scaled(SCENARIO.settleEnd)));

    // Render time per page: 20 pages from 60% into the document, one after another, at 640 px
    // wide (the width of the Node benchmark), through the viewer's render API and its worker.
    control.onPhase('render');
    const render = element.viewer?.tryGet('render');
    const pages = result.pages ?? 0;
    if (render && pages > 0) {
      const count = Math.min(20, pages);
      const from = Math.min(Math.floor(pages * 0.6), pages - count);
      const times: number[] = [];
      for (let i = 0; i < count; i++) {
        check();
        const a = performance.now();
        await render.renderPage(from + i, { width: 640 });
        times.push(performance.now() - a);
      }
      result.renderMs = {
        n: count,
        p50: round(pct(times, 50)),
        p95: round(pct(times, 95)),
        mean: round(times.reduce((x, y) => x + y, 0) / count),
      };
    }
    if (typeof perf.measureUserAgentSpecificMemory === 'function' && globalThis.crossOriginIsolated) {
      try {
        const m = await Promise.race([perf.measureUserAgentSpecificMemory(), sleep(15000).then(() => null)]);
        if (m) result.uaMemoryMB = Math.round(m.bytes / 1048576);
      } catch {
        /* refused by the browser */
      }
    }
  } catch (error) {
    if (error instanceof Cancelled) throw error;
    result.error = error instanceof Error ? error.message : String(error);
  } finally {
    running = false;
    observers.forEach((o) => o.disconnect());
    clearInterval(memTimer);
    document.removeEventListener('visibilitychange', onVisibility);
    element?.remove();
  }

  for (const name of PHASES) {
    const span = spans[name];
    if (!span) continue;
    const s = phaseStats(P, span[0], span[1]);
    result.phases[name] = {
      fps: round(s.fps),
      p50: round(s.p50),
      p95: round(s.p95),
      p99: round(s.p99),
      maxFrame: round(s.maxFrame),
      over16: round(s.over16),
      blankPct: round(s.blankPct),
      longestBlankMs: Math.round(s.longestBlankMs),
      longestFrameWork: Math.round(s.longestFrameWork),
      longestTask: Math.round(s.longestTask),
      paintP50: Math.round(s.paintP50),
      paintP95: Math.round(s.paintP95),
      neverPaintedPct: round(s.neverPaintedPct),
    };
  }
  result.heapPeakMB = heap.length ? Math.round(Math.max(...heap)) : null;
  result.interrupted = interrupted;
  Object.assign(result, gradeDoc(result.phases));
  return result;
}
