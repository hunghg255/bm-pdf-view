import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';

import { usePage } from '@/components/bm-pdf-view/react/runtime';
import { usePdfDigitalSignatures } from '@/hooks/bm-pdf-view/use-pdf-digital-signatures';
import { formatSignedAt, type DigitalSignatureWithIntegrity } from '@/lib/bm-pdf-view/digital-signatures';
import { cn } from '@/lib/bm-pdf-view/utils';

export interface PdfSignatureOverlayLabels {
  /** The badge. Default "Digital signature" (Vietnamese: "Chữ ký số"). */
  badge: string;
  signer: string;
  signedAt: string;
  reason: string;
  location: string;
  unknown: string;
  /** Shown with `checkIntegrity` when the document changed after the signature. */
  modified: string;
}

const DEFAULT_LABELS: PdfSignatureOverlayLabels = {
  badge: 'Digital signature',
  signer: 'Signer',
  signedAt: 'Signed',
  reason: 'Reason',
  location: 'Location',
  unknown: 'Unknown',
  modified: 'Changed after signing',
};

export interface PdfSignatureOverlayProps {
  /** Texts, for another language: `{ badge: 'Chữ ký số', signer: 'Người ký', ... }`. */
  labels?: Partial<PdfSignatureOverlayLabels>;
  /** Called on a click on a signature. */
  onSignatureClick?: (signature: DigitalSignatureWithIntegrity) => void;
  /** Show the details popover on click. Default true. */
  popover?: boolean;
  /** Draw your own popover content. */
  renderDetails?: (signature: DigitalSignatureWithIntegrity) => ReactNode;
  /** Passed to the hook: also check whether the document changed after each signature. */
  checkIntegrity?: boolean;
  /** Locale for the signing time. Default: the browser's. */
  locale?: string;
  className?: string;
}

/**
 * A page layer that frames every signed, visible digital signature on its page and puts a
 * "✓ Digital signature" badge on it. Pictures of signatures get nothing: only signature fields
 * that hold a CMS signature are marked. Put it in `<PdfPages layers={() => <PdfSignatureOverlay />} />`;
 * it follows zoom, rotation and scrolling like every page layer.
 */
export function PdfSignatureOverlay({
  labels: labelsProp,
  onSignatureClick,
  popover = true,
  renderDetails,
  checkIntegrity,
  locale,
  className,
}: PdfSignatureOverlayProps) {
  const page = usePage();
  const { signed } = usePdfDigitalSignatures({ checkIntegrity });
  const [open, setOpen] = useState<string | null>(null);
  const labels = { ...DEFAULT_LABELS, ...labelsProp };

  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(null);
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [open]);

  const here = signed.filter((signature) => signature.visible && signature.pageIndex === page.pageIndex && signature.rect);
  if (here.length === 0) return null;

  // The layer sits in the page's un-rotated wrapper: place in page points through toPixels and
  // turn the text back upright against the page's rotation.
  const upright: CSSProperties = page.transform.rotation
    ? { transform: `rotate(${-page.transform.rotation}deg)` }
    : {};

  return (
    <div className={cn('pointer-events-none absolute inset-0', className)} data-pdf-signature-overlay="">
      {here.map((signature) => {
        const rect = signature.rect!;
        const topLeft = page.transform.toPixels({ x: rect.x, y: rect.y });
        const bottomRight = page.transform.toPixels({ x: rect.x + rect.width, y: rect.y + rect.height });
        const changed = signature.modifiedAfterSigning === true || signature.integrity === 'invalid';
        const isOpen = open === signature.id;
        return (
          <div
            key={signature.id}
            data-signature-id={signature.id}
            className="absolute"
            style={{
              left: topLeft.x,
              top: topLeft.y,
              width: bottomRight.x - topLeft.x,
              height: bottomRight.y - topLeft.y,
            }}
          >
            <button
              type="button"
              aria-label={`${labels.badge}: ${signature.signerName ?? labels.unknown}`}
              aria-expanded={popover ? isOpen : undefined}
              onClick={() => {
                onSignatureClick?.(signature);
                if (popover) setOpen(isOpen ? null : signature.id);
              }}
              className={cn(
                'pointer-events-auto absolute inset-0 cursor-pointer rounded-sm border-2 bg-emerald-500/5 outline-none',
                'focus-visible:ring-ring/50 focus-visible:ring-[3px]',
                changed ? 'border-amber-500' : 'border-emerald-600',
              )}
            />
            <span
              data-pdf-signature-badge=""
              className={cn(
                'pointer-events-none absolute -top-2.5 left-1 inline-flex items-center gap-1 rounded-full px-1.5 py-0.5',
                'text-[10px] leading-none font-medium whitespace-nowrap text-white shadow-sm',
                changed ? 'bg-amber-600' : 'bg-emerald-600',
              )}
              style={{ ...upright, transformOrigin: 'left center' }}
            >
              <span aria-hidden="true">{changed ? '!' : '✓'}</span>
              {labels.badge}
            </span>
            {popover && isOpen && (
              <div
                role="dialog"
                aria-label={labels.badge}
                className="bg-popover text-popover-foreground pointer-events-auto absolute top-full left-0 z-10 mt-1 w-64 rounded-md border p-3 text-xs shadow-md"
                style={upright}
              >
                {renderDetails ? (
                  renderDetails(signature)
                ) : (
                  <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-1">
                    <dt className="text-muted-foreground">{labels.signer}</dt>
                    <dd className="font-medium break-words">{signature.signerName ?? labels.unknown}</dd>
                    <dt className="text-muted-foreground">{labels.signedAt}</dt>
                    <dd>{formatSignedAt(signature.signedAt, locale) ?? labels.unknown}</dd>
                    {signature.reason && (
                      <>
                        <dt className="text-muted-foreground">{labels.reason}</dt>
                        <dd className="break-words">{signature.reason}</dd>
                      </>
                    )}
                    {signature.location && (
                      <>
                        <dt className="text-muted-foreground">{labels.location}</dt>
                        <dd className="break-words">{signature.location}</dd>
                      </>
                    )}
                    {changed && <dd className="col-span-2 font-medium text-amber-600">{labels.modified}</dd>}
                  </dl>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
