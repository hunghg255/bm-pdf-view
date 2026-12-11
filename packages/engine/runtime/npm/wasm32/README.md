# @bm-pdf-view/engine-runtime-wasm32

The engine's PDF runtime as WebAssembly, for browsers and Node.

The files in `lib/` are built from the vendored PDFium in `native/pdfium`
(EmbedPDF's fork, the 3.6.0 commit) with the optimized build in
`native/pdfium/bm` (SIMD, `-O3`, faster scanned-image decoding). They need
WebAssembly SIMD128: Chrome/Edge 91+, Firefox 89+, Safari 16.4+.
`lib/wasm-inline.js` is generated from `lib/embedpdf.wasm` at build time by
`../../build/generate-wasm-inline.mjs`.

## Entries

- `.` — the Emscripten module factory (Node or browser glue by export condition).
- `./embedpdf.wasm` — the binary.
- `./wasm-url` — the binary's URL, resolved by the consumer's bundler.
- `./wasm-inline` — the binary gzipped and base64-encoded.

## License

Apache-2.0

Derived from PDFium; not affiliated with or endorsed by Google.
