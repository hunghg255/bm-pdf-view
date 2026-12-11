# Tài liệu

Một trình xem giữ một tập **tài liệu** — một, hoặc nhiều tài liệu trong các tab — và một trong số đó đang hoạt động. Capability `documents` có sẵn trong kernel mở, đóng, chuyển, tải về và in tài liệu; các plugin giữ trạng thái **theo từng tài liệu**.

## Nguồn

Những gì trình xem mở được:

| Nguồn | Dạng |
| :-- | :-- |
| URL | `{ kind: 'url', url: '/report.pdf', id?: 'report' }` — tải bằng `fetch` của trình xem (truyền `fetch` riêng để thêm header hoặc cookie) |
| Bytes | `{ kind: 'bytes', id: 'report', bytes: Uint8Array }` |
| Để sau | `async () => ({ kind: 'bytes', ... })` — hàm tạo nguồn khi tài liệu được mở |

`<PdfDocument src>` của registry nhận các giá trị thân thiện hơn — chuỗi URL, `URL`, `Uint8Array`, `ArrayBuffer` hoặc `Blob`/`File` — và chuyển chúng thành các dạng trên.

## Mở khi mount

`<Viewer>` nhận `initialDocuments`; mỗi mục là một nguồn kèm `name`, `password` và cờ `active` tuỳ chọn:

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

`<DocumentGate>` render con của nó khi tài liệu đang hoạt động đã mở, `fallback` trong lúc mở, và `error` / `locked` khi không mở được hoặc cần mật khẩu.

## Mở, chuyển và lưu bằng code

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

`download()` trả về PDF kèm mọi thay đổi trong trình xem (chú thích, giá trị biểu mẫu, chỉnh sửa trang); `close(id)`, `rename(id, name)`, `move(id, index)` và `preparePrint()` hoàn thiện bộ API.

## Phạm vi tài liệu

Các hook như `useStage()` hay `useSearch()` tác động lên tài liệu **trong phạm vi**: mặc định là tài liệu đang hoạt động, hoặc tài liệu mà `<DocumentScope id>` chỉ định — đó là cách chế độ chia đôi hiển thị hai tài liệu cạnh nhau.
