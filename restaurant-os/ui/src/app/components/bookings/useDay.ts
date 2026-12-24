/**
 * One day of bookings as a live view (bookings.day), reloaded when bookings,
 * the waitlist, checks or the floor change anywhere (at most once a second
 * from other screens), with a clock on the server's time that ticks every
 * 15 seconds for timers and the now line.
 */
import { useEffect, useMemo, useState } from 'react';
import { ms } from '../../lib/format.ts';
import { useOp } from '../../lib/live.ts';
import type { Live } from '../../lib/live.ts';
import type { DayData } from './types.ts';
import { BOOKING_READS } from './types.ts';
import { setServiceNight } from './util.tsx';

export function useDay(outlet: string, day: string): Live<DayData> {
  const r = useOp<DayData>('bookings.day', day !== '' ? { outlet, day } : { outlet }, BOOKING_READS, { minGap: 1000, keep: true, name: 'bookings.day' });
  // Before anything reads a time: the night part of the day, so a shift past midnight reads in order (idempotent).
  if (r.data !== null) setServiceNight(r.data.night_until);
  return r;
}

/** Milliseconds now on the server's clock, ticking every `every` ms. */
export function useNow(serverNow: string | undefined, every = 15000): number {
  const offset = useMemo(() => (serverNow !== undefined && serverNow !== '' ? ms(serverNow) - Date.now() : 0), [serverNow]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), every);
    return () => window.clearInterval(id);
  }, [every]);
  return now + offset;
}

/** Minutes of the local day now, moved on by the clock since the server said `now_min`. */
export function nowMinOf(d: DayData | null, nowMs: number): number {
  if (d === null) return 0;
  return d.now_min + Math.floor((nowMs - ms(d.now)) / 60000);
}
