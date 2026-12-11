# Forms

PDFium reads and writes AcroForm fields: text fields, check boxes, radio buttons, list and combo boxes, signature fields. To fill them in:

- `interactionPlugin()` and `formPlugin()` in the plugins,
- `<FormLayer />` in `<PdfPages layers>`, which places the editable fields over the page.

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

The downloaded PDF contains the values typed in, as real form values (not flattened).

## Reading values

```tsx
import { useFormState } from '@/components/bm-pdf-view/react/form';

export function FieldList() {
  const { fields, formKind } = useFormState((state) => ({ fields: state.fields, formKind: state.formKind }));
  if (formKind === 'none') return <p>This document has no form.</p>;
  return <p>{fields.length} fields</p>;
}
```

`useForm()` returns the capability: `list()`, `get(ref)`, `getValue(ref)`, the selected and focused field, and the methods that set values. `useFormValue(ref)` re-renders with one field's value.

## Try it

The [playground](/playground)'s sample PDF is a fillable form: click a field and type, then download.

## In the full viewer

Filling in is on by default in `<PDFViewer>`; building forms is the `'forms.building'` part, off until you turn it on: <code v-pre>features={{ 'forms.building': true }}</code>.
