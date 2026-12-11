# React hook

Các item headless của registry (`pdf-provider`, `pdf-stage`, `pdf-search`, ...) là lớp React phía trên kernel: một provider, các lớp trang (page layer) và **hook**. Mỗi tính năng có ba loại hook:

| Loại | Ví dụ | Trả về |
| :-- | :-- | :-- |
| Capability | `useStage()`, `useSearch()`, `useAnnotation()`, `useForm()` | Capability của plugin cho tài liệu trong phạm vi: gọi các phương thức của nó |
| Trạng thái | `useStageState(select)`, `useSearchState(select)` | Một phần trạng thái của plugin; chỉ render lại khi giá trị được chọn thay đổi |
| Sự kiện | `useSearchEvent(...)`, `useAnnotationEvent(...)` | Đăng ký sự kiện của plugin trong suốt vòng đời component |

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

Selector trả về object được so sánh nông, nên `useStageState((s) => ({ zoomLevel: s.zoomLevel, zoomMode: s.zoomMode }))` vẫn ổn.

## Lấy từ đâu

| Item | Hook |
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

## Hook tiện dụng

Phía trên các hook đó, registry có những hook nhỏ mà các component có style dùng; bạn giữ được chúng khi thay giao diện:

| Item | Hook | Cung cấp |
| :-- | :-- | :-- |
| `use-pdf-zoom` | `usePdfZoom()` | `percent`, `zoomIn`, `zoomOut`, `setZoom`, `fitWidth`, `fitPage` |
| `use-pdf-page-navigation` | `usePdfPageNavigation()` | trang hiện tại (từ 1), số trang, `next`, `previous`, `goTo(page)` |
| `use-pdf-search` | `usePdfSearch()` | `query` có debounce, `hitCount`, `activeHit`, `next`, `previous`, `clear` |
| `use-pdf-rotation` | `usePdfRotation()` | góc xoay của khung nhìn, `rotateClockwise`, `rotateCounterClockwise`, `reset` |
| `use-pdf-document-actions` | `usePdfDocumentActions()` | `download()`, `print()` và trạng thái bận |
| `use-pdf-outline` | `usePdfOutline()` | bookmark dạng các dòng của cây, `toggle`, `open` |
| `use-fullscreen` | `useFullscreen(ref)` | `isFullscreen`, `supported`, `toggle()` cho phần tử trong `ref` |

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

Mọi hook phải dùng bên trong `<Viewer>` (hoặc `<PdfDocument>`), và các hook theo tài liệu phải nằm trong cây con của tài liệu (`<DocumentGate>`, mà `<PdfDocument>` đã render sẵn).
