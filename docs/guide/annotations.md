# Annotations

Annotations need three plugins and one page layer:

- `interactionPlugin()` — the active tool and pointer input,
- `annotationPlugin()` — the annotations, their tools, comments,
- `selectionPlugin()` — for the text-markup tools (highlight, underline, strike-out),
- `<AnnotationLayer />` in `<PdfPages layers>` — draws them and handles editing.

The `pdf-annotation-toolbar` item is a tool picker for highlight, underline, strike-out, draw, rectangle, text box and note.

```sh
npx shadcn@latest add https://hunghg255.github.io/bm-pdf-view/r/pdf-annotation-toolbar.json \
  https://hunghg255.github.io/bm-pdf-view/r/pdf-download.json
```

```tsx
import { AnnotationLayer, annotationPlugin } from '@/components/bm-pdf-view/react/annotation';
import { interactionPlugin } from '@/components/bm-pdf-view/react/interaction';
import { renderPlugin } from '@/components/bm-pdf-view/react/render';
import { SelectionLayer, selectionPlugin } from '@/components/bm-pdf-view/react/selection';
import { stagePlugin } from '@/components/bm-pdf-view/react/stage';
import { PdfAnnotationToolbar } from '@/components/bm-pdf-view/ui/annotation-toolbar';
import { PdfDownloadButton } from '@/components/bm-pdf-view/ui/download-button';
import { PdfDocument } from '@/components/bm-pdf-view/ui/pdf-document';
import { PdfPages } from '@/components/bm-pdf-view/ui/pdf-pages';
import { Toolbar, ToolbarSpacer } from '@/components/bm-pdf-view/ui/toolbar';

const plugins = [stagePlugin(), renderPlugin(), interactionPlugin(), selectionPlugin(), annotationPlugin()];

export function AnnotatedViewer() {
  return (
    <PdfDocument src="/contract.pdf" plugins={plugins} className="h-[85vh]">
      <Toolbar>
        <PdfAnnotationToolbar />
        <ToolbarSpacer />
        <PdfDownloadButton />
      </Toolbar>
      <PdfPages
        layers={() => (
          <>
            <SelectionLayer />
            <AnnotationLayer />
          </>
        )}
      />
    </PdfDocument>
  );
}
```

`PdfDownloadButton` saves the PDF **with** the annotations — the changes are written into the file by PDFium.

Pass your own tool list to the toolbar; a tool shows only when its plugin registered it:

```tsx
import { Highlighter, PenLine } from 'lucide-react';
import { PdfAnnotationToolbar } from '@/components/bm-pdf-view/ui/annotation-toolbar';

export function ReviewTools() {
  return (
    <PdfAnnotationToolbar
      tools={[
        { id: 'highlight', label: 'Highlight', icon: Highlighter },
        { id: 'ink', label: 'Draw', icon: PenLine },
      ]}
    />
  );
}
```

## In code

```tsx
import { useAnnotation, useAnnotationList } from '@/components/bm-pdf-view/react/annotation';

export function AnnotationCount() {
  const annotation = useAnnotation();
  const highlights = useAnnotationList({ subtype: 'highlight' });
  return (
    <p>
      {highlights.length} highlights · {annotation.list().length} annotations in total
    </p>
  );
}
```

`useAnnotation()` returns the capability (`list`, `get`, `create`, `update`, `delete`, `import`, ...), `useAnnotationState()` its state, `useAnnotationEvent()` its events, and `useComments()` / `useCommentThreads()` the comment threads. Undo and redo come from `historyPlugin()` (`useHistory()`).

## In the full viewer

`<PDFViewer>` has annotations, shapes, comments, stamps and signatures on by default; <code v-pre>features={{ annotations: false }}</code> turns them off, and `readOnly` turns off everything that changes the document.
