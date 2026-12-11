/**
 * The logic behind `use-pdf-digital-signatures` (registry/ui/lib/bm-pdf-view/digital-signatures.ts)
 * against the committed fixtures, through the real PDFium engine and the real kernel: what the
 * hook lists, and what `checkIntegrity` adds. The React parts are checked end to end in a
 * browser (see registry/test/e2e).
 */
import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createKernel, type Kernel } from 'bm-pdf-view/core';
import { createLocalEngine } from 'bm-pdf-view/engine';
import type { Engine, FormSnapshot, PageListSnapshot, SignatureSnapshot } from 'bm-pdf-view/engine-core';

import {
  describeSignatures,
  digitalSignaturesPlugin,
  DigitalSignaturesToken,
  readDigitalSignatures,
  readSignatureIntegrity,
  type DigitalSignature,
} from '@/lib/bm-pdf-view/digital-signatures';

const fixture = async (name: string) =>
  new Uint8Array(await readFile(new URL(`./fixtures/signatures/${name}.pdf`, import.meta.url)));

let engine: Engine;
beforeAll(() => {
  engine = createLocalEngine({ runtime: { prefer: 'wasm' } });
});
afterAll(async () => {
  await engine.destroy();
});

async function withDoc<T>(name: string, read: (doc: Awaited<ReturnType<Engine['open']>>) => Promise<T>): Promise<T> {
  const doc = await engine.open({ kind: 'bytes', id: `${name}-${Math.random()}`, bytes: await fixture(name) });
  try {
    return await read(doc);
  } finally {
    await doc.close();
  }
}

describe('readDigitalSignatures over the fixtures', () => {
  test('(a) a visible signed signature: page, rect, signer, time, reason, location', async () => {
    const [signature, ...rest] = await withDoc('a-visible-signed', readDigitalSignatures);
    expect(rest).toEqual([]);
    expect(signature).toMatchObject({
      fieldName: 'ApproverSignature',
      pageIndex: 0,
      visible: true,
      signed: true,
      kind: 'signature',
      signerName: 'Nguyễn Văn An', // the dictionary's /Name wins over the certificate
      certificateName: 'Nguyen Van An (test signer)',
      signedAt: '2026-03-14T09:30:00Z',
      reason: 'Approved / Phê duyệt',
      location: 'Hà Nội',
      subFilter: 'adbe.pkcs7.detached',
      coversWholeDocument: true,
      revisionsAfter: 0,
    });
    // PDF [330 420 540 490] on a 792 pt page, measured from the top-left.
    expect(signature.rect).toEqual({ x: 330, y: 302, width: 210, height: 70 });
  });

  test('(b) an invisible signed signature: no area, the name from the certificate', async () => {
    const [signature] = await withDoc('b-invisible-signed', readDigitalSignatures);
    expect(signature).toMatchObject({
      signed: true,
      visible: false,
      pageIndex: 0,
      signerName: 'Nguyen Van An (test signer)',
      reason: null,
      subFilter: 'ETSI.CAdES.detached',
      coversWholeDocument: true,
    });
    expect(signature.rect?.width).toBe(0);
    expect(signature.signedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  test('(c) only a picture of a signature: nothing', async () => {
    expect(await withDoc('c-image-only', readDigitalSignatures)).toEqual([]);
  });

  test('(d) a picture and a real signature: only the real one', async () => {
    const list = await withDoc('d-image-and-signed', readDigitalSignatures);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ signed: true, visible: true, rect: { x: 330, y: 302, width: 210, height: 70 } });
  });

  test('(e) an empty signature field: listed, not signed', async () => {
    const [field] = await withDoc('e-unsigned-field', readDigitalSignatures);
    expect(field).toMatchObject({
      signed: false,
      visible: true,
      signerName: null,
      signedAt: null,
      subFilter: null,
      coversWholeDocument: null,
    });
  });

  test('(f) signed, then updated: no longer covers the whole document', async () => {
    const [signature] = await withDoc('f-modified-after', readDigitalSignatures);
    expect(signature).toMatchObject({ signed: true, coversWholeDocument: false, revisionsAfter: 1 });
  });
});

describe('checkIntegrity (offline, no trust anchors)', () => {
  test('an untouched signature: intact, not modified', async () => {
    const integrity = await withDoc('a-visible-signed', readSignatureIntegrity);
    expect(Object.values(integrity)).toEqual([
      expect.objectContaining({ integrity: 'valid', cryptography: 'valid', modifiedAfterSigning: false, modifications: 'unchanged' }),
    ]);
  });

  test('a signature followed by an incremental update: intact, but modified after signing', async () => {
    const integrity = await withDoc('f-modified-after', readSignatureIntegrity);
    expect(Object.values(integrity)).toEqual([
      expect.objectContaining({ integrity: 'valid', modifiedAfterSigning: true, modifications: 'permitted' }),
    ]);
  });

  test('bytes changed inside the signed range: integrity invalid', async () => {
    const bytes = await fixture('a-visible-signed');
    // Change one letter of the page text, which the signature covers.
    const text = Buffer.from(bytes).toString('latin1');
    const at = text.indexOf('Fixture');
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(1000); // in the first revision, which the signature seals
    const tampered = new Uint8Array(bytes);
    tampered[at] = 'f'.charCodeAt(0);
    const doc = await engine.open({ kind: 'bytes', id: 'tampered', bytes: tampered });
    try {
      const integrity = await readSignatureIntegrity(doc);
      expect(Object.values(integrity)[0]?.integrity).toBe('invalid');
    } finally {
      await doc.close();
    }
  });

  test('nothing to check without signatures', async () => {
    expect(await withDoc('c-image-only', readSignatureIntegrity)).toEqual({});
    expect(await withDoc('e-unsigned-field', readSignatureIntegrity)).toEqual({});
  });
});

describe('describeSignatures (pure)', () => {
  const pages = [{ index: 0, ref: { kind: 'objectNumber', objectNumber: 3 } }] as unknown as PageListSnapshot['pages'];
  const widget = (over: Record<string, unknown>) =>
    ({
      ref: { kind: 'objectNumber', page: { kind: 'objectNumber', objectNumber: 3 }, objectNumber: 7 },
      page: { kind: 'objectNumber', objectNumber: 3 },
      rect: { x: 10, y: 10, width: 100, height: 40 },
      hidden: false,
      noView: false,
      invisible: false,
      ...over,
    }) as unknown as FormSnapshot['widgets'][number];
  const snapshot = (signed: boolean): SignatureSnapshot =>
    ({
      chainValid: true,
      revisions: [{ index: 0 }, { index: 1 }],
      signatures: [
        {
          index: 0,
          field: { kind: 'objectNumber', objectNumber: 7 },
          fieldName: 'sig',
          widget: { objectNumber: 7, page: { kind: 'objectNumber', objectNumber: 3 }, ref: null },
          signed,
          kind: 'signature',
          subFilter: signed ? 'ETSI.CAdES.detached' : null,
          coverage: signed ? 'whole-revision' : null,
          revisionIndex: signed ? 1 : null,
          signer: { name: null, reason: null, location: null, contactInfo: null, signedAt: null },
          catalogCertification: false,
        },
      ],
    }) as unknown as SignatureSnapshot;

  const one = (input: Partial<Parameters<typeof describeSignatures>[0]>): DigitalSignature =>
    describeSignatures({ snapshot: snapshot(true), widgets: [widget({})], pages, ...input })[0]!;

  test('a hidden or no-view widget is not visible', () => {
    expect(one({}).visible).toBe(true);
    expect(one({ widgets: [widget({ hidden: true })] }).visible).toBe(false);
    expect(one({ widgets: [widget({ noView: true })] }).visible).toBe(false);
  });

  test('without a widget row: no rect, not visible, page from the field', () => {
    expect(one({ widgets: [] })).toMatchObject({ rect: null, visible: false, pageIndex: 0 });
  });

  test('the CMS fills in a missing /Name and /M', () => {
    const cms = new Map([[0, { commonName: 'CN from cert', signingTime: '2026-01-02T03:04:05.000Z' }]]);
    expect(one({ cms })).toMatchObject({ signerName: 'CN from cert', signedAt: '2026-01-02T03:04:05.000Z' });
  });

  test('a broken cross-reference chain: coverage unknown', () => {
    const broken = { ...snapshot(true), chainValid: false, revisions: [] } as SignatureSnapshot;
    expect(one({ snapshot: broken })).toMatchObject({ coversWholeDocument: false, revisionsAfter: null });
  });
});

describe('digitalSignaturesPlugin through the kernel (what the hook reads)', () => {
  let kernel: Kernel;
  beforeAll(() => {
    kernel = createKernel({ engine, plugins: [digitalSignaturesPlugin()] });
  });
  afterAll(async () => {
    await kernel.destroy();
  });

  test('loads on demand, then lists the signatures and the integrity', async () => {
    await kernel.documents.open({ kind: 'bytes', id: 'plugin-f', bytes: await fixture('f-modified-after') });
    const capability = kernel.capability(DigitalSignaturesToken);
    expect(capability.getStatus()).toBe('idle');
    expect(capability.getSignatures()).toEqual([]);
    await capability.ensureLoaded();
    expect(capability.getStatus()).toBe('ready');
    const [signature] = capability.getSignatures();
    expect(signature).toMatchObject({ signed: true, visible: true, pageIndex: 0 });
    expect(capability.getIntegrity()).toBeNull();
    await capability.ensureIntegrity();
    expect(capability.getIntegrity()?.[signature!.id]).toMatchObject({ modifiedAfterSigning: true });
  });

  test('a document without signatures is ready with an empty list', async () => {
    const { document } = await kernel.documents.open({ kind: 'bytes', id: 'plugin-c', bytes: await fixture('c-image-only') });
    const capability = kernel.capability(DigitalSignaturesToken, document.id);
    await capability.ensureLoaded();
    expect(capability.getStatus()).toBe('ready');
    expect(capability.getSignatures()).toEqual([]);
  });
});
