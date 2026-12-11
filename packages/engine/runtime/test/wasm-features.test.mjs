// The runtime is built with wasm SIMD128, bulk memory and non-trapping
// float-to-int (native/pdfium/bm). Where the host lacks one, createPdfRuntime
// must fail before compiling, with a message that names the feature and the
// browsers that have it.
import assert from 'node:assert/strict';
import { test } from 'node:test';

test('the runtime reports the wasm features it needs', async (t) => {
  const runtime = await import('../dist/index.js').catch(() => null);
  if (!runtime) {
    t.skip('the runtime dist is not built');
    return;
  }
  assert.deepEqual(runtime.missingWasmFeatures(), [], 'Node 22 has every feature');

  const realValidate = WebAssembly.validate;
  // A host without SIMD: the probe that declares a v128 result fails to validate.
  WebAssembly.validate = (bytes) => !new Uint8Array(bytes).includes(123) && realValidate(bytes);
  try {
    assert.deepEqual(runtime.missingWasmFeatures(), ['SIMD128']);
    await assert.rejects(runtime.createPdfRuntime({ prefer: 'wasm' }), (error) => {
      assert.match(error.message, /lacks SIMD128/);
      assert.match(error.message, /Chrome\/Edge 91\+, Firefox 89\+ or Safari 16\.4\+/);
      return true;
    });
  } finally {
    WebAssembly.validate = realValidate;
  }
});
