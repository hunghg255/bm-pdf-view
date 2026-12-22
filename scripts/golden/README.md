# Golden comparison

Checks that a build gives the same bytes as another one: the SHA-256 of page
renders, text, search, annotations, forms, signatures and saved files. Time and
random numbers are pinned, as saved files hold both.

```sh
# Each build is an installed package (`pnpm pack`, then `npm i <tarball>`).
node scripts/golden/node.mjs --engine <pkg>/dist/engine.js --list files.txt --out new.json --jobs 3
node scripts/golden/browser.mjs --package <pkg> --vite <dir with vite> --list files.txt --out new.json [--isolated]
node scripts/golden/compare.mjs base.json new.json   # exit 1 on any difference
```

- `files.txt` holds one absolute path per line.
- Large documents (4 MB or more) are read in place by several workers, which
  only the browser run covers. Run it with and without `--isolated`.
- Known, since before 0.6: with several workers, the thumbnail of a JPEG 2000
  page can differ between two runs of one build. `edge-jpx.pdf` shows it when
  the pool's 4 MB minimum is lowered to 0; 0.5.0 does the same.
