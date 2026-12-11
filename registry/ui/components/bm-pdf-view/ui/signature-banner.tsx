import { useState, type HTMLAttributes } from 'react';

import { usePdfDigitalSignatures } from '@/hooks/bm-pdf-view/use-pdf-digital-signatures';
import { cn } from '@/lib/bm-pdf-view/utils';

export interface PdfSignatureBannerLabels {
  /** `count` digital signatures. Default: "This document has 1 digital signature" / "... N digital signatures". */
  signed: (count: number) => string;
  /** No signature. Default "No digital signatures". */
  none: string;
  loading: string;
  error: string;
  /** The jump button. `index` and `count` from 1, for "2 / 3". */
  goTo: (index: number, count: number) => string;
  /** With `checkIntegrity`: some signature was followed by changes. */
  modified: string;
}

const DEFAULT_LABELS: PdfSignatureBannerLabels = {
  signed: (count) => `This document has ${count} digital signature${count === 1 ? '' : 's'}`,
  none: 'No digital signatures',
  loading: 'Checking signatures…',
  error: 'Signatures could not be read',
  goTo: (index, count) => (count === 1 ? 'Show' : `Show ${index} / ${count}`),
  modified: 'changed after signing',
};

export interface PdfSignatureBannerProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  /** Texts, for another language (see the docs for a Vietnamese set). */
  labels?: Partial<PdfSignatureBannerLabels>;
  /** Also check whether the document changed after each signature. */
  checkIntegrity?: boolean;
  /** Hide the banner when the document has no digital signature. Default false. */
  hideWhenNone?: boolean;
}

/**
 * "This document has N digital signature(s)" or "No digital signatures", with a button that
 * jumps to each signature in turn. Counts signed signature fields only, never pictures.
 */
export function PdfSignatureBanner({
  labels: labelsProp,
  checkIntegrity,
  hideWhenNone = false,
  className,
  ...props
}: PdfSignatureBannerProps) {
  const { status, signed, count, reveal } = usePdfDigitalSignatures({ checkIntegrity });
  const [next, setNext] = useState(0);
  const labels = { ...DEFAULT_LABELS, ...labelsProp };
  if (hideWhenNone && status === 'ready' && count === 0) return null;

  const changed = signed.some((signature) => signature.modifiedAfterSigning === true || signature.integrity === 'invalid');
  const target = signed[next % Math.max(count, 1)];
  const text =
    status === 'loading' ? labels.loading : status === 'error' ? labels.error : count > 0 ? labels.signed(count) : labels.none;

  return (
    <div
      role="status"
      data-pdf-signature-banner=""
      data-count={status === 'ready' ? count : undefined}
      className={cn(
        'flex min-h-9 shrink-0 items-center gap-2 border-b px-3 text-sm',
        count > 0 ? 'bg-emerald-500/10 text-foreground' : 'bg-muted text-muted-foreground',
        className,
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className={cn(
          'inline-flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold',
          count > 0 ? (changed ? 'bg-amber-600 text-white' : 'bg-emerald-600 text-white') : 'bg-border text-muted-foreground',
        )}
      >
        {count > 0 ? (changed ? '!' : '✓') : '–'}
      </span>
      <span className="min-w-0 flex-1 truncate">
        {text}
        {changed && <span className="text-amber-700 dark:text-amber-400"> · {labels.modified}</span>}
      </span>
      {status === 'ready' && target && target.pageIndex !== null && (
        <button
          type="button"
          onClick={() => {
            reveal(target);
            setNext((value) => (value + 1) % count);
          }}
          className="hover:bg-accent hover:text-accent-foreground focus-visible:ring-ring/50 h-7 shrink-0 rounded-md border px-2 text-xs font-medium outline-none focus-visible:ring-[3px]"
        >
          {labels.goTo((next % count) + 1, count)}
        </button>
      )}
    </div>
  );
}
