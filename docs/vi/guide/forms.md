# Biểu mẫu

PDFium đọc và ghi các trường AcroForm: ô văn bản, hộp kiểm, nút radio, danh sách và combo box, trường chữ ký. Để điền biểu mẫu:

- `interactionPlugin()` và `formPlugin()` trong danh sách plugin,
- `<FormLayer />` trong `<PdfPages layers>`, đặt các trường có thể chỉnh sửa lên trang.

```sh
npx shadcn@latest add https://hunghg255.github.io/bm-pdf-view/r/pdf-form.json \
  https://hunghg255.github.io/bm-pdf-view/r/pdf-download.json
```

```tsx
import { FormLayer, formPlugin } from '@/components/bm-pdf-view/react/form';
import { interactionPlugin } from '@/components/bm-pdf-view/react/interaction';
import { renderPlugin } from '@/components/bm-pdf-view/react/render';
import { stagePlugin } from '@/components/bm-pdf-view/react/stage';
import { PdfDownloadButton } from '@/components/bm-pdf-view/ui/download-button';
import { PdfDocument } from '@/components/bm-pdf-view/ui/pdf-document';
import { PdfPages } from '@/components/bm-pdf-view/ui/pdf-pages';
import { Toolbar } from '@/components/bm-pdf-view/ui/toolbar';

const plugins = [stagePlugin(), renderPlugin(), interactionPlugin(), formPlugin()];

export function FormViewer() {
  return (
    <PdfDocument src="/application.pdf" plugins={plugins} className="h-[85vh]">
      <Toolbar>
        <PdfDownloadButton />
      </Toolbar>
      <PdfPages layers={() => <FormLayer />} />
    </PdfDocument>
  );
}
```

PDF tải về chứa các giá trị đã nhập, là giá trị biểu mẫu thật (không bị làm phẳng).

## Đọc giá trị

```tsx
import { useFormState } from '@/components/bm-pdf-view/react/form';

export function FieldList() {
  const { fields, formKind } = useFormState((state) => ({ fields: state.fields, formKind: state.formKind }));
  if (formKind === 'none') return <p>This document has no form.</p>;
  return <p>{fields.length} fields</p>;
}
```

`useForm()` trả về capability: `list()`, `get(ref)`, `getValue(ref)`, trường đang chọn và đang focus, cùng các phương thức đặt giá trị. `useFormValue(ref)` render lại theo giá trị của một trường.

## Thử ngay

PDF mẫu trong [playground](/vi/playground) là một biểu mẫu điền được: bấm vào một trường và gõ, rồi tải về.

## Trong trình xem đầy đủ

Điền biểu mẫu bật sẵn trong `<PDFViewer>`; tạo biểu mẫu là phần `'forms.building'`, tắt cho tới khi bạn bật: <code v-pre>features={{ 'forms.building': true }}</code>.
