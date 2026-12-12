// @vitest-environment happy-dom
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, waitFor } from '@testing-library/react';
import { toPageRef } from '@bm-pdf-view/core';
import type { AnyPlugin, CapabilityToken, DocumentHandle, Engine, PageRef } from '@bm-pdf-view/core';
import {
  RenderToken,
  type PicturePage,
  type PicturePainter,
  type PictureReport,
  type PictureState,
} from '@bm-pdf-view/plugin-render';
import type {
  RenderHostCapability,
  RenderSourceOptions,
  TilePaintPlan,
  ViewDemand,
} from '@bm-pdf-view/plugin-render/contract/host';
import type { StageHostCapability } from '@bm-pdf-view/plugin-stage/contract/host';
import { PageView } from '../src/page-view';
import { usePaintsPagePart } from '../src/page-layers';
import { RenderLayer, usePictureState } from '../src/render';
import { DocumentGate, usePage } from '../src/runtime';
import { Stage, StageToken, stagePlugin } from '../src/stage';
import { bytesInput, viewerWith } from './counter-plugin';

/**
 * The tile plane holds the view's handle while the renderer and the view are the same, holds its
 * page's claim on it while the page is the same, and only sends a new demand when the camera
 * moves, and binds a tile again only for a new picture. The same checks run on every adapter.
 */

/**
 * The layers draw on canvases: an encoded picture is decoded with
 * `createImageBitmap(blob)` and drawn with `drawImage`. Here a picture's blob
 * is named, the bitmap carries the name, and a canvas records the name of the
 * bitmap it drew last in `data-drew`.
 */
const blobNames = new WeakMap<Blob, string>();
const namedBlob = (name: string) => {
  const blob = new Blob([name]);
  blobNames.set(blob, name);
  return blob;
};
vi.stubGlobal('createImageBitmap', async (blob: Blob) => ({
  width: 200,
  height: 200,
  name: blobNames.get(blob),
  close() {},
}));
HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement) {
  return {
    globalCompositeOperation: 'source-over',
    drawImage: (bitmap: { name?: string }) => {
      this.dataset.drew = bitmap.name ?? '';
    },
  };
} as never;

/** A picture as the engine hands one out, encoded: its blob is named `name`. */
const picture = (name: string) => ({
  blob: vi.fn(() => ({ abortWith: () => Promise.resolve(namedBlob(name)) })),
  objectUrl: () => ({
    abortWith: () => Promise.resolve({ url: `blob:${name}`, revoke: () => {} }),
  }),
});

const tile = {
  key: 'tile-1',
  scale: 2,
  rect: { x: 0, y: 0, width: 100, height: 100 },
  z: 1,
  handle: picture('tile-1') as never,
};

const IDLE: PictureState = { status: 'idle', slow: false };

/** A render plugin whose view's handle records what the tile plane does with it. */
function fakeRender(options: { keyByScale?: boolean } = {}) {
  /** Every demand the plane sends: the page, how wide it wants it, and the parts it draws. */
  const demands: {
    page: number;
    width: number;
    visible?: string;
    settled?: boolean;
    parts?: object;
  }[] = [];
  /** The parts every whole-page picture is asked with. */
  const sources: object[] = [];
  /** The scale every whole-page picture is asked at. */
  const scales: number[] = [];
  /** What `peekPlaceholder` hands out. */
  let placeholder: object | null = null;
  const keep = (next: object | null) => {
    placeholder = next;
  };
  let plan: TilePaintPlan = { engaged: true, paint: [tile], fetching: [], stamp: 'one' };
  /** Plan again: the same tile, with the same picture, as a new object (as the plugin hands it). */
  const replan = () => {
    plan = { ...plan, paint: plan.paint.map((source) => ({ ...source })) };
  };
  const view: ViewDemand = {
    setDemand: (page, demand, parts) =>
      demands.push({
        page: page.objectNumber,
        width: demand.desiredDeviceWidth,
        visible: demand.visibleRect && JSON.stringify(demand.visibleRect),
        settled: demand.settled,
        parts,
      }),
    getPlan: () => plan, // the same plan until it changes, as the plugin's
    markPainted: () => {},
    markUnpainted: () => {},
    release: vi.fn(),
    destroy: vi.fn(),
  };
  const createViewDemand = vi.fn(() => view);
  const paint = { tiles: true };
  const rights = { annotations: true, formFields: true };
  let painter: PicturePainter | null = null;
  let notify = () => {};
  /** Every report a layer opened: on which page and view, and what it said. */
  const reports: {
    view: string;
    page: number;
    shown: number;
    failed: unknown[];
    closed: boolean;
  }[] = [];
  /** Make every whole-page render fail with this, or succeed again with `null`. */
  let failure: unknown = null;
  /** While set, whole-page renders wait for it. */
  let gate: Promise<void> | null = null;
  const holdRenders = () => {
    let open = () => {};
    gate = new Promise<void>((resolve) => (open = resolve));
    return () => {
      gate = null;
      open();
    };
  };
  const failWith = (error: unknown) => {
    failure = error;
  };
  /** The picture states the fake answers, by `view:page`. */
  const states = new Map<string, PictureState>();
  const setPictureState = (view: string, page: number, state: PictureState) => {
    states.set(`${view}:${page}`, state);
    notify();
  };
  /** Hand the pictures to a painter, as `handOverPictures` does; `null` gives them back. */
  const handOver = (next: PicturePainter | null) => {
    painter = next;
    notify();
  };
  const api = {
    getPicturePainter: () => painter,
    getPaintSettings: () => paint,
    getLayerRights: () => rights,
    getSourceKey: (page: PageRef, { scale }: RenderSourceOptions) =>
      options.keyByScale ? `page-${page.objectNumber}@${scale}` : `page-${page.objectNumber}`,
    peekPlaceholder: () => placeholder,
    renderSource: (
      page: PageRef,
      {
        scale,
        view: _view,
        signal: _signal,
        ...parts
      }: RenderSourceOptions & { signal?: AbortSignal },
    ) => {
      sources.push(parts);
      scales.push(scale);
      if (failure) return Promise.reject(failure);
      const image = picture(`page-${page.objectNumber}`);
      return gate ? gate.then(() => image) : Promise.resolve(image);
    },
    createViewDemand,
    reportPicture: (view: string, page: PageRef) => {
      const entry = {
        view,
        page: page.objectNumber,
        shown: 0,
        failed: [] as unknown[],
        closed: false,
      };
      reports.push(entry);
      return {
        shown: () => void (entry.shown += 1),
        failed: (error: unknown) => void entry.failed.push(error),
        close: () => void (entry.closed = true),
      };
    },
    getPictureState: (page: PageRef, view: string) =>
      states.get(`${view}:${page.objectNumber}`) ?? IDLE, // the same object while the same, as the plugin's
  } as unknown as RenderHostCapability;
  const plugin: AnyPlugin = {
    id: 'render',
    scope: 'document',
    token: RenderToken,
    create: (ctx) => {
      notify = () => ctx.notify();
      return { api };
    },
  };
  /** How often the tile's picture has been asked for: once per binding. */
  const pictureAsks = () =>
    (tile.handle as unknown as { blob: { mock: { calls: unknown[] } } }).blob.mock.calls.length;
  return {
    plugin,
    demands,
    sources,
    scales,
    keep,
    view,
    createViewDemand,
    replan,
    pictureAsks,
    handOver,
    reports,
    failWith,
    holdRenders,
    setPictureState,
  };
}

const box = { x: 0, y: 0, width: 600, height: 800 };
/** An engine whose documents have `pageCount` pages of 600 × 800 points. */
const engineWith = (pageCount: number) =>
  ({
    open: (input: { id?: string }) =>
      Promise.resolve({
        id: input.id ?? 'doc',
        events: { subscribe: () => () => {}, lastServerSequence: () => null },
        pages: {
          list: () =>
            Promise.resolve({
              pageCount,
              labels: [],
              pages: Array.from({ length: pageCount }, (_, index) => ({
                index,
                ref: toPageRef(index + 1),
                label: null,
                size: { width: 600, height: 800 },
                rotation: 0,
                userUnit: 1,
                boxes: { media: box, crop: box, bleed: box, trim: box, art: box },
                pdfCropBox: { left: 0, bottom: 0, right: 600, top: 800 },
              })),
            }),
        },
        security: { allows: () => true, allowsAnnotation: () => true },
        close: () => Promise.resolve(),
      } as unknown as DocumentHandle),
    destroy: () => Promise.resolve(),
  }) as unknown as Engine;

const tiles = () =>
  [...document.querySelectorAll('canvas')].filter((canvas) => canvas.style.zIndex !== '');

afterEach(cleanup);

describe('the tile plane', () => {
  it('follows a zoom and a scroll with new demands, keeping the page and the view', async () => {
    const render = fakeRender();
    const { kernel } = await viewerWith(
      [stagePlugin(), render.plugin],
      <DocumentGate>
        <Stage>{() => <RenderLayer />}</Stage>
      </DocumentGate>,
      engineWith(1),
    );
    await act(() => kernel.documents.open(bytesInput('a')));
    const stage = kernel.capability(StageToken as unknown as CapabilityToken<StageHostCapability>);
    act(() => stage.setViewportSize({ width: 800, height: 600 }));
    await waitFor(() => expect(tiles()).toHaveLength(1));
    const sent = render.demands.length;
    const before = render.demands.at(-1)!;

    act(() => stage.zoomTo(4));
    act(() => stage.scrollBy({ top: 600, behavior: 'instant' }));
    // While the zoom moves the layers hold their scale: nothing new is asked for.
    expect(stage.isCameraResting()).toBe(false);
    expect(render.demands.length).toBe(sent);
    // Once it rests, the plane asks for the new view, settled.
    await waitFor(() => expect(render.demands.length).toBeGreaterThan(sent));

    const after = render.demands.slice(sent);
    expect(after.at(-1)!.width).toBeGreaterThan(before.width); // the zoom asked for more pixels
    expect(after.at(-1)!.visible).not.toEqual(before.visible); // the scroll moved the visible part
    expect(after.at(-1)!.settled).toBe(true);
    expect(render.view.release).not.toHaveBeenCalled();
    expect(render.view.destroy).not.toHaveBeenCalled();
    expect(render.createViewDemand).toHaveBeenCalledTimes(1);
    expect(tiles()).toHaveLength(1);
  });

  it('binds a tile once while a re-plan keeps it (the same picture, a new plan object)', async () => {
    const render = fakeRender();
    const { kernel } = await viewerWith(
      [stagePlugin(), render.plugin],
      <DocumentGate>
        <Stage>{() => <RenderLayer />}</Stage>
      </DocumentGate>,
      engineWith(1),
    );
    await act(() => kernel.documents.open(bytesInput('a')));
    const stage = kernel.capability(StageToken as unknown as CapabilityToken<StageHostCapability>);
    act(() => stage.setViewportSize({ width: 800, height: 600 }));
    await waitFor(() => expect(tiles()).toHaveLength(1));
    const asked = render.pictureAsks();

    for (let step = 0; step < 3; step++) {
      render.replan();
      act(() => stage.scrollBy({ top: 40, behavior: 'instant' }));
    }

    expect(render.pictureAsks()).toBe(asked); // not bound again, so never hidden to reload
    expect(tiles()).toHaveLength(1);
  });

  it('in a page view given another page, lets go of the old page and plans the new one', async () => {
    const render = fakeRender();
    const shown = (page: number) => (
      <PageView page={page} width={300}>
        <RenderLayer />
      </PageView>
    );
    const { kernel, rerender } = await viewerWith([render.plugin], shown(0), engineWith(2));
    await act(() => kernel.documents.open(bytesInput('a')));
    await waitFor(() => expect(tiles()).toHaveLength(1));
    expect(render.demands.at(-1)!.page).toBe(1);

    act(() => rerender(shown(1)));

    expect(render.view.release).toHaveBeenCalledTimes(1);
    expect(render.view.release).toHaveBeenCalledWith(toPageRef(1));
    expect(render.demands.at(-1)!.page).toBe(2);
    expect(render.view.destroy).not.toHaveBeenCalled();
    expect(render.createViewDemand).toHaveBeenCalledTimes(1);
    expect(tiles()).toHaveLength(1);

    // When it goes, it lets go of the page it shows now, and of the view.
    act(() => rerender(null));
    expect(render.view.release).toHaveBeenLastCalledWith(toPageRef(2));
    expect(render.view.destroy).toHaveBeenCalledTimes(1);
  });
});

/** A painter that records what it's lent: the box and page it paints, its updates, its end. */
function recordingPainter(paints: (view: string) => boolean = () => true) {
  const painted: { host: HTMLElement; page: number; scale: number }[] = [];
  const updates: PicturePage[] = [];
  const destroyed = vi.fn();
  const painter: PicturePainter<HTMLElement> = {
    paints,
    paint: (host, page) => {
      painted.push({ host, page: page.ref.objectNumber, scale: page.transform.viewScale });
      return { update: (next) => updates.push(next), destroy: destroyed };
    },
  };
  return { painter: painter as PicturePainter, painted, updates, destroyed };
}

describe('a plugin that paints the pictures', () => {
  it('is lent the page box, follows the zoom, and never lets the raster be fetched', async () => {
    const render = fakeRender();
    const { kernel } = await viewerWith(
      [stagePlugin(), render.plugin],
      <DocumentGate>
        <Stage>{() => <RenderLayer />}</Stage>
      </DocumentGate>,
      engineWith(1),
    );
    await act(() => kernel.documents.open(bytesInput('a')));
    const recording = recordingPainter();
    act(() => render.handOver(recording.painter));
    const stage = kernel.capability(StageToken as unknown as CapabilityToken<StageHostCapability>);
    act(() => stage.setViewportSize({ width: 800, height: 600 }));
    await waitFor(() => expect(recording.painted).toHaveLength(1));

    expect(recording.painted[0]!.page).toBe(1);
    expect(recording.painted[0]!.host.isConnected).toBe(true);
    expect(document.querySelectorAll('canvas')).toHaveLength(0);
    expect(render.sources).toEqual([]);
    expect(render.createViewDemand).not.toHaveBeenCalled();

    const before = recording.updates.length;
    act(() => stage.zoomTo(2));
    await waitFor(() => expect(recording.updates.length).toBeGreaterThan(before));
    expect(recording.updates.at(-1)!.transform.viewScale).toBeGreaterThan(
      recording.painted[0]!.scale,
    );
    expect(recording.painted).toHaveLength(1); // the same picture, updated

    // Given back, the render plugin draws the page again.
    act(() => render.handOver(null));
    expect(recording.destroyed).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(render.sources.length).toBeGreaterThan(0));
  });

  it('leaves the views it doesn’t paint to the render plugin', async () => {
    const render = fakeRender();
    const recording = recordingPainter(() => false);
    const { kernel } = await viewerWith(
      [render.plugin],
      <PageView page={0} width={300}>
        <RenderLayer />
      </PageView>,
      engineWith(1),
    );
    await act(() => kernel.documents.open(bytesInput('a')));
    act(() => render.handOver(recording.painter));
    await waitFor(() => expect(render.sources.length).toBeGreaterThan(0));
    expect(recording.painted).toEqual([]);
  });
});

/** A layer that paints the page's annotations itself, as `<AnnotationLayer>` does. */
function AnnotationPainter() {
  usePaintsPagePart(usePage().ref, 'annotations');
  return null;
}

describe('the parts the page picture draws', () => {
  it('leaves out what a layer mounted alongside paints, from the first request, and draws the rest', async () => {
    const render = fakeRender();
    const { kernel } = await viewerWith(
      [stagePlugin(), render.plugin],
      <DocumentGate>
        <Stage>
          {() => (
            <>
              <RenderLayer />
              <AnnotationPainter />
            </>
          )}
        </Stage>
      </DocumentGate>,
      engineWith(1),
    );
    await act(() => kernel.documents.open(bytesInput('a')));
    const stage = kernel.capability(StageToken as unknown as CapabilityToken<StageHostCapability>);
    act(() => stage.setViewportSize({ width: 800, height: 600 }));
    await waitFor(() => expect(render.sources.length).toBeGreaterThan(0));

    const rest = { includeAnnotations: false, includeFormFields: true };
    expect(render.sources).toEqual(render.sources.map(() => rest));
    expect(render.demands.map((demand) => demand.parts)).toEqual(render.demands.map(() => rest));
  });

  it('lets the props decide', async () => {
    const render = fakeRender();
    const { kernel } = await viewerWith(
      [stagePlugin(), render.plugin],
      <DocumentGate>
        <Stage>
          {() => (
            <>
              <RenderLayer formFields={false} />
              <AnnotationPainter />
            </>
          )}
        </Stage>
      </DocumentGate>,
      engineWith(1),
    );
    await act(() => kernel.documents.open(bytesInput('a')));
    const stage = kernel.capability(StageToken as unknown as CapabilityToken<StageHostCapability>);
    act(() => stage.setViewportSize({ width: 800, height: 600 }));
    await waitFor(() => expect(render.sources.length).toBeGreaterThan(0));

    expect(render.sources.at(-1)).toEqual({ includeAnnotations: false, includeFormFields: false });
  });

  it('draws a part again once the layer that painted it goes', async () => {
    const render = fakeRender();
    const shown = (painter: boolean) => (
      <PageView page={0} width={300}>
        <RenderLayer />
        {painter ? <AnnotationPainter /> : null}
      </PageView>
    );
    const { kernel, rerender } = await viewerWith([render.plugin], shown(true), engineWith(1));
    await act(() => kernel.documents.open(bytesInput('a')));
    await waitFor(() => expect(render.sources.length).toBeGreaterThan(0));
    expect(render.sources.at(-1)).toEqual({ includeAnnotations: false, includeFormFields: true });

    act(() => rerender(shown(false)));

    const everything = { includeAnnotations: true, includeFormFields: true };
    await waitFor(() => expect(render.sources.at(-1)).toEqual(everything));
    expect(render.demands.at(-1)!.parts).toEqual(everything);
  });
});

/** The page's whole-page picture: the layer's first <canvas>, the one tiles sit over. */
const basePicture = () =>
  [...document.querySelectorAll('canvas')].find((canvas) => canvas.style.zIndex === '')!;

describe("the page's picture state", () => {
  it('reports the page loading in its view until the base picture presented, and closes with the layer', async () => {
    const render = fakeRender();
    const shown = (visible: boolean) =>
      visible ? (
        <PageView page={0} width={300}>
          <RenderLayer />
        </PageView>
      ) : null;
    const open = render.holdRenders();
    const { kernel, rerender } = await viewerWith([render.plugin], shown(true), engineWith(1));
    await act(() => kernel.documents.open(bytesInput('a')));
    await waitFor(() => expect(render.reports).toHaveLength(1));
    const report = render.reports[0]!;
    expect(report.page).toBe(1);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(report.shown).toBe(0); // not drawn yet
    expect(basePicture().dataset.painted).toBe('false');

    open();
    await waitFor(() => expect(basePicture().dataset.drew).toBe('page-1'));
    expect(basePicture().dataset.painted).toBe('true');
    await waitFor(() => expect(report.shown).toBe(1)); // after a frame presented it

    act(() => rerender(shown(false)));
    expect(report.closed).toBe(true);
  });

  it('draws a kept picture of the page, stretched, while its own renders, and reports it loading meanwhile', async () => {
    const render = fakeRender();
    render.keep({
      source: { kind: 'bitmap', bitmap: { width: 100, height: 133, name: 'kept', close() {} } },
    });
    const open = render.holdRenders();
    const { kernel } = await viewerWith(
      [render.plugin],
      <PageView page={0} width={300}>
        <RenderLayer />
      </PageView>,
      engineWith(1),
    );
    await act(() => kernel.documents.open(bytesInput('a')));
    await waitFor(() => expect(basePicture().dataset.drew).toBe('kept'));
    expect(basePicture().dataset.painted).toBe('placeholder');
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(render.reports[0]!.shown).toBe(0); // a stand-in is not the page's picture

    open();
    await waitFor(() => expect(basePicture().dataset.drew).toBe('page-1'));
    expect(basePicture().dataset.painted).toBe('true');
    await waitFor(() => expect(render.reports[0]!.shown).toBe(1));
  });

  it('asks for a picture at a new scale only once a zoom holds still', async () => {
    const render = fakeRender({ keyByScale: true });
    const shown = (width: number) => (
      <PageView page={0} width={width}>
        <RenderLayer />
      </PageView>
    );
    const { kernel, rerender } = await viewerWith([render.plugin], shown(300), engineWith(1));
    await act(() => kernel.documents.open(bytesInput('a')));
    await waitFor(() => expect(basePicture().dataset.painted).toBe('true'));
    expect(render.scales).toHaveLength(1);

    // A zoom in motion: a new scale every frame, each stretching the picture shown.
    for (const width of [320, 340, 360, 380]) {
      act(() => rerender(shown(width)));
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    expect(render.scales).toHaveLength(1);
    await waitFor(() => expect(render.scales).toHaveLength(2));
    expect(render.scales[1]).toBeCloseTo(render.scales[0]! * (380 / 300));
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(render.scales).toHaveLength(2);
  });

  it('reports another page in the same page view only once its own picture loaded', async () => {
    const render = fakeRender();
    const shown = (page: number) => (
      <PageView page={page} width={300}>
        <RenderLayer />
      </PageView>
    );
    const { kernel, rerender } = await viewerWith([render.plugin], shown(0), engineWith(2));
    await act(() => kernel.documents.open(bytesInput('a')));
    await waitFor(() => expect(basePicture().dataset.drew).toBe('page-1'));
    await waitFor(() => expect(render.reports[0]!.shown).toBe(1));

    const open = render.holdRenders();
    act(() => rerender(shown(1)));
    const next = render.reports.at(-1)!;
    expect(next.page).toBe(2);
    expect(render.reports[0]!.closed).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 50)); // frames pass: page 1's picture doesn't count
    expect(basePicture().dataset.drew).toBe('page-1');
    expect(next.shown).toBe(0);
    open();
    await waitFor(() => expect(basePicture().dataset.drew).toBe('page-2'));
    await waitFor(() => expect(next.shown).toBe(1));
  });

  it('reports a render that fails', async () => {
    const render = fakeRender();
    const refused = new Error('refused');
    render.failWith(refused);
    const { kernel } = await viewerWith(
      [render.plugin],
      <PageView page={0} width={300}>
        <RenderLayer />
      </PageView>,
      engineWith(1),
    );
    await act(() => kernel.documents.open(bytesInput('a')));
    await waitFor(() => expect(render.reports[0]?.failed).toEqual([refused]));
    expect(render.reports[0]!.shown).toBe(0);
  });

  it("hands a painter the page's report, and closes it when the painter is given back", async () => {
    const render = fakeRender();
    const { kernel } = await viewerWith(
      [stagePlugin(), render.plugin],
      <DocumentGate>
        <Stage>{() => <RenderLayer />}</Stage>
      </DocumentGate>,
      engineWith(1),
    );
    await act(() => kernel.documents.open(bytesInput('a')));
    const handed: PictureReport[] = [];
    act(() =>
      render.handOver({
        paints: () => true,
        paint: (_host, _page, report) => {
          handed.push(report);
          return { update: () => {}, destroy: () => {} };
        },
      }),
    );
    const stage = kernel.capability(StageToken as unknown as CapabilityToken<StageHostCapability>);
    act(() => stage.setViewportSize({ width: 800, height: 600 }));
    await waitFor(() => expect(handed).toHaveLength(1));
    const report = render.reports.find((entry) => !entry.closed)!;

    act(() => handed[0]!.shown());
    expect(report.shown).toBe(1);

    act(() => render.handOver(null));
    expect(report.closed).toBe(true);
  });

  it('reads the state of the page it is drawn on, in its view', async () => {
    const render = fakeRender();
    function Indicator() {
      const { status, slow } = usePictureState();
      return <span data-testid="picture">{`${status}${slow ? ' slow' : ''}`}</span>;
    }
    const { kernel } = await viewerWith(
      [render.plugin],
      <PageView page={0} width={300}>
        <RenderLayer />
        <Indicator />
      </PageView>,
      engineWith(1),
    );
    await act(() => kernel.documents.open(bytesInput('a')));
    const indicator = () => document.querySelector('[data-testid="picture"]')?.textContent;
    await waitFor(() => expect(indicator()).toBe('idle'));
    const view = render.reports[0]!.view;

    act(() => render.setPictureState(view, 1, { status: 'loading', slow: true }));
    expect(indicator()).toBe('loading slow');
    act(() => render.setPictureState('another view', 1, { status: 'ready', slow: false }));
    expect(indicator()).toBe('loading slow');
  });
});

describe('a zoom in motion', () => {
  it('holds the page layers at their scale and stretches the page box, then catches up once at rest', async () => {
    const renders: number[] = [];
    function Layer() {
      const page = usePage();
      renders.push(page.transform.viewScale);
      return <div data-layer="" />;
    }
    const { kernel } = await viewerWith(
      [stagePlugin()],
      <DocumentGate>
        <Stage>{() => <Layer />}</Stage>
      </DocumentGate>,
      engineWith(1),
    );
    await act(() => kernel.documents.open(bytesInput('a')));
    const stage = kernel.capability(StageToken as unknown as CapabilityToken<StageHostCapability>);
    act(() => stage.setViewportSize({ width: 800, height: 600 }));
    await waitFor(() => expect(renders.length).toBeGreaterThan(0));
    const content = () => document.querySelector('[data-layer]')!.parentElement as HTMLElement;
    const held = renders.length;
    const scale = renders.at(-1)!;
    const width = Number.parseFloat(content().style.width);

    act(() => stage.zoomTo(stage.getZoomLevel() * 2));
    act(() => stage.zoomTo(stage.getZoomLevel() * 1.5));
    // Mid-zoom: the layer did not render again; its box keeps its size, zoomed to the new one.
    expect(renders.length).toBe(held);
    expect(content().style.width).toBe(`${width}px`);
    expect(Number(content().style.zoom)).toBeCloseTo(3, 1);

    // At rest: one render at the new scale, and no zoom left on the box.
    await waitFor(() => expect(stage.isCameraResting()).toBe(true));
    await waitFor(() => expect(renders.at(-1)).toBeCloseTo(scale * 3, 1));
    expect(content().style.zoom).toBe('');
    expect(Number.parseFloat(content().style.width)).toBeCloseTo(width * 3, 0);
  });
});
