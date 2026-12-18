/**
 * The attached-link lens — the conversation-plane pattern applied to link
 * children. The substrate keeps every `/RT /Group` link child as a
 * first-class `ModelAnnotation`; these pure derivations present them as the parent's
 * `link` property. One source of truth (the children), so a remote
 * create/retarget/delete is an ordinary substrate upsert/remove and every
 * read converges through here — no folded copy on the parent, no join-key
 * ledger, no reconciliation rules between the two.
 *
 * Callers memoize by model identity where it matters (nav items, selection
 * props); these scans stay O(order) and allocation-light.
 */
import type { PdfLinkTarget } from '@bm-pdf-view/engine-core/runtime';

import { isAttachedLink } from './plane';
import { groupOf } from './record';
import type { ModelAnnotation, Id, Model } from './types';

/** Every attached link child of `parentId`, in z-order (multi-segment
 *  markup parents carry several children with one shared target). */
export function linkChildrenOf(model: Model, parentId: Id): ModelAnnotation[] {
  return [...(linkChildren(model).get(parentId) ?? [])];
}

/** Each parent's attached link children in `order`, read once per order and records. */
const childrenOf = new WeakMap<
  readonly Id[],
  { byId: Model['byId']; length: number; byParent: Map<Id, ModelAnnotation[]> }
>();

/** The attached links by the parent they answer: deleting many reads the model once, not once each. */
function linkChildren(model: Model): ReadonlyMap<Id, readonly ModelAnnotation[]> {
  let cached = childrenOf.get(model.order);
  if (!cached || cached.byId !== model.byId || cached.length !== model.order.length) {
    const byParent = new Map<Id, ModelAnnotation[]>();
    for (const id of model.order) {
      const record = model.byId[id];
      if (!record || !isAttachedLink(record)) continue;
      const parent = groupOf(record.annotation);
      if (parent === undefined) continue;
      const list = byParent.get(parent);
      if (list) list.push(record);
      else byParent.set(parent, [record]);
    }
    cached = { byId: model.byId, length: model.order.length, byParent };
    childrenOf.set(model.order, cached);
  }
  return cached.byParent;
}

/** The parent's link target, derived from its first attached child — the
 *  read side of the `syncLink` reconciler. Null when no child exists. */
export function linkOf(model: Model, parentId: Id): PdfLinkTarget | null {
  const child = linkChildrenOf(model, parentId)[0]?.annotation;
  return child?.subtype === 'link' ? (child.target ?? null) : null;
}
