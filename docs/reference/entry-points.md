# Entry points

The headless core is **one npm package**, `bm-pdf-view`, with a subpath for each part. Install it once:

```sh
npm install bm-pdf-view
```

```ts
import { createKernel } from 'bm-pdf-view/core';
import { localEngine } from 'bm-pdf-view/engine';
import { renderPlugin } from 'bm-pdf-view/plugin-render';
```

It has no React and no UI; the React layer comes from the [registry](/reference/registry), whose items depend on this package. ESM only.

This table is generated from the package's `exports` when the site is built.

<EntryPointsTable />
