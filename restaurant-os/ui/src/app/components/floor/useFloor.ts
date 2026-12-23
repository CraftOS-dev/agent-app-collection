/**
 * The live floor of an outlet as one live view (floor.live), reloaded when
 * checks, lines, layers, sections or staff change anywhere (at most once a
 * second from other screens), with the server's clock so table timers agree
 * across devices. Timers tick every 30 seconds without a reload.
 */
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { ms } from '../../lib/format.ts';
import { useOp } from '../../lib/live.ts';
import type { Live } from '../../lib/live.ts';
import type { LiveFloor } from './types.ts';

export const FLOOR_READS = ['checks', 'check_lines', 'floor_items', 'areas', 'sections', 'staff', 'floor_prefs'];

export function useFloor(outlet: string): Live<LiveFloor> {
  return useOp<LiveFloor>('floor.live', { outlet }, FLOOR_READS, { minGap: 1000, keep: true });
}

/** Milliseconds now on the server's clock, ticking every `every` ms. */
export function useServerNow(serverNow: string | undefined, every = 30000): number {
  const offset = useMemo(() => (serverNow !== undefined && serverNow !== '' ? ms(serverNow) - Date.now() : 0), [serverNow]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), every);
    return () => window.clearInterval(id);
  }, [every]);
  return now + offset;
}

/** A media query as state (the rail beside the floor from 1024 px). */
export function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => (typeof window !== 'undefined' ? window.matchMedia(query).matches : false));
  useEffect(() => {
    const mq = window.matchMedia(query);
    const fn = (): void => setOn(mq.matches);
    fn();
    mq.addEventListener('change', fn);
    return () => mq.removeEventListener('change', fn);
  }, [query]);
  return on;
}

/** The width of an element, kept up to date (0 before it is laid out): pass the returned ref to the element. */
export function useWidth(): [(el: HTMLElement | null) => void, number] {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    if (el === null) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, w];
}
