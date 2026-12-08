/**
 * A vertical list a person reorders by dragging a row's handle, with real
 * motion (BUILD_SPEC 0.2): the row lifts and follows the pointer, the rows
 * it passes make room, and on release it settles into its slot before the
 * new order is saved. The order shows at once (optimistic) and comes back
 * from the server through the live read.
 */
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { GripVertical } from 'lucide-react';
import { cn } from '../../../kit/index.ts';
import { t } from '../../lib/i18n.ts';

interface Drag {
  key: string;
  from: number;
  to: number;
  startY: number;
  dy: number;
  heights: number[];
  tops: number[];
  settling: boolean;
}

/** The handle a row renders (pointer down starts the drag). */
export interface HandleProps {
  onPointerDown: (e: React.PointerEvent) => void;
  'aria-label': string;
  className: string;
}

export function SortableList<T>({ items, keyOf, onReorder, render, disabled, className, label }: { items: T[]; keyOf: (x: T) => string; onReorder: (keys: string[]) => void | Promise<void>; render: (x: T, handle: HandleProps | null, dragging: boolean) => ReactNode; disabled?: boolean | undefined; className?: string | undefined; label: string }): React.JSX.Element {
  const [order, setOrder] = useState<string[] | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  const live = useRef<Drag | null>(null);
  const keys = items.map(keyOf);
  const shown = order !== null && order.length === keys.length && order.every((k) => keys.includes(k)) ? order : keys;
  // The server's order wins once it arrives.
  useEffect(() => {
    setOrder(null);
  }, [keys.join('|')]);
  const byKey = new Map(items.map((x) => [keyOf(x), x]));

  const start = (key: string, e: React.PointerEvent): void => {
    if (disabled === true || e.button !== 0) return;
    const rows = Array.from(box.current?.children ?? []) as HTMLElement[];
    const heights = rows.map((r) => r.getBoundingClientRect().height);
    const tops = rows.map((r) => r.getBoundingClientRect().top);
    const from = shown.indexOf(key);
    const d: Drag = { key, from, to: from, startY: e.clientY, dy: 0, heights, tops, settling: false };
    live.current = d;
    setDrag(d);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    e.preventDefault();
    const move = (ev: PointerEvent): void => {
      const cur = live.current;
      if (cur === null || cur.settling) return;
      const dy = ev.clientY - cur.startY;
      const mid = cur.tops[cur.from]! + cur.heights[cur.from]! / 2 + dy;
      let to = 0;
      for (let i = 0; i < cur.tops.length; i++) if (mid > cur.tops[i]! + cur.heights[i]! / 2) to = i;
      if (mid < cur.tops[0]! + cur.heights[0]! / 2) to = 0;
      const next = { ...cur, dy, to };
      live.current = next;
      setDrag(next);
    };
    const up = (): void => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      const cur = live.current;
      if (cur === null) return;
      // Settle: glide into the slot, then save the order.
      const target = cur.to === cur.from ? 0 : cur.tops[cur.to]! - cur.tops[cur.from]! + (cur.to > cur.from ? cur.heights[cur.to]! - cur.heights[cur.from]! : 0);
      const settled = { ...cur, dy: target, settling: true };
      live.current = settled;
      setDrag(settled);
      window.setTimeout(() => {
        live.current = null;
        setDrag(null);
        if (cur.to === cur.from) return;
        const next = shown.slice();
        next.splice(cur.from, 1);
        next.splice(cur.to, 0, cur.key);
        setOrder(next);
        void onReorder(next);
      }, 180);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  return (
    <div ref={box} role="list" aria-label={label} className={cn('flex flex-col', className)}>
      {shown.map((k, i) => {
        const x = byKey.get(k);
        if (x === undefined) return null;
        let shift = 0;
        const dragging = drag !== null && drag.key === k;
        if (drag !== null && !dragging) {
          const h = drag.heights[drag.from] ?? 0;
          if (drag.from < drag.to && i > drag.from && i <= drag.to) shift = -h;
          if (drag.from > drag.to && i >= drag.to && i < drag.from) shift = h;
        }
        const style: React.CSSProperties = dragging
          ? { transform: `translateY(${drag.dy}px) scale(${drag.settling ? 1 : 1.015})`, transition: drag.settling ? 'transform 180ms cubic-bezier(0.2, 0.7, 0.2, 1), box-shadow 180ms' : 'box-shadow 150ms', zIndex: 10, position: 'relative', boxShadow: drag.settling ? 'none' : 'var(--ro-shadow-lg)' }
          : { transform: shift !== 0 ? `translateY(${shift}px)` : undefined, transition: drag !== null ? 'transform 150ms ease' : undefined };
        const handle: HandleProps | null =
          disabled === true
            ? null
            : {
                onPointerDown: (e) => start(k, e),
                'aria-label': t('menu.drag'),
                className: 'ro-focus flex size-7 shrink-0 cursor-grab touch-none items-center justify-center rounded-[var(--ro-radius-sm)] text-[var(--ro-faint)] hover:bg-[var(--ro-hover)] hover:text-[var(--ro-ink-2)] active:cursor-grabbing',
              };
        return (
          <div key={k} role="listitem" style={style} className={cn('rounded-[var(--ro-radius-sm)]', dragging && 'bg-[var(--ro-raised)]')}>
            {render(x, handle, dragging)}
          </div>
        );
      })}
    </div>
  );
}

/** The grip a sortable row shows. */
export function Grip({ handle }: { handle: HandleProps | null }): React.JSX.Element | null {
  if (handle === null) return null;
  return (
    <span role="button" tabIndex={-1} {...handle}>
      <GripVertical size={14} aria-hidden />
    </span>
  );
}
