/**
 * RenderLayer — the React view of @bm-pdf-view/plugin-render. The page raster
 * is one concern with two planes:
 *
 *   - the base plane: a whole-page <canvas> at the plugin's resolved render
 *     points — the exact settled demand capped at the pixel budget on a
 *     continuous (local) engine, the advertised ladder on a lattice (cloud)
 *     deployment. Always present; the instant backdrop.
 *   - the tile plane: the plugin's retention-safe paint plan above it,
 *     engaging by demand arithmetic when the view wants more pixels than
 *     the base may spend. A thumbnail-sized demand engages nothing — the
 *     arithmetic is the configuration.
 *
 * The layer is a dumb painter, deliberately thin: plain <canvas>es that draw
 * the engine's decoded bitmaps (or decode encoded pictures off the main
 * thread), bound through the shared browser adapter, with painted/unpainted reports around their
 * visible lifetime. Every decision — strategy ∧ policy conformance, want
 * sets, level settling, retention, release — is plugin-render's; anything
 * mid-gesture simply CSS-scales until the plugin hands down new pixels.
 * Two paint-side rules keep zooms cheap: a page that already shows a picture
 * asks for one at a new scale only once the scale has held still for 150 ms
 * (the tiles' settle), and a page with nothing to show yet draws, stretched,
 * a picture the plugin keeps of it at another size (or its thumbnail) while
 * its own renders.
 */

// One-line-per-feature: registration travels with the UI.
export * from '@bm-pdf-view/plugin-render';
// The snapshot's commands, made with the browser's clipboard and file download.
export { renderCommands } from './command-lists';
import * as React from 'react';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
// The layer is a host of the render plugin: it paints conformed sources and
// drives a view's tile demand. The host lens is the same runtime token.
import { RenderToken } from '@bm-pdf-view/plugin-render/contract/host';
import type {
  OpenPictureReport,
  PageViewDemand,
  TilePaintSource,
} from '@bm-pdf-view/plugin-render/contract/host';
import { RenderToken as RenderPublicToken } from '@bm-pdf-view/plugin-render';
import type {
  PaintedPicture,
  PicturePainter,
  PictureState,
  RenderCapability,
  Snapshot,
} from '@bm-pdf-view/plugin-render';
import type { EventHook } from '@bm-pdf-view/core';
import {
  afterPresented,
  bindPaintedCanvas,
  bitmapRendererOf,
  presentBitmap,
  type CanvasImageSource,
  type PictureBitmap,
  pageLayersOf,
  pictureBitmap,
  partsDrawnTwice,
  pictureLayerOptionsOf,
  rectInPixels,
  SNAPSHOT_BOX_DASH,
  snapshotBoxPaint,
  type PicturePartProps,
} from '@bm-pdf-view/web';
import { Anchored, type AnchoredPlacement } from './anchored';
import { devWarn } from './dev';
import { usePaintedParts } from './page-layers';
import { providePrefetcher } from './prefetch';
import {
  useCapability,
  useCapabilityEvent,
  useOptionalSelector,
  usePage,
  useSelector,
  useViewerSettings,
} from './runtime';
import { settingsHook } from './state';

/** The render capability (renderPage / renderThumbnail / invalidation / settings) for app code. */
export function useRender(): RenderCapability {
  return useCapability(RenderPublicToken);
}

/** The render settings (`fullPage`, `tiles`, `format`, …), with or without a document. Takes a selector. */
export const useRenderSettings = settingsHook(RenderPublicToken);

/** Subscribe to one render event for the mounted lifetime: `useRenderEvent((render) => render.onInvalidated, handler)`. */
export function useRenderEvent<T>(
  select: (render: RenderCapability) => EventHook<T>,
  handler: (event: T) => void,
): void {
  useCapabilityEvent(RenderPublicToken, select, handler);
}

const NO_PICTURE: PictureState = Object.freeze({ status: 'idle', slow: false });

/**
 * Whether the picture of the page this component is drawn on is on screen in its view:
 * `{ status, slow }`. `status` is `'loading'` until it is, and `slow` turns on once it waited
 * `slowAfterMs` (400 ms): the moment to show a loading indicator. Use it in a layer of the page.
 */
export function usePictureState(): PictureState {
  const page = usePage();
  return useOptionalSelector(
    RenderPublicToken,
    (render) => render.getPictureState(page.ref, page.view),
    NO_PICTURE,
  );
}

export interface RenderLayerProps {
  /**
   * Draw the annotations into the page's picture (`true`) or leave them out
   * (`false`). Left unset, the picture leaves them to an `<AnnotationLayer>`
   * on the page, and otherwise draws them when the user may read them.
   */
  annotations?: boolean;
  /** The same for the form fields, which a `<FormLayer>` paints. */
  formFields?: boolean;
  /**
   * Mount the tile plane (default true). Whether it spends anything is
   * demand arithmetic — leave it on; pass false only for a lens that must
   * never tile even under deep zoom.
   */
  tiles?: boolean;
  /**
   * Draw the page's thumbnail instead: one small picture of the whole page,
   * without tiles, which needs only `doc.render.thumbnail` (a strip of
   * thumbnails, a page picker).
   */
  thumbnail?: boolean;
}

let warnedTileSize = false;

/** The abort reason of a picture its page no longer wants: made once (a fresh `abort()` builds a DOMException each time). */
const PICTURE_LEFT = new DOMException('the page no longer shows this picture', 'AbortError');
/** How long a page's scale holds still before its picture is asked for again (the tiles' settle). */
const ZOOM_SETTLE_MS = 150;

export function RenderLayer(props: RenderLayerProps = {}) {
  const page = usePage();
  // Another plugin may paint this view's pictures (`handOverPictures`): the layer lends it its box.
  const painter = useSelector(RenderToken, (render) => render.getPicturePainter());
  if (painter?.paints(page.view)) {
    return <PainterBox painter={painter as PicturePainter<HTMLElement>} />;
  }
  return <RasterLayer {...props} />;
}

/**
 * The page's box, lent to the plugin that paints its picture: it paints into it once, follows the
 * page as it changes, and takes the picture away when the page goes or the painter is given back.
 */
function PainterBox({ painter }: { painter: PicturePainter<HTMLElement> }) {
  const page = usePage();
  const host = useRef<HTMLDivElement>(null);
  const render = useCapability(RenderToken);
  const painted = useRef<{ picture: PaintedPicture; page: typeof page } | null>(null);
  useLayoutEffect(() => {
    // The page is loading until the painter reports its picture on screen.
    const report = render.reportPicture(page.view, page.ref);
    painted.current = { picture: painter.paint(host.current!, page, report), page };
    return () => {
      painted.current?.picture.destroy();
      painted.current = null;
      report.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new page context is an
    // update of the same picture, below; only another painter or page paints anew.
  }, [render, painter, page.ref]);
  useLayoutEffect(() => {
    const current = painted.current;
    if (!current || current.page === page) return;
    current.page = page;
    current.picture.update(page);
  }, [page]);
  return (
    <div
      ref={host}
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
      }}
    />
  );
}

/** The render plugin's own picture: the base plane and the tiles. */
function RasterLayer({
  annotations,
  formFields,
  tiles = true,
  thumbnail = false,
}: RenderLayerProps) {
  const page = usePage();
  const render = useCapability(RenderToken);
  // The same object until a setting it reads changes, so a settings change re-renders the layer.
  const settings = useSelector(RenderToken, (render) => render.getPaintSettings());
  const ref = useRef<HTMLCanvasElement>(null);
  const report = useRef<OpenPictureReport | null>(null);
  /** Called when a picture is drawn: the open report waits for the next one, not what the canvas holds. */
  const onDrawn = useRef<(() => void) | null>(null);
  const parts: PicturePartProps = { annotations, formFields };
  const painted = usePaintedParts(page.ref);
  const may = useSelector(RenderToken, (render) => render.getLayerRights());
  const layers = pictureLayerOptionsOf(painted, parts, may);
  if (partsDrawnTwice(painted, parts).length > 0) {
    devWarn(
      'render-layer-draws-what-a-layer-paints',
      '<RenderLayer annotations> or <RenderLayer formFields> draws what an <AnnotationLayer> or a ' +
        '<FormLayer> on the page paints too, so it shows twice. Leave the prop out: the picture ' +
        'leaves out what a layer paints.',
    );
  }

  // One dependency: the raster's canonical identity — conformed width +
  // the parts it draws + epoch. Under a lattice it moves only at rung
  // crossings; under exact mode it tracks the demand and is constant above
  // the budget — so the deep-zoom backdrop never refetches, and the sub-
  // budget range refetches once per settled demand.
  // A thumbnail asks for one; anything else leaves the option out, as the plugin's default.
  const asked = thumbnail ? ({ thumbnail: true } as const) : {};
  const sourceKey = useSelector(RenderToken, (render) =>
    render.getSourceKey(page.ref, { scale: page.transform.renderScale, ...asked, ...layers }),
  );

  // The page is loading in this view until the base picture is on screen; the tiles only sharpen.
  useLayoutEffect(() => {
    const opened = render.reportPicture(page.view, page.ref);
    report.current = opened;
    let stop: (() => void) | undefined;
    // Drawn below once its picture arrives; it says so after a frame presented it.
    const drawn = () => {
      onDrawn.current = null;
      stop = afterPresented(() => opened.shown());
    };
    onDrawn.current = drawn;
    return () => {
      stop?.();
      opened.close();
      if (report.current === opened) report.current = null;
      if (onDrawn.current === drawn) onDrawn.current = null;
    };
  }, [render, page.view, page.ref]);

  // Render-ahead (see ./prefetch): this view's Stage asks for the next pages'
  // pictures exactly as this layer asks for its own, so a page scrolling in
  // finds its picture in the raster store. Thumbnails keep their own pictures.
  const prefetchLayers = useRef(layers);
  prefetchLayers.current = layers;
  useEffect(() => {
    if (thumbnail) return;
    return providePrefetcher(page.documentId, page.view, (pageRef, scale, signal) => {
      render
        .renderSource(pageRef, { scale, ...prefetchLayers.current, view: page.view, signal })
        .catch(() => {});
    });
  }, [render, page.documentId, page.view, thumbnail]);

  // The scale of the picture the canvas shows (null: none yet, or a placeholder).
  const drawnScale = useRef<number | null>(null);
  useEffect(() => {
    // A layer that paints part of the page arrived in this commit, after this
    // render read the page's layers: the render it causes fetches instead.
    if (pageLayersOf(page.ref).painted() !== painted) return;
    const controller = new AbortController();
    const scale = page.transform.renderScale;
    const shown = ref.current;
    // Nothing on the canvas yet: show a picture of the page kept at another
    // size (or its thumbnail), stretched, while this one renders.
    if (shown && shown.dataset.painted === 'false' && !thumbnail) {
      const kept = render.peekPlaceholder(page.ref, { scale, ...layers }) as CanvasImageSource | null;
      const bitmap = kept?.source?.kind === 'bitmap' ? kept.source.bitmap : undefined;
      if (bitmap && bitmap.width > 0) {
        const show = (picture: PictureBitmap) => {
          let taken = false;
          try {
            // Only while nothing better came meanwhile.
            if (!controller.signal.aborted && shown.dataset.painted === 'false') {
              taken = presentBitmap(shown, picture);
              shown.dataset.painted = 'placeholder';
            }
          } finally {
            if (picture.owned && !taken) picture.bitmap.close();
          }
        };
        try {
          if (bitmapRendererOf(shown)) {
            // The renderer takes the bitmap it shows: give it a copy of the kept one.
            createImageBitmap(bitmap).then(
              (copy) => show({ bitmap: copy, owned: true }),
              () => {},
            );
          } else {
            show({ bitmap, owned: false });
          }
        } catch {
          // Closed meanwhile (evicted): the page shows nothing until its own picture.
        }
      }
    }
    // A zoom in motion: the canvas shows the page at another scale, which CSS
    // stretches to the new size, and asking for a picture at every step would
    // render pictures nobody keeps. Ask once the scale holds still.
    // A host that hands a new scale only once its zoom rests (a Stage) has waited already.
    const zooming =
      page.getViewDemand?.().settled !== true &&
      shown?.dataset.painted === 'true' &&
      drawnScale.current !== null &&
      drawnScale.current !== scale;
    const fetchPicture = async () => {
      try {
        // The capability conforms this to the resolved render points and
        // collapses same-key asks in its raster store. A stale-closure scale
        // is harmless by construction: any scale mapping to this key
        // produces this key's canonical request.
        const image = await render.renderSource(page.ref, {
          scale: page.transform.renderScale,
          ...asked,
          ...layers,
          view: page.view,
          signal: controller.signal,
        });
        // Decoded already (the 'bitmap' format: made in the engine's worker),
        // or decoded off the main thread from its bytes. The canvas keeps the
        // old picture until the new one is drawn over it, in one task.
        // A canvas with a bitmap renderer takes the bitmap it shows (no copy
        // at the next commit): it gets its own copy of a shared one.
        const canvas = ref.current;
        const picture = await pictureBitmap(image, controller.signal, {
          copy: canvas !== null && bitmapRendererOf(canvas) !== null,
        });
        let taken = false;
        try {
          if (controller.signal.aborted || !canvas) return;
          taken = presentBitmap(canvas, picture);
          canvas.dataset.painted = 'true';
          drawnScale.current = scale;
          onDrawn.current?.();
        } finally {
          if (picture.owned && !taken) picture.bitmap.close();
        }
      } catch (error) {
        // Aborted (camera moved / unmounted), or the render failed: the page can't show.
        if (!controller.signal.aborted) report.current?.failed(error);
      }
    };
    const settle = zooming ? setTimeout(() => void fetchPicture(), ZOOM_SETTLE_MS) : null;
    if (!zooming) void fetchPicture();
    return () => {
      if (settle !== null) clearTimeout(settle);
      controller.abort(PICTURE_LEFT);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sourceKey is the
    // render identity; scale/parts/epoch are folded into it upstream. `painted`
    // runs the fetch skipped above even when the key comes out the same.
  }, [render, page.ref, sourceKey, painted]);

  return (
    <>
      <canvas
        ref={ref}
        // No size until the first picture is drawn: an empty canvas shows nothing.
        width={0}
        height={0}
        data-painted="false"
        aria-hidden
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
        }}
      />
      {tiles && !thumbnail && settings.tiles ? <TilePlane parts={parts} /> : null}
    </>
  );
}

/**
 * The sharp plane above the base — the plugin's retention-safe paint plan
 * as keyed <canvas>es. Each tile reports painted after its first presentation
 * opportunity (and its inverse on unmount), so retained coarser generations
 * release only when their replacement is truly compositable.
 *
 * Tiles are placed in view (CSS px) space directly — never in page points
 * under a scaled container. Blink quantizes layout lengths to 1/64 CSS px
 * before transforms apply, so a pt-space rect under a ×25 zoom transform
 * turns that harmless 1/64 into ±0.4px+ of per-tile misplacement — visible
 * seams and per-zoom-step letter shifts that grow with depth. In view
 * space the same quantization is a fixed ~1/64 CSS px at every zoom.
 */
function TilePlane({ parts }: { parts: PicturePartProps }) {
  const page = usePage();
  const render = useCapability(RenderToken);
  // Demand: the host's live camera view (Stage) or whole-page (PageView).
  // Level settling lives in the plugin (its settle gate), pan stays live.
  const demand: PageViewDemand = page.getViewDemand?.() ?? {
    desiredDeviceWidth: page.transform.deviceWidth,
  };
  // This view's tile surface: state is per view × page, so a thumbnail
  // rail's never-engaging demand cannot disturb the main lens's plan (shared
  // state made the main view lose its tiles whenever a rail opened). The
  // handle is reference-stable per view and reference-counted — one
  // `destroy` per `createViewDemand`.
  const view = useMemo(() => render.createViewDemand(page.view), [render, page.view]);
  useEffect(() => () => view.destroy(), [view]);
  // Demand in, plan out: setting the demand is the one call that schedules
  // fetches (and re-plans); the read below is pure. Layout-timed so a camera
  // move re-plans before the browser paints this commit. The page's layers
  // are read now, not at render: one mounted in this commit has said what it
  // paints by the time layout effects run.
  useLayoutEffect(() => {
    const painted = pageLayersOf(page.ref).painted();
    const layers = pictureLayerOptionsOf(painted, parts, render.getLayerRights());
    view.setDemand(page.ref, demand, layers);
  });
  const plan = useSelector(RenderToken, () => view.getPlan(page.ref));
  // View unmounted its plane: stop in-flight fetches; resolved bytes stay cached.
  useEffect(() => () => view.release(page.ref), [view, page.ref]);
  if (plan.paint.length === 0) return null;
  const transform = page.transform;
  const viewScale = transform.viewScale;
  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: transform.contentWidth,
        height: transform.contentHeight,
        pointerEvents: 'none',
        // Stacking contract: tile canvases carry zIndex ranks (coarse under
        // fine) that exist only while generations are mixed — mid-zoom. This
        // container must be a stacking context so those ranks stay internal;
        // without it they join the Stage's context and paint above every
        // z-auto sibling (annotations, page chrome, menus) exactly while
        // zooming. The old scaled container created one implicitly via its
        // transform; `isolation` is the explicit, no-side-effect way.
        isolation: 'isolate',
      }}
    >
      {plan.paint.map((source) => (
        <TileImg
          key={source.key}
          source={source}
          view={{
            x: source.rect.x * viewScale,
            y: source.rect.y * viewScale,
            width: source.rect.width * viewScale,
            height: source.rect.height * viewScale,
          }}
          onPainted={() => view.markPainted(page.ref, source.key)}
          onUnpainted={() => view.markUnpainted(page.ref, source.key)}
        />
      ))}
    </div>
  );
}

/** One tile: geometry plus the shared browser canvas binding. The binding
 *  hides the canvas until its picture is drawn, reports painted after its
 *  first presentation opportunity, and inverts that report when it leaves. */
function TileImg({
  source,
  view,
  onPainted,
  onUnpainted,
}: {
  source: TilePaintSource;
  /** Placement rect in view (CSS px) space. */
  view: { x: number; y: number; width: number; height: number };
  onPainted: () => void;
  onUnpainted: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    return bindPaintedCanvas(canvas, source.handle, {
      onPainted: () => {
        // A raster whose size disagrees with its rect would be silently
        // stretched into place — the stale-handle bug class.
        if (canvas.width > 0 && !warnedTileSize) {
          const expected = Math.round(source.rect.width * source.scale);
          if (Math.abs(canvas.width - expected) > 1) {
            warnedTileSize = true;
            console.warn(
              `[render] tile bitmap ${canvas.width}px wide does not match its rect ` +
                `(expected ~${expected}px) — stale raster identity? key=${source.key}`,
            );
          }
        }
        onPainted();
      },
      onUnpainted,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the handle is
    // the bitmap's identity; the report callbacks carry stable values.
  }, [source.handle]);
  return (
    <canvas
      ref={ref}
      width={0}
      height={0}
      aria-hidden
      style={{
        position: 'absolute',
        left: view.x,
        top: view.y,
        width: view.width,
        height: view.height,
        zIndex: source.z,
        pointerEvents: 'none',
      }}
    />
  );
}

/**
 * The snapshot the `snapshot` tool holds, or `null`: `{ page, rect, image }`, the same object while
 * it's held. Copy it with `copyImage(snapshot.image)`, in the click itself.
 */
export function useSnapshot(): Snapshot | null {
  return useOptionalSelector(RenderPublicToken, (render) => render.getSnapshot(), null);
}

export interface SnapshotMenuProps {
  children: React.ReactNode;
  /** Gap in screen px between the snapshot's box and the menu (default 8). */
  gap?: number;
  /** Where to place the menu around the box. Default 'bottom'. */
  placement?: AnchoredPlacement;
}

/**
 * Floats by the snapshot the `snapshot` tool holds, once it's taken: hidden
 * while the box is still dragged, it appears when the pointer lifts. Works
 * under `<Stage>` (mount in the overlay slot) and `<PageView>` alike, the
 * surface providing the projection. Compose the contents from
 * `useSnapshot()`, `copyImage` and `saveFile`.
 */
export function SnapshotMenu({ children, gap = 8, placement = 'bottom' }: SnapshotMenuProps) {
  const snapshot = useSnapshot();
  const anchor = useMemo(
    () => snapshot && { page: snapshot.page, bounds: snapshot.rect },
    [snapshot],
  );
  if (!anchor) return null;
  return (
    <Anchored anchor={anchor} placement={placement} gap={gap}>
      {children}
    </Anchored>
  );
}

/**
 * The `snapshot` tool's box on this page, while it's dragged and while it's
 * held: the plugin's box in page space, in the page layer's pixels. It only
 * draws; the tool's handler takes the pointer. Put it in each page, after the
 * other layers.
 */
export function SnapshotLayer() {
  const page = usePage();
  const box = useOptionalSelector(RenderToken, (render) => render.getSnapshotBox(page.ref), null);
  const colors = useRenderSettings((settings) => settings.snapshot.box);
  // Unset colors follow the viewer's accent, behind the `--epdf-accent` variable.
  const accent = useViewerSettings((settings) => settings.accent);
  if (!box) return null;
  const { left, top, width, height } = rectInPixels(box, page.transform);
  return (
    <svg
      aria-hidden
      width={width}
      height={height}
      style={{ position: 'absolute', left, top, overflow: 'visible', pointerEvents: 'none' }}
    >
      <rect
        width={width}
        height={height}
        strokeWidth={1}
        strokeDasharray={SNAPSHOT_BOX_DASH}
        // In `style`: an SVG attribute doesn't read var().
        style={snapshotBoxPaint(colors, accent)}
      />
    </svg>
  );
}
