# Documents

A viewer holds a set of **documents** — one, or several in tabs — and one of them is active. The kernel's built-in `documents` capability opens, closes, switches, downloads and prints them; plugins keep their state **per document**.

## Sources

What a viewer can open:

| Source | Shape |
| :-- | :-- |
| A URL | `{ kind: 'url', url: '/report.pdf', id?: 'report' }` — downloaded with the viewer's `fetch` (pass your own to add headers or cookies) |
| Bytes | `{ kind: 'bytes', id: 'report', bytes: Uint8Array }` |
| Later | `async () => ({ kind: 'bytes', ... })` — a function that produces the source when the document opens |

The registry's `<PdfDocument src>` accepts friendlier values — a URL string, a `URL`, a `Uint8Array`, an `ArrayBuffer` or a `Blob`/`File` — and turns them into these.

## Opening at mount

`<Viewer>` takes `initialDocuments`; each entry is a source with an optional `name`, `password` and `active` flag:

```tsx
import { DocumentGate, Viewer } from '@/components/bm-pdf-view/react/runtime';
import { RenderLayer, renderPlugin } from '@/components/bm-pdf-view/react/render';
import { Stage, stagePlugin } from '@/components/bm-pdf-view/react/stage';
import { localEngine } from 'bm-pdf-view/engine';

const engine = localEngine();
const plugins = [stagePlugin(), renderPlugin()];
const documents = [
  { source: { kind: 'url' as const, url: '/contract.pdf' }, name: 'Contract' },
  { source: { kind: 'url' as const, url: '/annex.pdf' }, name: 'Annex', active: true },
];

export function Documents() {
  return (
    <Viewer engine={engine} plugins={plugins} initialDocuments={documents}>
      <DocumentGate fallback={<p>Loading…</p>}>
        <Stage style={{ height: '80vh' }}>{() => <RenderLayer />}</Stage>
      </DocumentGate>
    </Viewer>
  );
}
```

`<DocumentGate>` renders its children once the active document is open, its `fallback` while it opens, and `error` / `locked` when it cannot open or needs a password.

## Opening, switching and saving from code

```tsx
import { useDocuments, useDocumentsState } from '@/components/bm-pdf-view/react/runtime';

export function DocumentTabs() {
  const documents = useDocuments();
  const { documents: open, activeId } = useDocumentsState();
  return (
    <nav>
      {open.map((document) => (
        <button key={document.id} aria-current={document.id === activeId} onClick={() => documents.setActive(document.id)}>
          {document.name ?? document.id}
        </button>
      ))}
      <button onClick={() => void documents.open({ kind: 'url', url: '/another.pdf' })}>Open another</button>
      <button
        onClick={async () => {
          const bytes = await documents.download(); // the active document, with the changes made in the viewer
          console.log(bytes.byteLength);
        }}
      >
        Save
      </button>
    </nav>
  );
}
```

`download()` returns the PDF with every change made in the viewer (annotations, form values, page edits); `close(id)`, `rename(id, name)`, `move(id, index)` and `preparePrint()` complete the set.

## Document scope

Hooks such as `useStage()` or `useSearch()` act on the document **in scope**: the active one by default, or the one a `<DocumentScope id>` names — that is how split views show two documents side by side.
