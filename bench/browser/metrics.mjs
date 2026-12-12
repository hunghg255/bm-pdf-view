// The viewer benchmark's metric definitions, shared by the headless harness (stress.mjs, in Node)
// and the in-browser device benchmark of the docs site (docs/guide/device-benchmark.md), so a
// number from a hospital PC means the same thing as one in bench/RESULTS.md.
//
// Inputs are what the page records:
//   frames      requestAnimationFrame timestamps (ms)
//   blank       per-frame samples [t, visiblePages, blankVisiblePages]
//   pageLatency [tVisible, msToPicture, censored 0|1] per page box that entered the view
//   longtasks   [start, duration] of `longtask` entries
//   loafs       [start, duration, blockingDuration] of `long-animation-frame` entries

/** A frame interval above this counts as a frame over 16.7 ms (60 Hz), with room for timer jitter. */
export const SLOW_FRAME_MS = 17.5;

/** The element a page is drawn in: painted with the page background until its picture shows. */
export const PAGE_BOX_SELECTOR = 'div[style*="--epdf-page-background"]';

/** Whether a page box shows its picture (an <img> decoded, or a canvas the viewer drew). */
export function isPainted(box) {
  for (const img of box.querySelectorAll('img')) {
    if (img.getAttribute('src') && img.complete && img.naturalWidth > 0) return true;
  }
  for (const c of box.querySelectorAll('canvas')) {
    if (c.width > 0 && c.dataset.painted !== 'false') return true;
  }
  return false;
}

/**
 * The scenario, as the harness runs it: scroll speeds in px/s, durations in s, zoom as
 * Ctrl+wheel steps of 6 wheels of 40 px, 16 ms apart, 250 ms between steps.
 */
export const SCENARIO = {
  waitAfterFirstPage: 1.5,
  scrollMedium: { pxPerSec: 3000, secs: 6 },
  settle: 1.5,
  scrollFast: { pxPerSec: 15000, secs: 6 },
  zoomSteps: 5,
  zoomWheelsPerStep: 6,
  zoomWheelDelta: 40,
  zoomStepPauseMs: 250,
  scrollZoomed: { pxPerSec: 4000, secs: 3 },
  scrollBack: { pxPerSec: -15000, secs: 6 },
  settleEnd: 2,
};

/** The p-th percentile (nearest rank, as the harness has always computed it). */
export const pct = (xs, p) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
};

export function frameStats(frames, t0, t1) {
  const f = frames.filter((t) => t >= t0 && t <= t1);
  const d = [];
  for (let i = 1; i < f.length; i++) d.push(f[i] - f[i - 1]);
  const span = f.length > 1 ? f[f.length - 1] - f[0] : 0;
  return {
    fps: span ? ((f.length - 1) * 1000) / span : 0,
    p50: pct(d, 50),
    p95: pct(d, 95),
    p99: pct(d, 99),
    maxFrame: d.length ? Math.max(...d) : NaN,
    over16: d.length ? (100 * d.filter((x) => x > SLOW_FRAME_MS).length) / d.length : NaN,
  };
}

export function blankStats(samples, t0, t1) {
  const s = samples.filter(([t]) => t >= t0 && t <= t1);
  let visible = 0;
  let blank = 0;
  let anyBlank = 0;
  for (const [, v, b] of s) {
    visible += v;
    blank += b;
    if (b > 0) anyBlank++;
  }
  // Longest stretch of consecutive samples with a blank visible page.
  let run = 0;
  let longest = 0;
  let prevT = null;
  for (const [t, , b] of s) {
    if (b > 0) {
      run += prevT === null ? 0 : t - prevT;
      longest = Math.max(longest, run);
    } else run = 0;
    prevT = t;
  }
  return {
    blankPct: visible ? (100 * blank) / visible : 0, // share of visible page-samples that were blank
    anyBlankPct: s.length ? (100 * anyBlank) / s.length : 0,
    longestBlankMs: longest,
  };
}

export function latencyStats(lat, t0, t1) {
  const l = lat.filter(([t]) => t >= t0 && t <= t1);
  const ms = l.map(([, d]) => d);
  return {
    pagesSeen: l.length,
    neverPaintedPct: l.length ? (100 * l.filter(([, , c]) => c).length) / l.length : 0,
    paintP50: pct(ms, 50),
    paintP95: pct(ms, 95),
  };
}

export function longTaskStats(tasks, loafs, t0, t1) {
  const l = tasks.filter(([t]) => t >= t0 && t <= t1).map(([, d]) => d);
  const f = (loafs ?? []).filter(([t]) => t >= t0 && t <= t1);
  return {
    longTasks: l.length,
    longestTask: l.length ? Math.max(...l) : 0,
    longTaskMs: l.reduce((a, b) => a + b, 0),
    longFrames: f.length,
    longestFrameWork: f.length ? Math.max(...f.map(([, d]) => d)) : 0,
    longestBlocking: f.length ? Math.max(...f.map(([, , b]) => b)) : 0,
  };
}

/** Every per-phase statistic of one phase, from the page's records. */
export function phaseStats(perf, t0, t1) {
  return {
    ...frameStats(perf.frames, t0, t1),
    ...blankStats(perf.blank, t0, t1),
    ...longTaskStats(perf.longtasks, perf.loafs, t0, t1),
    ...latencyStats(perf.pageLatency, t0, t1),
  };
}
