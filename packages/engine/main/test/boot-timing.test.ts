/**
 * The engine's boot on the page's performance timeline (`bm-pdf-view:*` measures).
 */
import { afterEach, describe, expect, test } from 'vitest';

import { recordBoot } from '../src/boot-timing';

const epoch = (pageMs: number) => performance.timeOrigin + pageMs;
const measures = () =>
  performance
    .getEntriesByType('measure')
    .filter((m) => m.name.startsWith('bm-pdf-view:'))
    .map((m) => [m.name, Math.round(m.startTime), Math.round(m.duration), (m as PerformanceMeasure).detail]);

afterEach(() => performance.clearMeasures());

describe('recordBoot', () => {
  test('a worker that fetched and compiled the wasm itself', () => {
    recordBoot({
      start: 10,
      workerCreated: 20,
      ready: 200,
      role: 'primary',
      worker: {
        script: epoch(60),
        init: epoch(61),
        wasmFetch: epoch(62),
        wasmLoaded: epoch(150),
        wasmTransferred: 0,
        wasmReady: epoch(170),
        ready: epoch(195),
      },
    });
    expect(measures()).toEqual([
      ['bm-pdf-view:boot', 10, 190, { worker: 'primary' }],
      ['bm-pdf-view:worker-script', 20, 40, { worker: 'primary' }],
      ['bm-pdf-view:wasm-download', 62, 88, { worker: 'primary', cached: true }],
      ['bm-pdf-view:wasm-compile', 150, 20, { worker: 'primary' }],
      ['bm-pdf-view:runtime-init', 170, 25, { worker: 'primary' }],
    ]);
  });

  test('a module compiled by the page, instantiated by a reader', () => {
    recordBoot({
      start: 10,
      workerCreated: 15,
      ready: 140,
      role: 'reader',
      page: { fetch: 11, loaded: 90, transferred: 2_500_000, compiled: 100 },
      worker: { script: epoch(80), init: epoch(101), wasmReady: epoch(115), ready: epoch(135) },
    });
    expect(measures().map(([name, start, duration]) => [name, start, duration])).toEqual([
      ['bm-pdf-view:boot', 10, 130],
      ['bm-pdf-view:wasm-download', 11, 79],
      ['bm-pdf-view:worker-script', 15, 65],
      ['bm-pdf-view:wasm-compile', 90, 10],
      ['bm-pdf-view:wasm-instantiate', 101, 14],
      ['bm-pdf-view:runtime-init', 115, 20],
    ]);
  });

  test('a worker built before it sent its timing: the boot alone', () => {
    recordBoot({ start: 5, workerCreated: 6, ready: 50, role: 'primary' });
    expect(measures().map(([name]) => name)).toEqual(['bm-pdf-view:boot']);
  });
});
