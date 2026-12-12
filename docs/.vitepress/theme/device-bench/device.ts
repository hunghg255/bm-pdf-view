/** What the device benchmark reports about the machine and the browser. Nothing leaves the page. */

export interface DeviceInfo {
  userAgent: string;
  /** Brand, platform and architecture from User-Agent Client Hints, where the browser has them. */
  hints?: string;
  cores: number | null;
  /** navigator.deviceMemory: GB, rounded down and capped (at 8 in Chromium). */
  memoryGB: number | null;
  gpu: string;
  /** The GPU looks like a software renderer (no graphics acceleration). */
  softwareGpu: boolean;
  screen: string;
  dpr: number;
  viewport: string;
  /** Display refresh rate measured from requestAnimationFrame while idle, Hz. */
  refreshHz: number | null;
  wasmSimd: boolean;
  /** SharedArrayBuffer usable (cross-origin isolated page). */
  threads: boolean;
  /** performance.memory (Chromium) is available. */
  heapApi: boolean;
  /** performance.measureUserAgentSpecificMemory is usable (needs cross-origin isolation). */
  uaMemoryApi: boolean;
}

/** A module using one SIMD instruction (i8x16.splat); valid only where wasm SIMD is supported. */
const SIMD_PROBE = new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11,
]);

function wasmSimd(): boolean {
  try {
    return typeof WebAssembly === 'object' && WebAssembly.validate(SIMD_PROBE);
  } catch {
    return false;
  }
}

function gpu(): { name: string; software: boolean } {
  try {
    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return { name: 'no WebGL', software: true };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const vendor = ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR);
    const renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const name = `${vendor} | ${renderer}`;
    return { name, software: /swiftshader|llvmpipe|softpipe|basic render|software/i.test(name) };
  } catch {
    return { name: 'unknown', software: false };
  }
}

/** The display's refresh rate: the median requestAnimationFrame interval over about half a second. */
export function measureRefresh(ms = 600): Promise<number | null> {
  return new Promise((resolve) => {
    const times: number[] = [];
    const start = performance.now();
    const tick = (t: number) => {
      times.push(t);
      if (t - start < ms) requestAnimationFrame(tick);
      else {
        const d = times.slice(1).map((x, i) => x - times[i]).sort((a, b) => a - b);
        const median = d[Math.floor(d.length / 2)];
        resolve(median ? Math.round(1000 / median) : null);
      }
    };
    requestAnimationFrame(tick);
  });
}

export async function collectDevice(): Promise<DeviceInfo> {
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    userAgentData?: { getHighEntropyValues(keys: string[]): Promise<Record<string, unknown>> };
  };
  let hints: string | undefined;
  try {
    const h = await nav.userAgentData?.getHighEntropyValues(['platform', 'platformVersion', 'architecture', 'bitness', 'fullVersionList']);
    if (h) {
      const brands = (h.fullVersionList as { brand: string; version: string }[] | undefined)
        ?.filter((b) => !/not.a.brand/i.test(b.brand))
        .map((b) => `${b.brand} ${b.version}`)
        .join(', ');
      hints = `${brands ?? ''}; ${h.platform ?? ''} ${h.platformVersion ?? ''}; ${h.architecture ?? ''} ${h.bitness ?? ''}-bit`.trim();
    }
  } catch {
    hints = undefined;
  }
  const g = gpu();
  const perf = performance as Performance & { memory?: unknown; measureUserAgentSpecificMemory?: unknown };
  return {
    userAgent: navigator.userAgent,
    hints,
    cores: navigator.hardwareConcurrency ?? null,
    memoryGB: nav.deviceMemory ?? null,
    gpu: g.name,
    softwareGpu: g.software,
    screen: `${screen.width}x${screen.height}`,
    dpr: Math.round(devicePixelRatio * 100) / 100,
    viewport: `${innerWidth}x${innerHeight}`,
    refreshHz: await measureRefresh(),
    wasmSimd: wasmSimd(),
    threads: typeof SharedArrayBuffer !== 'undefined' && globalThis.crossOriginIsolated === true,
    heapApi: !!perf.memory,
    uaMemoryApi: typeof perf.measureUserAgentSpecificMemory === 'function' && globalThis.crossOriginIsolated === true,
  };
}
