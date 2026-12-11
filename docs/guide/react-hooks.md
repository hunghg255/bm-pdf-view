# React hooks

The registry's headless items (`pdf-provider`, `pdf-stage`, `pdf-search`, ...) are the React layer over the kernel: a provider, page layers and **hooks**. Each feature has the same three kinds of hook:

| Kind | Example | Returns |
| :-- | :-- | :-- |
| Capability | `useStage()`, `useSearch()`, `useAnnotation()`, `useForm()` | The plugin's capability for the document in scope: call its methods |
| State | `useStageState(select)`, `useSearchState(select)` | A slice of the plugin's state; re-renders only when the selected value changes |
| Events | `useSearchEvent(...)`, `useAnnotationEvent(...)` | Subscribe to a plugin event for the component's lifetime |

```tsx
import { useStage, useStageState } from '@/components/bm-pdf-view/react/stage';

export function ZoomControls() {
  const stage = useStage();
  const zoomLevel = useStageState((state) => state.zoomLevel);
  return (
    <div>
      <button onClick={() => stage.zoomOut()}>−</button>
      <span>{Math.round(zoomLevel * 100)}%</span>
      <button onClick={() => stage.zoomIn()}>+</button>
    </div>
  );
}
```

Selectors returning objects are compared shallowly, so `useStageState((s) => ({ zoomLevel: s.zoomLevel, zoomMode: s.zoomMode }))` is fine.

## Where they come from

| Item | Hooks |
| :-- | :-- |
| `pdf-provider` | `useKernel`, `useDocuments`, `useDocumentsState`, `useDocument`, `useCapability`, `useSelector`, `usePageList`, `usePage`, `useViewerSettings` |
| `pdf-stage` | `useStage`, `useStageState`, `useStageSettings` |
| `pdf-render` | `useRender` |
| `pdf-search` | `useSearch`, `useSearchState`, `useSearchHits` |
| `pdf-selection` | `useSelection`, `useSelectionState` |
| `pdf-annotation` | `useAnnotation`, `useAnnotationState`, `useAnnotationList`, `useComments`, `useCommentThreads` |
| `pdf-form` | `useForm`, `useFormState`, `useFormValue` |
| `pdf-interaction` | `useInteraction`, `useInteractionState` |
| `pdf-outline`, `pdf-history`, `pdf-metadata`, ... | `useOutline`, `useHistory`, `useMetadata`, ... |

## Friendly hooks

On top of those, the registry has small hooks the styled components use, which you can keep when you replace the UI:

| Item | Hook | Gives |
| :-- | :-- | :-- |
| `use-pdf-zoom` | `usePdfZoom()` | `percent`, `zoomIn`, `zoomOut`, `setZoom`, `fitWidth`, `fitPage` |
| `use-pdf-page-navigation` | `usePdfPageNavigation()` | the current page (from 1), the page count, `next`, `previous`, `goTo(page)` |
| `use-pdf-search` | `usePdfSearch()` | a debounced `query`, `hitCount`, `activeHit`, `next`, `previous`, `clear` |
| `use-pdf-rotation` | `usePdfRotation()` | the view rotation, `rotateClockwise`, `rotateCounterClockwise`, `reset` |
| `use-pdf-document-actions` | `usePdfDocumentActions()` | `download()`, `print()` and a busy state |
| `use-pdf-outline` | `usePdfOutline()` | bookmarks as tree rows, `toggle`, `open` |
| `use-fullscreen` | `useFullscreen(ref)` | `isFullscreen`, `supported`, `toggle()` for the element in `ref` |

```tsx
import { usePdfPageNavigation } from '@/hooks/bm-pdf-view/use-pdf-page-navigation';

export function PageIndicator() {
  const { page, pageCount, next, previous } = usePdfPageNavigation();
  return (
    <span>
      <button onClick={previous}>‹</button> {page} / {pageCount} <button onClick={next}>›</button>
    </span>
  );
}
```

All hooks must be used inside a `<Viewer>` (or `<PdfDocument>`), and the document-scoped ones inside the document's subtree (`<DocumentGate>`, which `<PdfDocument>` already renders).
