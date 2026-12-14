/**
 * Words for numbers and times. Every count says what it counts ("1,240
 * subscribers", "3 emails"), never a bare figure.
 */

const NF = new Intl.NumberFormat();

export function num(n: number): string {
  return NF.format(n);
}

/** "1 subscriber", "1,240 subscribers". */
export function count(n: number, one: string, many?: string): string {
  return `${NF.format(n)} ${n === 1 ? one : many ?? `${one}s`}`;
}

/** "12.5%" (one decimal, none when whole). */
export function pct(v: number | null | undefined): string {
  if (v === null || v === undefined || !isFinite(v)) return '—';
  const r = Math.round(v * 10) / 10;
  return `${r % 1 === 0 ? r.toFixed(0) : r.toFixed(1)}%`;
}

/** A share of a whole: "34%". */
export function share(part: number, whole: number): string {
  return whole > 0 ? pct((part / whole) * 100) : '—';
}

export function compact(n: number): string {
  return new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(n);
}

function dateOf(v: string | number | Date): Date | null {
  if (v === '' || v === null || v === undefined) return null;
  const d = v instanceof Date ? v : new Date(typeof v === 'string' ? v.replace(' ', 'T') : v);
  return isFinite(d.getTime()) ? d : null;
}

/* ------------------------------------------------------------ time zone */

/**
 * Every date on the screens is shown, and every date the person picks is read,
 * in the newsletter's time zone (Settings, Sender), not the browser's: the
 * schedule follows one clock wherever the screens are opened.
 */
let ZONE: string | undefined;

export function setZone(z: string | undefined): void {
  if (z === undefined || z === '') {
    ZONE = undefined;
    return;
  }
  try {
    new Intl.DateTimeFormat(undefined, { timeZone: z });
    ZONE = z;
  } catch {
    ZONE = undefined;
  }
}

export function zone(): string {
  return ZONE ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC';
}

/** "Pacific Time" for America/Los_Angeles; the city when the browser has no name for it. */
export function zoneLabel(z: string = zone()): string {
  for (const style of ['longGeneric', 'long'] as const) {
    try {
      const n = new Intl.DateTimeFormat(undefined, { timeZone: z, timeZoneName: style }).formatToParts(new Date()).find((p) => p.type === 'timeZoneName')?.value;
      if (n !== undefined && !/^GMT[+-]/.test(n)) return n;
    } catch {
      /* try the next style */
    }
  }
  return z.split('/').pop()?.replace(/_/g, ' ') ?? z;
}

type Parts = { y: number; mo: number; d: number; h: number; mi: number };

function partsOf(d: Date): Parts {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: zone(), year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(d);
  const n = (t: string): number => Number(f.find((p) => p.type === t)?.value ?? 0);
  return { y: n('year'), mo: n('month'), d: n('day'), h: n('hour') % 24, mi: n('minute') };
}

/** "2026-12-13": the day a moment falls on, in the newsletter's zone. */
export function dayKey(v: string | number | Date): string {
  const d = dateOf(v);
  if (d === null) return '';
  const p = partsOf(d);
  const z = (x: number): string => String(x).padStart(2, '0');
  return `${p.y}-${z(p.mo)}-${z(p.d)}`;
}

/** The wall-clock hour and minute of a moment in the newsletter's zone. */
export function clockOf(v: string | number | Date): { h: number; mi: number } {
  const d = dateOf(v);
  if (d === null) return { h: 9, mi: 0 };
  const p = partsOf(d);
  return { h: p.h, mi: p.mi };
}

/** The moment a wall-clock time in the newsletter's zone stands for. */
export function zonedTime(y: number, mo: number, d: number, h = 0, mi = 0): Date {
  const want = Date.UTC(y, mo - 1, d, h, mi);
  let t = want;
  // Two passes settle daylight-saving edges.
  for (let i = 0; i < 2; i++) {
    const p = partsOf(new Date(t));
    t += want - Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi);
  }
  return new Date(t);
}

/** Minutes the newsletter's zone is ahead of UTC right now (Home's days follow it). */
export function zoneOffset(): number {
  const now = new Date();
  now.setSeconds(0, 0);
  const p = partsOf(now);
  return Math.round((Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi) - now.getTime()) / 60000);
}

const base = (): Intl.DateTimeFormatOptions => (ZONE !== undefined ? { timeZone: ZONE } : {});
const sameYear = (d: Date): boolean => partsOf(d).y === partsOf(new Date()).y;

/** "12 Dec", or "12 Dec 2025" in another year. A bare "2026-12-07" is a calendar day, shown as is. */
export function day(v: string | number | Date): string {
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
    const d = new Date(`${v}T12:00:00Z`);
    const thisYear = Number(v.slice(0, 4)) === partsOf(new Date()).y;
    return d.toLocaleDateString(undefined, { timeZone: 'UTC', day: 'numeric', month: 'short', ...(thisYear ? {} : { year: 'numeric' }) });
  }
  const d = dateOf(v);
  if (d === null) return '';
  return d.toLocaleDateString(undefined, { ...base(), day: 'numeric', month: 'short', ...(sameYear(d) ? {} : { year: 'numeric' }) });
}

/** "Fri 12 Dec, 9:00 AM". */
export function when(v: string | number | Date): string {
  const d = dateOf(v);
  if (d === null) return '';
  return d.toLocaleString(undefined, { ...base(), weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', ...(sameYear(d) ? {} : { year: 'numeric' }) });
}

export function time(v: string | number | Date): string {
  const d = dateOf(v);
  return d === null ? '' : d.toLocaleTimeString(undefined, { ...base(), hour: 'numeric', minute: '2-digit' });
}

/** "just now", "5 min ago", "3 h ago", "yesterday", "4 days ago", else the day. */
export function ago(v: string | number | Date): string {
  const d = dateOf(v);
  if (d === null) return '';
  const s = Math.round((Date.now() - d.getTime()) / 1000);
  if (s < 0) return until(v);
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  if (s < 172800) return 'yesterday';
  if (s < 7 * 86400) return `${Math.round(s / 86400)} days ago`;
  return day(d);
}

/** "in 5 min", "in 3 h", "tomorrow 9:00 AM", else the date and time. */
export function until(v: string | number | Date): string {
  const d = dateOf(v);
  if (d === null) return '';
  const s = Math.round((d.getTime() - Date.now()) / 1000);
  if (s <= 0) return 'now';
  if (s < 60) return `in ${s} s`;
  if (s < 3600) return `in ${Math.round(s / 60)} min`;
  if (s < 6 * 3600) return `in ${Math.round(s / 3600)} h`;
  if (dayKey(d) === dayKey(new Date())) return `today ${time(d)}`;
  if (dayKey(d) === dayKey(new Date(Date.now() + 86400000))) return `tomorrow ${time(d)}`;
  return when(d);
}

/** A wall-clock time in the newsletter's zone, for <input type="datetime-local">. */
export function localInput(v: Date): string {
  const p = partsOf(v);
  const z = (n: number): string => String(n).padStart(2, '0');
  return `${p.y}-${z(p.mo)}-${z(p.d)}T${z(p.h)}:${z(p.mi)}`;
}

/** Read a datetime-local value as a time in the newsletter's zone. */
export function fromLocalInput(s: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(s);
  if (m === null) return null;
  return zonedTime(Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5]));
}

export function bytes(n: number): string {
  if (n < 1024) return '1 KB';
  // Whole kilobytes and megabytes: a file size, not a byte count.
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '')).toUpperCase();
}

export const STATUS_WORD: Record<string, string> = {
  draft: 'Draft',
  scheduled: 'Scheduled',
  sending: 'Sending',
  paused: 'Paused',
  sent: 'Sent',
  stopped: 'Stopped',
  pending: 'Waiting to confirm',
  subscribed: 'Subscribed',
  unsubscribed: 'Unsubscribed',
  bounced: 'Bounced',
  complained: 'Marked as spam',
};

export const SOURCE_WORD: Record<string, string> = {
  manual: 'Added by you',
  agent: 'Added by your agent',
  import: 'Imported',
  form: 'Signup form',
  reply: 'Asked by email',
};
