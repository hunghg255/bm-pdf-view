# Digital signatures (optional registry items) — note for the docs

Four optional shadcn registry items tell a **real digital signature** apart from a **picture of a
signature**. A real one is a signature field (`/FT /Sig`) holding a signature dictionary
(`/ByteRange` + a CMS `/Contents`). A scanned or drawn signature pasted on the page is only an
image and gets nothing. None of this is in the default viewer or in the npm core.

No certificate trust or revocation checks. Everything runs offline: no trust store, no network.

| Item | Type | What it adds |
| :-- | :-- | :-- |
| `use-pdf-digital-signatures` | hook | `digitalSignaturesPlugin()` and `usePdfDigitalSignatures({ checkIntegrity? })`: `{ status, signatures, signed, count, reveal }` |
| `pdf-signature-overlay` | component | Page layer: a frame and a "✓ Digital signature" badge on each signed, visible signature, with a details popover |
| `pdf-signature-banner` | component | "This document has N digital signature(s)" / "No digital signatures", with a jump button |
| `pdf-signature-list` | component | Sidebar list of every signature field (visible, invisible, unsigned); click to go there |

## English

```sh
npx shadcn@latest add https://<registry-host>/r/pdf-viewer-minimal.json \
  https://<registry-host>/r/pdf-signature-overlay.json \
  https://<registry-host>/r/pdf-signature-banner.json \
  https://<registry-host>/r/pdf-signature-list.json
```

```tsx
import { renderPlugin } from '@/components/bm-pdf-view/react/render';
import { stagePlugin } from '@/components/bm-pdf-view/react/stage';
import { PdfDocument } from '@/components/bm-pdf-view/ui/pdf-document';
import { PdfPages } from '@/components/bm-pdf-view/ui/pdf-pages';
import { PdfSidebar } from '@/components/bm-pdf-view/ui/sidebar';
import { PdfSignatureBanner } from '@/components/bm-pdf-view/ui/signature-banner';
import { PdfSignatureList } from '@/components/bm-pdf-view/ui/signature-list';
import { PdfSignatureOverlay } from '@/components/bm-pdf-view/ui/signature-overlay';
import { digitalSignaturesPlugin } from '@/lib/bm-pdf-view/digital-signatures';

const plugins = [stagePlugin(), renderPlugin(), digitalSignaturesPlugin()];

export function SignedContract() {
  return (
    <PdfDocument src="/contract.pdf" plugins={plugins} className="h-[80vh] rounded-lg border">
      <PdfSignatureBanner />
      <div className="flex min-h-0 flex-1">
        <PdfSidebar header="Signatures" className="w-64">
          <PdfSignatureList />
        </PdfSidebar>
        <PdfPages layers={() => <PdfSignatureOverlay />} />
      </div>
    </PdfDocument>
  );
}
```

Your own UI on the hook:

```tsx
const { status, signatures, count, reveal } = usePdfDigitalSignatures({ checkIntegrity: true });
// signatures[i]: { id, fieldName, pageIndex, rect, visible, signed, kind, signerName, signedAt,
//   reason, location, subFilter, certificateName, coversWholeDocument, revisionsAfter,
//   and with checkIntegrity: integrity, cryptography, modifiedAfterSigning, modifications }
```

- `signerName` is the signature dictionary's `/Name`, else the common name (CN) of the signer's
  certificate. `signedAt` is `/M`, else the CMS signing-time. Both are what the signer claims.
- `coversWholeDocument` (always there, cheap): the signature seals the last saved revision.
  False when an incremental update was saved after it.
- `checkIntegrity: true` additionally hashes the signed byte range and checks the CMS against it
  (`integrity`), and says whether the document was changed after the signature
  (`modifiedAfterSigning`, `modifications`: `unchanged` / `permitted` / `forbidden`). The overlay,
  banner and list turn amber when a signature was followed by changes.
- `rect` is in PDF points from the page's top-left (y down), the space the stage's `reveal()` takes.
- Signatures refresh by themselves after signing, saving a new version or form/page changes.
- The full drop-in viewer (`pdf-viewer`) registers its own plugins; these items are for viewers
  you compose with `<PdfDocument>`.

## Tiếng Việt

Bốn item tùy chọn của registry giúp phân biệt **chữ ký số thật** (trường chữ ký `/FT /Sig` có từ
điển chữ ký với `/ByteRange` và CMS `/Contents`) với **ảnh chụp/hình vẽ chữ ký** dán lên trang (chỉ
là hình ảnh, không được đánh dấu). Không kiểm tra độ tin cậy hay thu hồi chứng thư số; mọi thứ chạy
offline, không cần kho chứng thư, không gọi mạng.

```sh
npx shadcn@latest add https://<registry-host>/r/pdf-signature-overlay.json \
  https://<registry-host>/r/pdf-signature-banner.json https://<registry-host>/r/pdf-signature-list.json
```

```tsx
const plugins = [stagePlugin(), renderPlugin(), digitalSignaturesPlugin()];

<PdfDocument src="/hop-dong.pdf" plugins={plugins} className="h-[80vh] rounded-lg border">
  <PdfSignatureBanner
    labels={{
      signed: (n) => `Tài liệu có ${n} chữ ký số`,
      none: 'Không có chữ ký số',
      loading: 'Đang kiểm tra chữ ký…',
      error: 'Không đọc được chữ ký',
      goTo: (i, n) => (n === 1 ? 'Xem' : `Xem ${i}/${n}`),
      modified: 'đã bị sửa sau khi ký',
    }}
  />
  <div className="flex min-h-0 flex-1">
    <PdfSidebar header="Chữ ký" className="w-64">
      <PdfSignatureList
        locale="vi-VN"
        labels={{
          empty: 'Không có trường chữ ký',
          loading: 'Đang tải…',
          unknownSigner: 'Không rõ người ký',
          page: (p) => `Trang ${p}`,
          invisible: 'ẩn',
          unsigned: 'Chưa ký',
          signed: 'Đã ký',
          modified: 'Đã bị sửa sau khi ký',
        }}
      />
    </PdfSidebar>
    <PdfPages
      layers={() => (
        <PdfSignatureOverlay
          locale="vi-VN"
          labels={{
            badge: 'Chữ ký số',
            signer: 'Người ký',
            signedAt: 'Thời gian ký',
            reason: 'Lý do',
            location: 'Nơi ký',
            unknown: 'Không rõ',
            modified: 'Đã bị sửa sau khi ký',
          }}
        />
      )}
    />
  </div>
</PdfDocument>;
```

`usePdfDigitalSignatures({ checkIntegrity: true })` trả về `{ status, signatures, count, reveal }`;
với `checkIntegrity` mỗi chữ ký có thêm `integrity` (dữ liệu đã ký còn nguyên vẹn không) và
`modifiedAfterSigning` (tài liệu có bị cập nhật sau khi ký không).
