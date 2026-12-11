# Plugins

The kernel (`bm-pdf-view/core`) knows nothing about pages, zoom or search. Every feature is a **plugin**: it keeps state, talks to the engine, and exposes a **capability** — an object with the feature's methods — under a **capability token**.

```ts
import { createKernel } from 'bm-pdf-view/core';
import { localEngine } from 'bm-pdf-view/engine';
import { StageToken, stagePlugin } from 'bm-pdf-view/plugin-stage';
import { renderPlugin } from 'bm-pdf-view/plugin-render';
import { SearchToken, searchPlugin } from 'bm-pdf-view/plugin-search';

const kernel = createKernel({
  engine: localEngine(),
  plugins: [stagePlugin(), renderPlugin(), searchPlugin()],
});
await kernel.start();

const { document } = await kernel.documents.open({ kind: 'url', url: '/report.pdf' });
const stage = kernel.capability(StageToken, document.id);
const search = kernel.capability(SearchToken, document.id);
await search.search({ text: 'invoice' });
stage.zoomIn();
```

That is what the React layer does for you: `<Viewer plugins>` creates the kernel, and hooks such as `useStage()` and `useSearch()` return the capabilities of the document in scope.

## The plugins

| Plugin | Entry point | Adds |
| :-- | :-- | :-- |
| `stagePlugin()` | `bm-pdf-view/plugin-stage` | Layout, scrolling, zoom, pan, spreads, rotation and page navigation — required |
| `renderPlugin()` | `bm-pdf-view/plugin-render` | Page pictures at every zoom, tiles for deep zoom — required |
| `interactionPlugin()` | `bm-pdf-view/plugin-interaction` | The active tool, pointer and touch input |
| `selectionPlugin()` | `bm-pdf-view/plugin-selection` | Text selection and copy |
| `searchPlugin()` | `bm-pdf-view/plugin-search` | Text search and hit highlights |
| `annotationPlugin()` | `bm-pdf-view/plugin-annotation` | Annotations and their tools, comments |
| `formPlugin()` | `bm-pdf-view/plugin-form` | Filling in and building AcroForms |
| `outlinePlugin()` | `bm-pdf-view/plugin-outline` | Bookmarks |
| `linkPlugin()` | `bm-pdf-view/plugin-link` | Clickable links |
| `historyPlugin()` | `bm-pdf-view/plugin-history` | Undo and redo |
| `pageEditPlugin()` | `bm-pdf-view/plugin-page-edit` | Rotate, move, insert and delete pages |
| `signaturePlugin()`, `stampPlugin()` | `bm-pdf-view/plugin-signature`, `-stamp` | Digital signatures, stamps |
| `redactionPlugin()`, `measurementPlugin()` | `bm-pdf-view/plugin-redaction`, `-measurement` | Redaction, measuring |
| ... | | `attachment`, `metadata`, `fonts`, `i18n`, `commands`, `shell`, `view-manager`, `actions` |

The full list is in the [entry points reference](/reference/entry-points).

## Settings

A plugin takes its settings when you create it, and many can change later through its capability:

```ts
import { stagePlugin } from 'bm-pdf-view/plugin-stage';

const stage = stagePlugin({ layout: 'horizontal', flow: 'paged', zoom: { mode: 'fit-page' } });
```

## Several lenses

The Stage is a lens, not a singleton: register a second `stagePlugin({ id, token, ... })` to view the same document twice with separate cameras. The thumbnails sidebar is exactly that — see [Thumbnails](/guide/thumbnails).

::: tip Read once
The `plugins` array is read when the viewer mounts. Create it at module scope (or in `useState`), not inline in render.
:::
