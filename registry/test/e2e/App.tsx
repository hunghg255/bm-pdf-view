import { renderPlugin } from '@/components/bm-pdf-view/react/render'
import { stagePlugin } from '@/components/bm-pdf-view/react/stage'
import { PdfViewerMinimal } from '@/components/bm-pdf-view/blocks/pdf-viewer-minimal'
import { PdfDocument } from '@/components/bm-pdf-view/ui/pdf-document'
import { PdfPages } from '@/components/bm-pdf-view/ui/pdf-pages'
import { PdfSidebar } from '@/components/bm-pdf-view/ui/sidebar'
import { PdfSignatureBanner } from '@/components/bm-pdf-view/ui/signature-banner'
import { PdfSignatureList } from '@/components/bm-pdf-view/ui/signature-list'
import { PdfSignatureOverlay } from '@/components/bm-pdf-view/ui/signature-overlay'
import { PdfZoomControls } from '@/components/bm-pdf-view/ui/zoom-controls'
import { Toolbar } from '@/components/bm-pdf-view/ui/toolbar'
import { digitalSignaturesPlugin } from '@/lib/bm-pdf-view/digital-signatures'

const params = new URLSearchParams(location.search)
const rotation = Number(params.get('rotate') ?? 0) as 0 | 90 | 180 | 270
const plugins = [stagePlugin({ layout: 'vertical', viewRotation: rotation }), renderPlugin(), digitalSignaturesPlugin()]
const file = params.get('f') ?? 'a-visible-signed'
const vi = params.get('lang') === 'vi'
const integrity = params.get('integrity') === '1'

export default function App() {
  if (params.get('demo') === 'minimal') return <PdfViewerMinimal src={`/${file}.pdf`} className="h-screen" />
  return (
    <PdfDocument src={`/${file}.pdf`} plugins={plugins} className="h-screen">
      <PdfSignatureBanner
        checkIntegrity={integrity}
        labels={vi ? { signed: (n) => `Tài liệu có ${n} chữ ký số`, none: 'Không có chữ ký số', goTo: (i, n) => (n === 1 ? 'Xem' : `Xem ${i}/${n}`), modified: 'đã bị sửa sau khi ký' } : undefined}
      />
      <Toolbar><PdfZoomControls /></Toolbar>
      <div className="flex min-h-0 flex-1">
        <PdfSidebar header={vi ? 'Chữ ký' : 'Signatures'} className="w-64">
          <PdfSignatureList checkIntegrity={integrity} locale={vi ? 'vi-VN' : 'en-US'} />
        </PdfSidebar>
        <PdfPages
          layers={() => (
            <PdfSignatureOverlay
              checkIntegrity={integrity}
              locale={vi ? 'vi-VN' : 'en-US'}
              labels={vi ? { badge: 'Chữ ký số', signer: 'Người ký', signedAt: 'Thời gian ký', reason: 'Lý do', location: 'Nơi ký' } : undefined}
            />
          )}
        />
      </div>
    </PdfDocument>
  )
}
