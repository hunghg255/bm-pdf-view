import { useEffect, useMemo } from 'react';

import {
  shallowEqual,
  useDocument,
  useDocumentScope,
  useKernelValue,
} from '@/components/bm-pdf-view/react/runtime';
import { useStage } from '@/components/bm-pdf-view/react/stage';
import {
  DigitalSignaturesToken,
  type DigitalSignature,
  type DigitalSignatureWithIntegrity,
} from '@/lib/bm-pdf-view/digital-signatures';

export interface UsePdfDigitalSignaturesOptions {
  /**
   * Also check, offline, that each signature's bytes are intact and whether the document was
   * changed after it (core-signature's validation without trust anchors). Default false.
   */
  checkIntegrity?: boolean;
}

export type PdfDigitalSignaturesStatus = 'loading' | 'ready' | 'error';

const NONE: readonly DigitalSignatureWithIntegrity[] = Object.freeze([]);

/**
 * The digital signatures of the document in scope (the nearest `<DocumentScope>`, else the
 * active one): every signature field with where it is and what its signer wrote. Images of
 * signatures are not signatures and are not listed. Needs `digitalSignaturesPlugin()` in the
 * viewer's plugins.
 *
 *   const { status, signatures, count } = usePdfDigitalSignatures();
 */
export function usePdfDigitalSignatures({ checkIntegrity = false }: UsePdfDigitalSignaturesOptions = {}) {
  const scoped = useDocumentScope();
  const documentStatus = useDocument((document) => document?.status ?? null);
  const capability = useKernelValue(
    (kernel) => kernel.tryCapability(DigitalSignaturesToken, scoped ?? undefined),
    Object.is,
  );
  useEffect(() => {
    // The status says when a load fails; the rejection has nothing to add.
    capability?.ensureLoaded().catch(() => {});
    if (checkIntegrity) capability?.ensureIntegrity().catch(() => {});
  }, [capability, checkIntegrity]);

  const read = useKernelValue((kernel) => {
    const current = kernel.tryCapability(DigitalSignaturesToken, scoped ?? undefined);
    return current
      ? {
          list: current.getSignatures(),
          status: current.getStatus(),
          integrity: checkIntegrity ? current.getIntegrity() : null,
          integrityStatus: checkIntegrity ? current.getIntegrityStatus() : null,
        }
      : null;
  }, shallowEqual);

  const signatures = useMemo((): readonly DigitalSignatureWithIntegrity[] => {
    if (!read) return NONE;
    const { list, integrity } = read;
    return integrity ? list.map((signature) => ({ ...signature, ...integrity[signature.id] })) : list;
  }, [read]);

  // A ready document without the capability: the plugin isn't in the plugins list.
  const missingPlugin = !capability && documentStatus === 'ready';
  const loadStatus = read?.status ?? 'idle';
  const integrityPending =
    checkIntegrity && (read?.integrityStatus === 'idle' || read?.integrityStatus === 'loading');
  const status: PdfDigitalSignaturesStatus =
    missingPlugin || loadStatus === 'error' || loadStatus === 'forbidden' || read?.integrityStatus === 'error'
      ? 'error'
      : loadStatus === 'ready' && !integrityPending
        ? 'ready'
        : 'loading';

  const signed = useMemo(() => signatures.filter((signature) => signature.signed), [signatures]);
  const stage = useStage();

  return {
    status,
    /** Why `status` is `error`, for a message. */
    error: missingPlugin
      ? 'digitalSignaturesPlugin() is not in the plugins list'
      : status === 'error'
        ? 'The signatures could not be read.'
        : null,
    /** Every signature field: signed and unsigned, visible and invisible, in field order. */
    signatures,
    /** The signed ones (real digital signatures). */
    signed,
    /** How many digital signatures the document has (signed fields). */
    count: signed.length,
    /** Signature fields still empty. */
    unsignedCount: signatures.length - signed.length,
    /** Scroll to a signature: its widget, or its page for an invisible one. */
    reveal: (signature: DigitalSignature) => {
      if (signature.pageIndex === null) return;
      stage.reveal(signature.pageIndex, {
        behavior: 'smooth',
        ...(signature.visible && signature.rect ? { rect: signature.rect, zoom: 'keep' as const, align: { x: 'center' as const, y: 'center' as const } } : {}),
      });
    },
    /** Read the signatures again (they also refresh by themselves after signing or saving). */
    refresh: () => capability?.refresh() ?? Promise.resolve(),
  };
}
