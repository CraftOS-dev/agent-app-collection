/**
 * Figures as Home and the reports print them: hours of the outlet's clock,
 * ticket times as minutes and seconds, shares and changes. Money goes
 * through lib/money.ts (the outlet's locale and currency).
 */
import { outletLocale, seconds } from '../../lib/format.ts';
import { formatMoney } from '../../lib/money.ts';

const hourFmt = new Map<string, Intl.DateTimeFormat>();

/** A wall hour as the outlet's clock writes it ("19" or "7 PM"). */
export function fmtHour(h: number): string {
  const loc = outletLocale() ?? '';
  let f = hourFmt.get(loc);
  if (f === undefined) {
    try {
      f = new Intl.DateTimeFormat(outletLocale(), { hour: 'numeric', timeZone: 'UTC' });
    } catch {
      f = new Intl.DateTimeFormat(undefined, { hour: 'numeric', timeZone: 'UTC' });
    }
    hourFmt.set(loc, f);
  }
  return f.format(new Date(Date.UTC(2026, 0, 1, ((h % 24) + 24) % 24, 0)));
}

/** A wall hour with minutes ("19:00", "7:00 PM"). */
export function fmtHourFull(h: number): string {
  try {
    return new Intl.DateTimeFormat(outletLocale(), { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 0, 1, ((h % 24) + 24) % 24, 0)));
  } catch {
    return String(h).padStart(2, '0') + ':00';
  }
}

/** Seconds as a length of time in words ("8 min 42 s", "1 h 05 min"). */
export function fmtSecs(s: number): string {
  return seconds(s);
}

/** A share in basis points as a percentage ("42%", "4.5%"). */
export function fmtShare(bp: number): string {
  const v = bp / 100;
  return (v >= 10 || v === 0 ? Math.round(v) : Math.round(v * 10) / 10).toLocaleString(outletLocale()) + '%';
}

/** Money for an axis or a tile: compact ("RM 1.2K"). */
export function moneyShort(minor: number, currency: string): string {
  return formatMoney(minor, currency, { compact: true });
}

/** Money in full ("RM 1,234.50"). */
export function money(minor: number, currency: string): string {
  return formatMoney(minor, currency);
}

/** A count in the outlet's locale. */
export function count(n: number): string {
  return Math.round(n).toLocaleString(outletLocale());
}

/** The change from `prev` to `now` in percent (null when there is nothing to compare with). */
export function changePct(now: number, prev: number): number | null {
  if (prev === 0) return null;
  return ((now - prev) / Math.abs(prev)) * 100;
}
