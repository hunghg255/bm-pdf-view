/**
 * A long list in groups (a heading, then its rows) that draws only what is in view: the comments
 * panel's threads by page, and the search panel's hits by page. Rows are not all one height (a
 * comment wraps, a thread has replies), so each row starts at an estimate and takes its measured
 * height once drawn; where a row starts and which row is at a scroll offset come from
 * `createRowHeights` in O(log n). A document with 20,000 comments or 100,000 hits draws a
 * screenful of rows, not all of them, and a change of one row re-renders only the rows drawn.
 *
 * Each group drawn is one box with its heading first, so a sticky heading stays up while its
 * rows scroll under it, as it would with every row drawn: rows of the group above the view are
 * a spacer inside the box, the groups above and below are padding outside it.
 */
import { createRowHeights } from '@bm-pdf-view/core-ui';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ForwardedRef,
  type ReactNode,
  type Ref,
} from 'react';

/** How far past each edge of the view rows are drawn, in px, so a scroll shows no gap. */
const OVERSCAN_PX = 600;
/** How long a jump keeps correcting itself as the rows around its target are measured, in ms. */
const SETTLE_MS = 1000;

export interface VirtualGroupsProps<Group> {
  readonly groups: readonly Group[];
  readonly groupKey: (group: Group) => string | number;
  /** How many rows a group has, after its heading. */
  readonly rowCount: (group: Group) => number;
  readonly rowKey: (group: Group, row: number) => string | number;
  readonly renderHeading: (group: Group) => ReactNode;
  readonly renderRow: (group: Group, row: number) => ReactNode;
  /** Estimated content heights, in px, without the gaps, for what has not been drawn yet. */
  readonly estimateHeading: number;
  readonly estimateRow: number;
  /** The space under a heading, between rows, and between groups, in px. */
  readonly headingGap: number;
  readonly rowGap: number;
  readonly groupGap: number;
  /** The scrolling box's class, and the class of the box inside it that holds the groups. */
  readonly className?: string;
  readonly contentClassName?: string;
  readonly groupClassName?: string;
  readonly headingClassName?: string;
  readonly rowsClassName?: string;
}

export interface VirtualGroupsHandle {
  /** The scrolling box. */
  readonly element: HTMLDivElement | null;
  /**
   * Bring a row into view, unless it is in view already: `center` puts it in the middle,
   * `nearest` scrolls only as far as it takes. A far jump is instant, and corrects itself as
   * the rows it lands among are measured; a near one goes as `behavior` says.
   */
  scrollToRow(
    group: number,
    row: number,
    align: 'center' | 'nearest',
    behavior?: ScrollBehavior,
  ): void;
}

interface Range {
  readonly first: number;
  readonly last: number;
}

function VirtualGroupsInner<Group>(
  props: VirtualGroupsProps<Group>,
  handle: ForwardedRef<VirtualGroupsHandle>,
) {
  const {
    groups,
    groupKey,
    rowCount,
    rowKey,
    renderHeading,
    renderRow,
    estimateHeading,
    estimateRow,
    headingGap,
    rowGap,
    groupGap,
  } = props;
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);

  // The flat list: group g's heading is line `starts[g]`, its row r is line `starts[g] + 1 + r`.
  const { starts, groupOfLine, lines } = useMemo(() => {
    const starts = new Int32Array(groups.length + 1);
    let lines = 0;
    for (let index = 0; index < groups.length; index++) {
      starts[index] = lines;
      lines += 1 + rowCount(groups[index]!);
    }
    starts[groups.length] = lines;
    const groupOfLine = new Int32Array(lines);
    for (let index = 0; index < groups.length; index++) {
      groupOfLine.fill(index, starts[index]!, starts[index + 1]!);
    }
    return { starts, groupOfLine, lines };
    // `rowCount` is read with the groups it counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups]);

  // What a line adds to its content, by where it is: the space between groups before a heading,
  // the space under a heading on its first row, the space between rows after all but the last.
  const extraOf = useCallback(
    (line: number): number => {
      const index = groupOfLine[line]!;
      const heading = starts[index]!;
      if (line === heading) return index > 0 ? groupGap : 0;
      return (
        (line === heading + 1 ? headingGap : 0) + (line === starts[index + 1]! - 1 ? 0 : rowGap)
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [starts, groupOfLine],
  );
  // Measured content heights, kept by group and row key so a list that changes (a new hit, a
  // deleted comment) keeps what it measured of the rows that stay. Only groups ever drawn are
  // here, so laying out the list again looks up only those.
  const measuredHeadings = useRef(new Map<string | number, number>());
  const measured = useRef(new Map<string | number, Map<string | number, number>>());
  const heights = useMemo(() => {
    const content = new Float64Array(lines);
    for (let index = 0; index < groups.length; index++) {
      const group = groups[index]!;
      const heading = starts[index]!;
      const end = starts[index + 1]!;
      const key = groupKey(group);
      const known = measured.current.get(key);
      content[heading] = measuredHeadings.current.get(key) ?? estimateHeading;
      for (let line = heading + 1; line < end; line++) {
        content[line] = (known && known.get(rowKey(group, line - heading - 1))) ?? estimateRow;
      }
    }
    return createRowHeights(lines, (line) => content[line]! + extraOf(line));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, extraOf]);
  // Bumped when a measurement changes a height, to draw again.
  const [, setVersion] = useState(0);

  const [range, setRange] = useState<Range>({ first: 0, last: -1 });
  // Where the groups start inside the scrolling box (its padding, anything above them).
  const contentTop = (): number => {
    const box = scroller.current;
    const inner = content.current;
    if (!box || !inner) return 0;
    return inner.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
  };
  const update = useCallback(() => {
    const box = scroller.current;
    if (!box || lines === 0) {
      setRange((current) => (current.last === -1 ? current : { first: 0, last: -1 }));
      return;
    }
    const top = box.scrollTop - contentTop();
    const first = heights.indexAt(Math.max(0, top - OVERSCAN_PX));
    const last = heights.indexAt(top + box.clientHeight + OVERSCAN_PX);
    setRange((current) =>
      current.first === first && current.last === last ? current : { first, last },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [heights, lines]);

  useLayoutEffect(update, [update]);
  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    box.addEventListener('scroll', update, { passive: true });
    const resize = new ResizeObserver(update);
    resize.observe(box);
    return () => {
      box.removeEventListener('scroll', update);
      resize.disconnect();
    };
  }, [update]);

  // A jump that is still settling: the line it aims at, and how.
  const pending = useRef<{
    line: number;
    align: 'center' | 'nearest';
    until: number;
  } | null>(null);
  const targetTop = (line: number, align: 'center' | 'nearest'): number | null => {
    const box = scroller.current;
    if (!box) return null;
    const top = contentTop() + heights.offsetOf(line);
    const height = heights.heightOf(line);
    const inView = top >= box.scrollTop && top + height <= box.scrollTop + box.clientHeight;
    if (inView) return null;
    if (align === 'center') return top - (box.clientHeight - height) / 2;
    if (top < box.scrollTop) return top;
    if (top + height > box.scrollTop + box.clientHeight) return top + height - box.clientHeight;
    return null;
  };

  // Measure the rows drawn, by one observer for the list.
  const lineOfElement = useRef(new WeakMap<Element, number>());
  const heightsRef = useRef(heights);
  heightsRef.current = heights;
  // The latest list, for the observer, which outlives a draw.
  const latest = useRef({ groups, starts, groupOfLine, extraOf });
  latest.current = { groups, starts, groupOfLine, extraOf };
  const remember = (line: number, size: number): void => {
    const { groups, starts, groupOfLine } = latest.current;
    const index = groupOfLine[line];
    if (index === undefined) return;
    const group = groups[index]!;
    const key = groupKey(group);
    const row = line - starts[index]! - 1;
    if (row < 0) {
      measuredHeadings.current.set(key, size);
      return;
    }
    let known = measured.current.get(key);
    if (!known) measured.current.set(key, (known = new Map()));
    known.set(rowKey(group, row), size);
  };
  const rememberRef = useRef(remember);
  rememberRef.current = remember;
  // Made at the first draw: the rows' layout effects, which run before this component's
  // effects, observe through it.
  const [resize] = useState(
    () =>
      new ResizeObserver((entries) => {
        let changed = false;
        for (const entry of entries) {
          const line = lineOfElement.current.get(entry.target);
          if (line === undefined || !entry.target.isConnected) continue;
          // The content box: the spacing around it is the line's place, added by `extraOf`.
          const size = entry.contentBoxSize?.[0]?.blockSize ?? entry.contentRect.height;
          if (size <= 0) continue;
          rememberRef.current(line, size);
          if (heightsRef.current.set(line, size + latest.current.extraOf(line))) changed = true;
        }
        if (changed) setVersion((version) => version + 1);
      }),
  );
  useEffect(() => () => resize.disconnect(), [resize]);
  // A drawn element is measured while it is drawn; `line` is read again on every draw, as the
  // lines move when the list changes above it.
  const measure = useMemo<Measure>(
    () => ({
      label: (element, line) => lineOfElement.current.set(element, line),
      observe: (element) => {
        resize.observe(element);
        return () => resize.unobserve(element);
      },
    }),
    [resize],
  );

  // After a draw: the window for the new heights, and a settling jump aimed again.
  useLayoutEffect(() => {
    update();
    const jump = pending.current;
    const box = scroller.current;
    if (!jump || !box) return;
    if (performance.now() > jump.until || jump.line >= lines) {
      pending.current = null;
      return;
    }
    const top = targetTop(jump.line, jump.align);
    if (top !== null && Math.abs(top - box.scrollTop) > 1) box.scrollTop = top;
  });
  // A person scrolling takes over from a settling jump.
  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const stop = () => {
      pending.current = null;
    };
    box.addEventListener('wheel', stop, { passive: true });
    box.addEventListener('touchstart', stop, { passive: true });
    box.addEventListener('keydown', stop);
    return () => {
      box.removeEventListener('wheel', stop);
      box.removeEventListener('touchstart', stop);
      box.removeEventListener('keydown', stop);
    };
  }, []);

  useImperativeHandle(
    handle,
    () => ({
      get element() {
        return scroller.current;
      },
      scrollToRow(group, row, align, behavior = 'auto') {
        const box = scroller.current;
        if (!box || group < 0 || group >= groups.length) return;
        const line = starts[group]! + 1 + Math.max(0, Math.min(row, rowCount(groups[group]!) - 1));
        const top = targetTop(line, align);
        if (top === null) return;
        const far = Math.abs(top - box.scrollTop) > box.clientHeight * 2;
        if (far) {
          pending.current = {
            line,
            align,
            until: performance.now() + SETTLE_MS,
          };
          box.scrollTop = top;
        } else {
          pending.current = null;
          box.scrollTo({ top, behavior });
        }
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [groups, starts, heights],
  );

  // What to draw: every group the window touches, each from its heading.
  const drawn: ReactNode[] = [];
  let paddingTop = 0;
  let paddingBottom = 0;
  if (range.last >= range.first && lines > 0) {
    const last = Math.min(range.last, lines - 1);
    const firstGroup = groupOfLine[Math.min(range.first, lines - 1)]!;
    const lastGroup = groupOfLine[last]!;
    paddingTop = heights.offsetOf(starts[firstGroup]!);
    paddingBottom = heights.total() - heights.offsetOf(last + 1);
    for (let index = firstGroup; index <= lastGroup; index++) {
      const group = groups[index]!;
      const heading = starts[index]!;
      const firstLine = Math.max(heading + 1, range.first);
      const lastLine = Math.min(starts[index + 1]! - 1, last);
      const rows: ReactNode[] = [];
      for (let line = firstLine; line <= lastLine; line++) {
        const row = line - heading - 1;
        const lastOfGroup = line === starts[index + 1]! - 1;
        rows.push(
          <Measured
            key={rowKey(group, row)}
            as="li"
            line={line}
            measure={measure}
            style={{
              // The space under the heading is the first row's, so a sticky heading is no taller.
              paddingTop: row === 0 ? headingGap : 0,
              paddingBottom: lastOfGroup ? 0 : rowGap,
            }}
          >
            {renderRow(group, row)}
          </Measured>,
        );
      }
      const skipped = heights.offsetOf(firstLine) - heights.offsetOf(heading + 1);
      // The space between groups is the heading line's, drawn outside the group: a sticky
      // heading leaves with its group's last row, as it would with every row drawn.
      const gap = index > 0 ? groupGap : 0;
      if (gap > 0)
        drawn.push(<div key={`gap:${groupKey(group)}`} aria-hidden style={{ height: gap }} />);
      drawn.push(
        <div key={groupKey(group)} className={props.groupClassName}>
          <Measured as="div" line={heading} measure={measure} className={props.headingClassName}>
            {renderHeading(group)}
          </Measured>
          {skipped > 0 && <div aria-hidden style={{ height: skipped }} />}
          <ul className={props.rowsClassName}>{rows}</ul>
        </div>,
      );
    }
  }

  return (
    <div ref={scroller} className={props.className}>
      <div ref={content} className={props.contentClassName}>
        <div style={{ paddingTop, paddingBottom }}>{drawn}</div>
      </div>
    </div>
  );
}

export const VirtualGroups = forwardRef(VirtualGroupsInner) as <Group>(
  props: VirtualGroupsProps<Group> & { ref?: Ref<VirtualGroupsHandle> },
) => ReturnType<typeof VirtualGroupsInner>;

interface Measure {
  /** Which line an element draws. */
  label(element: HTMLElement, line: number): void;
  /** Measure an element while it is drawn; the cleanup stops. */
  observe(element: HTMLElement): () => void;
}

/** A drawn line, measured while it is drawn. */
function Measured({
  as: Tag,
  line,
  measure,
  className,
  style,
  children,
}: {
  as: 'li' | 'div';
  line: number;
  measure: Measure;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const element = useRef<HTMLElement | null>(null);
  // The line moves when rows are added or removed above it: labelled again on every draw.
  useLayoutEffect(() => {
    if (element.current) measure.label(element.current, line);
  });
  useLayoutEffect(
    () => (element.current ? measure.observe(element.current) : undefined),
    [measure],
  );
  return (
    <Tag ref={element as never} className={className} style={style}>
      {children}
    </Tag>
  );
}
