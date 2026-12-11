/**
 * Digital signatures, read only: which signature fields a PDF has, where they are, whether they
 * are signed, and what the signer wrote. A real digital signature is a signature field
 * (`/FT /Sig`) holding a signature dictionary (`/ByteRange` + a CMS `/Contents`); a picture of a
 * handwritten signature on the page is none of that, and nothing here lists it.
 *
 * Everything is offline: the facts come from the engine (`doc.signatures.list()`,
 * `doc.forms.list()`, `doc.pages.list()`), the signer's name from the CMS certificate
 * (core-signature parses it). No trust store, no revocation, no network. `checkIntegrity` adds
 * core-signature's `validateSignatures()` without trust anchors: are the signed bytes intact,
 * and what changed after each signature.
 *
 * Add `digitalSignaturesPlugin()` to the viewer's plugins; `usePdfDigitalSignatures()` reads it.
 */
import {
  createCapabilityToken,
  definePlugin,
  reload,
  type DocumentEvent,
  type DocumentHandle,
  type PluginContext,
  type ResourceStatus,
} from 'bm-pdf-view/core';
import {
  certificateCommonName,
  parseDetachedCms,
  validateSignatures,
  type CryptographyVerdict,
} from 'bm-pdf-view/core-signature';
import type {
  FormSnapshot,
  PageListSnapshot,
  Signature,
  SignatureSnapshot,
} from 'bm-pdf-view/engine-core';

/** A rectangle on the page in PDF points from the page's top-left corner, y down. */
export interface SignatureRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** One signature field of the document, signed or not. */
export interface DigitalSignature {
  /** Stable while the document is open: the field's object number (or its name). */
  id: string;
  fieldName: string;
  /** The page its widget is on, from 0; null when the field has no widget on a page. */
  pageIndex: number | null;
  /** Where its widget is; null without a widget. A zero-size rect is an invisible signature. */
  rect: SignatureRect | null;
  /** Its widget shows on the page: it has an area and is not hidden. */
  visible: boolean;
  /** The field holds a signature (a `/ByteRange` and a CMS). False: an empty field to sign. */
  signed: boolean;
  /** `signature`, or `timestamp` for a document timestamp (`/DocTimeStamp`). */
  kind: 'signature' | 'timestamp';
  /** The signature dictionary's `/Name`, else the common name of the signer's certificate. */
  signerName: string | null;
  /** `/M`, else the CMS signing-time (ISO 8601). A claim of the signer, not proven. */
  signedAt: string | null;
  reason: string | null;
  location: string | null;
  contactInfo: string | null;
  /** `adbe.pkcs7.detached`, `ETSI.CAdES.detached`, `ETSI.RFC3161`, ... */
  subFilter: string | null;
  /** The common name of the signer's certificate (null when unsigned or unreadable). */
  certificateName: string | null;
  /**
   * The signature seals the whole file as it is: its byte range is the last saved revision.
   * False when revisions were appended after it (or its byte range seals no revision); null
   * when unsigned.
   */
  coversWholeDocument: boolean | null;
  /** How many saved revisions follow the one it sealed (null when unsigned or unknown). */
  revisionsAfter: number | null;
  /** The certification (DocMDP) signature of the document. */
  certification: boolean;
}

/** What `checkIntegrity` adds to a signed signature. */
export interface DigitalSignatureIntegrity {
  /** The signed bytes are intact: the byte range seals a revision and the CMS digest matches it. */
  integrity: 'valid' | 'invalid' | 'indeterminate';
  /** The CMS signature verifies with the certificate it carries (no trust involved). */
  cryptography: CryptographyVerdict;
  /** Revisions were saved after this signature (any change, permitted or not). */
  modifiedAfterSigning: boolean | null;
  /** How core-signature judges those changes: `unchanged`, `permitted`, `forbidden`, `indeterminate`. */
  modifications: 'unchanged' | 'permitted' | 'forbidden' | 'indeterminate';
  modificationsDetail: string | null;
}

export type DigitalSignatureWithIntegrity = DigitalSignature & Partial<DigitalSignatureIntegrity>;

// ── the pure part: engine facts → rows ──────────────────────────────────────────────────────

/** What the CMS of one signed field says. */
export interface CmsFacts {
  commonName: string | null;
  signingTime: string | null;
}

export interface DescribeInput {
  snapshot: SignatureSnapshot;
  widgets: FormSnapshot['widgets'];
  pages: PageListSnapshot['pages'];
  /** By `Signature.index`. */
  cms?: ReadonlyMap<number, CmsFacts>;
}

const idOf = (signature: Signature) =>
  signature.field.kind === 'objectNumber' ? `obj-${signature.field.objectNumber}` : `fqn-${signature.fieldName}`;

/** Every signature field as a row, in field order. Pure. */
export function describeSignatures({ snapshot, widgets, pages, cms }: DescribeInput): DigitalSignature[] {
  const lastRevision = snapshot.chainValid && snapshot.revisions.length > 0 ? snapshot.revisions.length - 1 : null;
  return snapshot.signatures.map((signature) => {
    const widget = signature.widget
      ? widgets.find((row) => row.ref?.kind === 'objectNumber' && row.ref.objectNumber === signature.widget!.objectNumber)
      : undefined;
    const pageRef = widget?.page ?? signature.widget?.page ?? null;
    const page = pageRef ? pages.find((candidate) => candidate.ref.objectNumber === pageRef.objectNumber) : undefined;
    const rect = widget ? { x: widget.rect.x, y: widget.rect.y, width: widget.rect.width, height: widget.rect.height } : null;
    const shows =
      rect !== null &&
      page !== undefined &&
      rect.width > 0.5 &&
      rect.height > 0.5 &&
      !widget!.hidden &&
      !widget!.noView &&
      !widget!.invisible;
    const facts = cms?.get(signature.index);
    const sealed = signature.signed && signature.coverage === 'whole-revision' && signature.revisionIndex !== null;
    return {
      id: idOf(signature),
      fieldName: signature.fieldName,
      pageIndex: page ? page.index : null,
      rect,
      visible: shows,
      signed: signature.signed,
      kind: signature.kind,
      signerName: signature.signer.name ?? facts?.commonName ?? null,
      signedAt: signature.signer.signedAt ?? facts?.signingTime ?? null,
      reason: signature.signer.reason,
      location: signature.signer.location,
      contactInfo: signature.signer.contactInfo,
      subFilter: signature.subFilter,
      certificateName: facts?.commonName ?? null,
      coversWholeDocument: !signature.signed
        ? null
        : sealed && lastRevision !== null
          ? signature.revisionIndex === lastRevision
          : false,
      revisionsAfter: sealed && lastRevision !== null ? lastRevision - signature.revisionIndex! : null,
      certification: signature.catalogCertification,
    };
  });
}

/** Read every signature field of an open document. Offline. */
export async function readDigitalSignatures(doc: DocumentHandle): Promise<DigitalSignature[]> {
  if (!doc.signatures) return []; // an engine without signature support
  const [snapshot, form, pageList] = await Promise.all([doc.signatures.list(), doc.forms.list(), doc.pages.list()]);
  const cms = new Map<number, CmsFacts>();
  for (const signature of snapshot.signatures) {
    if (!signature.signed || signature.kind !== 'signature') continue;
    try {
      const parsed = parseDetachedCms(await doc.signatures.getContents(signature.field));
      cms.set(signature.index, {
        commonName: certificateCommonName(parsed.signerCertificate),
        signingTime: parsed.signingTime,
      });
    } catch {
      // A CMS we can't read still is a signature: the row keeps what the dictionary says.
    }
  }
  return describeSignatures({ snapshot, widgets: form.widgets, pages: pageList.pages, cms });
}

/** `checkIntegrity`: core-signature's validation without trust anchors, by signature id. */
export async function readSignatureIntegrity(doc: DocumentHandle): Promise<Record<string, DigitalSignatureIntegrity>> {
  if (!doc.signatures) return {};
  const verdicts = await validateSignatures(doc, { trust: null, revocation: null });
  const out: Record<string, DigitalSignatureIntegrity> = {};
  for (const verdict of verdicts) {
    if (!verdict.signature.signed) continue;
    const later = verdict.modifications.laterRevisions;
    out[idOf(verdict.signature)] = {
      integrity: verdict.integrity,
      cryptography: verdict.cryptography,
      modifiedAfterSigning:
        later !== undefined ? later > 0 : verdict.modifications.verdict === 'indeterminate' ? null : false,
      modifications: verdict.modifications.verdict,
      modificationsDetail: verdict.modifications.detail ?? null,
    };
  }
  return out;
}

// ── the plugin: the reads above, kept fresh per document ────────────────────────────────────

export interface DigitalSignaturesCapability {
  /** Every signature field; empty until loaded. Reference-stable until it changes. */
  getSignatures(): readonly DigitalSignature[];
  getStatus(): ResourceStatus;
  ensureLoaded(): Promise<void>;
  /** `checkIntegrity` results by signature id; null until asked and loaded. */
  getIntegrity(): Readonly<Record<string, DigitalSignatureIntegrity>> | null;
  getIntegrityStatus(): ResourceStatus;
  ensureIntegrity(): Promise<void>;
  refresh(): Promise<void>;
}

export const DigitalSignaturesToken = createCapabilityToken<DigitalSignaturesCapability>('digital-signatures', {
  hint: "add digitalSignaturesPlugin() from '@/lib/bm-pdf-view/digital-signatures' to your plugins list",
  promises: { ensureLoaded: true, ensureIntegrity: true, refresh: true },
});

const EMPTY: readonly DigitalSignature[] = Object.freeze([]);

/** What changes the rows: signing, a new saved version, signature fields or pages coming and going. */
const changesSignatures = (event: DocumentEvent) =>
  event.type === 'signatures.completed' ||
  event.type === 'document.versioned' ||
  event.type.startsWith('forms.') ||
  event.type.startsWith('pages.');

/**
 * The digital-signatures plugin (document-scoped, no settings). Reads nothing until a component
 * asks (`usePdfDigitalSignatures()`), then keeps the list fresh off the document's events.
 */
export const digitalSignaturesPlugin = () =>
  definePlugin({
    id: 'digital-signatures',
    token: DigitalSignaturesToken,
    scope: 'document',
    create: (ctx: PluginContext<void>) => {
      const signatures = ctx.mirror<readonly DigitalSignature[]>({
        name: 'signatures',
        onDemand: true,
        initial: () => EMPTY,
        load: async (doc) => ({ value: await readDigitalSignatures(doc) }),
        fold: (value, event) => (changesSignatures(event) ? reload() : value),
      });
      const integrity = ctx.mirror<Readonly<Record<string, DigitalSignatureIntegrity>> | null>({
        name: 'integrity',
        onDemand: true,
        initial: () => null,
        load: async (doc) => ({ value: await readSignatureIntegrity(doc) }),
        fold: (value, event) =>
          event.type === 'signatures.completed' || event.type === 'document.versioned' ? reload() : value,
      });
      const api: DigitalSignaturesCapability = {
        getSignatures: signatures.get,
        getStatus: signatures.getStatus,
        ensureLoaded: signatures.ensureLoaded,
        getIntegrity: integrity.get,
        getIntegrityStatus: integrity.getStatus,
        ensureIntegrity: integrity.ensureLoaded,
        refresh: () => Promise.all([signatures.refresh(), integrity.getStatus() === 'idle' ? null : integrity.refresh()]).then(() => {}),
      };
      return { api };
    },
  });

// ── formatting helpers the UI items share ───────────────────────────────────────────────────

/** A signing time for people: the locale's date and time, or the raw text when it isn't a date. */
export function formatSignedAt(value: string | null, locale?: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
}
