/**
 * The kitchen's column flow: cards (tickets, expo orders) laid out in
 * columns in their order, top to bottom and then left to right, never
 * scrolled. A card taller than the room left in a column continues at the
 * top of the next column under a "continued" head. Columns past the screen
 * make further pages (the caller shows "+N" and pages with arrows).
 *
 * The flow measures every block of every card in a hidden column of the
 * same width (the device's text size and theme included), then packs:
 *   - a card that fits a whole column is never split: it starts in the
 *     current column when it fits there whole, else at the top of the next;
 *   - a taller card starts in the current column when its head and first
 *     block fit there, and continues in the next columns;
 *   - the foot (Bump, Ready) never stands alone at the top of a column:
 *     the last block goes with it;
 *   - a block taller than a whole column is placed anyway (clipped).
 */
import { Fragment, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

export interface FlowCard {
  id: string;
  /** Blocks: 0 is the head, the last is the foot. */
  count: number;
}

export interface Chunk {
  id: string;
  from: number;
  to: number;
  cont: boolean;
  last: boolean;
}

interface Props {
  cards: FlowCard[];
  columns: number;
  /** Changes whenever what the cards show changes (re-measure). */
  signature: string;
  page: number;
  onPages: (pages: number, firstOnPage: string[]) => void;
  /** The card's frame around its blocks; `cont` adds the "continued" head. */
  shell: (id: string, cont: boolean, children: ReactNode, chunk: Chunk | null) => ReactNode;
  block: (id: string, index: number) => ReactNode;
  gap?: number | undefined;
  /** Height kept free at the foot of a page's last column when there are more pages (the page control). */
  reserve?: number | undefined;
}

type Col = Chunk[];

function pack(cards: FlowCard[], heights: Record<string, number[]>, full: Record<string, number>, cont: Record<string, number>, heightOf: (col: number) => number, gap: number): Col[] {
  const cols: Col[] = [];
  let col: Col = [];
  let used = 0;
  let H = heightOf(0);
  const close = (): void => {
    cols.push(col);
    col = [];
    used = 0;
    H = heightOf(cols.length);
  };
  for (const c of cards) {
    const h = heights[c.id] ?? [];
    if (h.length === 0) continue;
    const sum = h.reduce((a, b) => a + b, 0);
    const chromeFull = Math.max(0, (full[c.id] ?? sum) - sum);
    const chromeCont = cont[c.id] ?? chromeFull;
    let i = 0;
    let isCont = false;
    while (i < c.count) {
      const chrome = isCont ? chromeCont : chromeFull;
      const lead = col.length > 0 ? gap : 0;
      const first = (h[i] ?? 0) + (i === 0 && c.count > 1 ? (h[1] ?? 0) : 0);
      // A ticket that fits a whole column is never split: it moves on whole.
      const whole = i === 0 && chromeFull + sum <= H ? chromeFull + sum : first + chrome;
      if (col.length > 0 && used + lead + (i === 0 ? whole : chrome + first) > H) close();
      const start = i;
      let room = used + (col.length > 0 ? gap : 0) + chrome;
      while (i < c.count) {
        const hi = h[i] ?? 0;
        const must = i === start || (start === 0 && i === 1);
        if (!must && room + hi > H) break;
        room += hi;
        i++;
      }
      // The foot never opens a column on its own: the block before it goes along.
      if (i === c.count - 1 && i - start >= 3) {
        i--;
        room -= h[i] ?? 0;
      }
      col.push({ id: c.id, from: start, to: i, cont: isCont, last: i >= c.count });
      used = room;
      if (i < c.count) {
        close();
        isCont = true;
      }
    }
  }
  if (col.length > 0) cols.push(col);
  return cols;
}

export function Flow({ cards, columns, signature, page, onPages, shell, block, gap = 8, reserve = 72 }: Props): React.JSX.Element {
  const box = useRef<HTMLDivElement | null>(null);
  const meas = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [cols, setCols] = useState<Col[]>([]);
  const n = Math.max(1, columns);
  const colW = size.w > 0 ? Math.floor((size.w - (n - 1) * gap) / n) : 0;

  useLayoutEffect(() => {
    const el = box.current;
    if (el === null) return;
    const read = (): void => setSize((s) => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const key = cards.map((c) => c.id + ':' + c.count).join('|');
  const pagesRef = useRef(onPages);
  pagesRef.current = onPages;
  useLayoutEffect(() => {
    const m = meas.current;
    if (m === null || colW <= 0 || size.h <= 0) return;
    const heights: Record<string, number[]> = {};
    const full: Record<string, number> = {};
    const cont: Record<string, number> = {};
    for (const el of Array.from(m.querySelectorAll<HTMLElement>('[data-flow-card]'))) {
      const id = el.dataset['flowCard'] ?? '';
      full[id] = el.offsetHeight;
      heights[id] = Array.from(el.querySelectorAll<HTMLElement>('[data-flow-b]')).map((b) => b.offsetHeight);
    }
    for (const el of Array.from(m.querySelectorAll<HTMLElement>('[data-flow-cont]'))) cont[el.dataset['flowCont'] ?? ''] = el.offsetHeight;
    // More than one page: the last column of each page leaves room for the page control.
    let next = pack(cards, heights, full, cont, () => size.h, gap);
    if (next.length > n) next = pack(cards, heights, full, cont, (c) => (c % n === n - 1 ? size.h - reserve : size.h), gap);
    setCols(next);
    const pages = Math.max(1, Math.ceil(next.length / n));
    const firsts: string[] = [];
    for (let p = 0; p < pages; p++) {
      const ids: string[] = [];
      for (const c of next.slice(p * n, p * n + n)) for (const ch of c) if (!ch.cont && ids.indexOf(ch.id) < 0) ids.push(ch.id);
      firsts.push(ids.join(','));
    }
    pagesRef.current(pages, firsts);
    // cards is read through key; signature carries what the blocks show.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, signature, colW, size.h, n, gap, reserve]);

  const shown = cols.slice(page * n, page * n + n);
  const wrap = (id: string, from: number, to: number): ReactNode[] => {
    const out: ReactNode[] = [];
    for (let i = from; i < to; i++)
      out.push(
        <div key={i} data-flow-b={i}>
          {block(id, i)}
        </div>,
      );
    return out;
  };

  return (
    <div ref={box} className="relative h-full min-h-0 w-full overflow-hidden">
      <div ref={meas} aria-hidden className="pointer-events-none invisible absolute start-0 top-0" style={{ width: colW > 0 ? colW : undefined }}>
        {cards.map((c) => (
          <Fragment key={c.id}>
            <div data-flow-card={c.id}>{shell(c.id, false, wrap(c.id, 0, c.count), null)}</div>
            <div data-flow-cont={c.id}>{shell(c.id, true, [], null)}</div>
          </Fragment>
        ))}
      </div>
      <div data-flow-shown="" className="flex h-full min-w-0 items-start" style={{ gap }}>
        {shown.map((col, ci) => (
          <div key={ci} className="flex min-w-0 shrink-0 flex-col" style={{ width: colW, gap }}>
            {col.map((ch) => (
              <Fragment key={ch.id + ':' + ch.from}>{shell(ch.id, ch.cont, wrap(ch.id, ch.from, ch.to), ch)}</Fragment>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
