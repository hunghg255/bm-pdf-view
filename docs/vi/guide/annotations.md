# Chú thích

Chú thích cần ba plugin và một lớp trang:

- `interactionPlugin()` — công cụ đang dùng và thao tác con trỏ,
- `annotationPlugin()` — chú thích, công cụ và bình luận,
- `selectionPlugin()` — cho các công cụ đánh dấu văn bản (tô sáng, gạch chân, gạch ngang),
- `<AnnotationLayer />` trong `<PdfPages layers>` — vẽ chú thích và xử lý chỉnh sửa.

Item `pdf-annotation-toolbar` là bộ chọn công cụ: tô sáng, gạch chân, gạch ngang, vẽ, hình chữ nhật, hộp văn bản và ghi chú.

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

`PdfDownloadButton` lưu PDF **kèm** chú thích — PDFium ghi thay đổi vào tệp.

Truyền danh sách công cụ của riêng bạn; một công cụ chỉ hiện khi plugin của nó đã đăng ký:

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

## Bằng code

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

`useAnnotation()` trả về capability (`list`, `get`, `create`, `update`, `delete`, `import`, ...), `useAnnotationState()` trạng thái, `useAnnotationEvent()` sự kiện, còn `useComments()` / `useCommentThreads()` cho các luồng bình luận. Hoàn tác và làm lại đến từ `historyPlugin()` (`useHistory()`).

## Trong trình xem đầy đủ

`<PDFViewer>` bật sẵn chú thích, hình vẽ, bình luận, con dấu và chữ ký; <code v-pre>features={{ annotations: false }}</code> để tắt, và `readOnly` tắt mọi thứ làm thay đổi tài liệu.
