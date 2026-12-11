import type { HTMLAttributes } from 'react';

import { usePdfDigitalSignatures } from '@/hooks/bm-pdf-view/use-pdf-digital-signatures';
import { formatSignedAt, type DigitalSignatureWithIntegrity } from '@/lib/bm-pdf-view/digital-signatures';
import { cn } from '@/lib/bm-pdf-view/utils';

export interface PdfSignatureListLabels {
  empty: string;
  loading: string;
  error: string;
  unknownSigner: string;
  /** Page `page` (from 1). */
  page: (page: number) => string;
  invisible: string;
  unsigned: string;
  signed: string;
  modified: string;
}

const DEFAULT_LABELS: PdfSignatureListLabels = {
  empty: 'No signature fields',
  loading: 'Loading…',
  error: 'Signatures could not be read',
  unknownSigner: 'Unknown signer',
  page: (page) => `Page ${page}`,
  invisible: 'invisible',
  unsigned: 'Not signed',
  signed: 'Signed',
  modified: 'Changed after signing',
};

export interface PdfSignatureListProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children' | 'onSelect'> {
  labels?: Partial<PdfSignatureListLabels>;
  /** List the empty signature fields too. Default true. */
  showUnsigned?: boolean;
  /** Also check whether the document changed after each signature. */
  checkIntegrity?: boolean;
  /** Called with the row clicked, after it is scrolled into view. */
  onSelect?: (signature: DigitalSignatureWithIntegrity) => void;
  locale?: string;
}

/**
 * Every signature field of the document, visible and invisible, for a sidebar: the signer, when,
 * the page. A click scrolls to it. Put it in a `<PdfSidebar>`.
 */
export function PdfSignatureList({
  labels: labelsProp,
  showUnsigned = true,
  checkIntegrity,
  onSelect,
  locale,
  className,
  ...props
}: PdfSignatureListProps) {
  const { status, signatures, reveal } = usePdfDigitalSignatures({ checkIntegrity });
  const labels = { ...DEFAULT_LABELS, ...labelsProp };
  const rows = showUnsigned ? signatures : signatures.filter((signature) => signature.signed);

  if (status !== 'ready' || rows.length === 0) {
    return (
      <div className={cn('text-muted-foreground p-3 text-sm', className)} {...props}>
        {status === 'loading' ? labels.loading : status === 'error' ? labels.error : labels.empty}
      </div>
    );
  }

  return (
    <div className={cn('flex flex-col gap-1 overflow-y-auto p-2', className)} data-pdf-signature-list="" {...props}>
      {rows.map((signature) => {
        const changed = signature.modifiedAfterSigning === true || signature.integrity === 'invalid';
        const where = [
          signature.pageIndex !== null ? labels.page(signature.pageIndex + 1) : null,
          signature.signed && !signature.visible ? labels.invisible : null,
        ]
          .filter(Boolean)
          .join(' · ');
        return (
          <button
            key={signature.id}
            type="button"
            data-signature-id={signature.id}
            disabled={signature.pageIndex === null}
            onClick={() => {
              reveal(signature);
              onSelect?.(signature);
            }}
            className={cn(
              'hover:bg-accent hover:text-accent-foreground focus-visible:ring-ring/50 flex w-full flex-col items-start gap-0.5 rounded-md px-2 py-1.5 text-left text-sm outline-none focus-visible:ring-[3px]',
              'disabled:cursor-default disabled:opacity-70',
            )}
          >
            <span className="flex w-full items-center gap-1.5">
              <span
                aria-hidden="true"
                className={cn(
                  'size-2 shrink-0 rounded-full',
                  !signature.signed ? 'bg-border' : changed ? 'bg-amber-500' : 'bg-emerald-600',
                )}
              />
              <span className="min-w-0 flex-1 truncate font-medium">
                {signature.signed ? (signature.signerName ?? labels.unknownSigner) : signature.fieldName}
              </span>
              <span className="text-muted-foreground shrink-0 text-xs">{signature.signed ? labels.signed : labels.unsigned}</span>
            </span>
            <span className="text-muted-foreground w-full truncate pl-3.5 text-xs">
              {[signature.signed ? formatSignedAt(signature.signedAt, locale) : null, where].filter(Boolean).join(' · ')}
            </span>
            {signature.signed && signature.reason && (
              <span className="text-muted-foreground w-full truncate pl-3.5 text-xs">{signature.reason}</span>
            )}
            {changed && <span className="pl-3.5 text-xs text-amber-700 dark:text-amber-400">{labels.modified}</span>}
          </button>
        );
      })}
    </div>
  );
}
