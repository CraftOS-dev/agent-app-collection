/**
 * Numbers and days as people read them (copied from Venture OS, trimmed).
 * Every figure on screen goes through these helpers (mono, tabular, in
 * components):
 *
 *   num(12450)                    "12,450"
 *   plural(3, 'person', 'people') "3 people"
 *   fmtDay('2026-11-16')          "16 Nov" (this year) or "16 Nov 2027"
 *   relDay('2026-11-14')          "in 2 days" / "today" / "3 days ago"
 *   ago('2026-11-12 08:02:09Z')   "5 min ago"
 *   time('2026-11-12 08:02:09Z')  "17:02" in the user's zone
 *   when(ts)                      "today 14:20" (really today), "Mon 09:00", "26 Nov 09:00"
 *
 * Days are 'YYYY-MM-DD' text in the user's zone (`_day`) and are never
 * shifted by the browser's zone. Timestamps are PocketBase UTC dates (`_at`)
 * read in the user's zone (settings.timezone, set once from the browser).
 */

let zone: string | undefined;

/** The user's time zone from settings ('' = the browser's). */
export function setZone(z: string): void {
  zone = z !== '' ? z : undefined;
  zoneFmt.clear();
}

/** The browser's zone (setup.init sends it once). */
export function browserZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return '';
  }
}

/* ---------------------------------------------------------------- numbers */

function group(digits: string): string {
  let out = '';
  for (let i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 === 0) out += ',';
    out += digits.charAt(i);
  }
  return out;
}

/** "3.2K", "12" */
export function compact(n: number | null | undefined, digits = 1): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '';
  const a = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  const fix = (v: number): string => {
    const t = v.toFixed(digits);
    return t.includes('.') ? t.replace(/\.?0+$/, '') : t;
  };
  if (a >= 1e6) return sign + fix(a / 1e6) + 'M';
  if (a >= 1e3) return sign + fix(a / 1e3) + 'K';
  return sign + fix(a);
}

/** A plain number with grouping ("12,450"; at most `digits` decimals). */
export function num(n: number | null | undefined, digits = 0): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '';
  const neg = n < 0;
  const fixed = Math.abs(n).toFixed(digits);
  const [i = '0', f = ''] = fixed.split('.');
  const trimmed = f.replace(/0+$/, '');
  return (neg ? '-' : '') + group(i) + (trimmed !== '' ? '.' + trimmed : '');
}

/** A percent already in percent units: 12.5 -> "12.5%". */
export function pct(v: number | null | undefined, digits = 1): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '';
  return num(v, digits) + '%';
}

export function plural(n: number, one: string, other?: string): string {
  return `${num(n)} ${Math.abs(n) === 1 ? one : (other ?? one + 's')}`;
}

/* ------------------------------------------------------------------- days */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function isDay(v: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(v);
}

/** A 'YYYY-MM-DD' day as a local Date at noon (never shifted by zones). */
export function dateOf(day: string): Date {
  const [y = 1970, m = 1, d = 1] = day.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

export function dayKey(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function ms(ts: string): number {
  const n = Date.parse(ts.includes('T') ? ts : ts.replace(' ', 'T'));
  return Number.isNaN(n) ? 0 : n;
}

const zoneFmt = new Map<string, Intl.DateTimeFormat>();
function partsIn(n: number): { day: string; hh: number; mm: number } {
  const z = zone ?? browserZone();
  let f = zoneFmt.get(z);
  if (f === undefined) {
    try {
      f = new Intl.DateTimeFormat('en-CA', { timeZone: z, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    } catch {
      f = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    }
    zoneFmt.set(z, f);
  }
  const p = f.formatToParts(new Date(n));
  const g = (k: string): string => p.find((x) => x.type === k)?.value ?? '';
  return { day: `${g('year')}-${g('month')}-${g('day')}`, hh: Number(g('hour')), mm: Number(g('minute')) };
}

/** A timestamp's day and minutes from midnight in the user's zone (now when no timestamp is given). */
export function clockOf(ts?: string | number): { day: string; min: number } {
  const p = partsIn(ts === undefined ? Date.now() : typeof ts === 'number' ? ts : ms(ts));
  return { day: p.day, min: p.hh * 60 + p.mm };
}

/** Today in the user's zone. */
export function today(): string {
  return partsIn(Date.now()).day;
}

/** The user-zone day of a timestamp (a day comes back as it is). */
export function dayOf(v: string | null | undefined): string {
  if (v === null || v === undefined || v === '') return '';
  if (isDay(v)) return v;
  const n = ms(v);
  return n === 0 ? '' : partsIn(n).day;
}

export function addDays(day: string, n: number): string {
  const d = dateOf(day);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((dateOf(b).getTime() - dateOf(a).getTime()) / 86400000);
}

export function weekday(day: string): string {
  return WEEKDAYS[dateOf(day).getDay()] ?? '';
}

/** "16 Nov" this year, "16 Nov 2027" otherwise; `weekday` adds "Mon ". */
export function fmtDay(v: string | null | undefined, o: { year?: 'auto' | 'always' | undefined; weekday?: boolean | undefined } = {}): string {
  const day = dayOf(v);
  if (day === '') return '';
  const [y = '', m = '', d = ''] = day.split('-');
  const showYear = o.year === 'always' || y !== today().slice(0, 4);
  const wd = o.weekday === true ? weekday(day) + ' ' : '';
  return wd + `${Number(d)} ${MONTHS[Number(m) - 1] ?? ''}` + (showYear ? ` ${y}` : '');
}

/** The time of a timestamp in the user's zone: "14:05". */
export function time(ts: string | null | undefined): string {
  if (ts === null || ts === undefined || ts === '') return '';
  const n = ms(ts);
  if (n === 0) return '';
  const { hh, mm } = partsIn(n);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/** "today", "tomorrow", "in 3 days", "yesterday", "3 days ago" */
export function relDay(v: string | null | undefined): string {
  const day = dayOf(v);
  if (day === '') return '';
  const n = daysBetween(today(), day);
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  if (n > 0) return n < 60 ? `in ${n} days` : fmtDay(day);
  return -n < 60 ? `${-n} days ago` : fmtDay(day);
}

/**
 * A moment with its day, always: "today 14:20" only when it is today in the user's zone, "Mon 09:00"
 * within the week either side, "26 Nov 09:00" further out (with the year when it is another year).
 */
export function when(ts: string | null | undefined): string {
  if (ts === null || ts === undefined || ts === '') return '';
  const day = dayOf(ts);
  if (day === '') return '';
  const n = daysBetween(today(), day);
  const t = time(ts);
  if (n === 0) return `today ${t}`;
  if (Math.abs(n) < 7) return `${weekday(day)} ${t}`;
  return `${fmtDay(day)} ${t}`;
}

/** "now", "5 min ago", "3 h ago", "2 days ago", then the day. */
export function ago(ts: string | null | undefined): string {
  if (ts === null || ts === undefined || ts === '') return '';
  const n = ms(ts);
  if (n === 0) return '';
  const s = Math.max(0, (Date.now() - n) / 1000);
  if (s < 50) return 'now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  if (s < 86400 * 7) return Math.round(s / 86400) === 1 ? '1 day ago' : `${Math.round(s / 86400)} days ago`;
  return fmtDay(ts);
}

/* ------------------------------------------------------------------ names */

/** Two letters for a letter avatar ("Acme Robotics" -> "AR", "maya" -> "MA"). */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter((w) => w !== '');
  if (words.length === 0) return '?';
  if (words.length === 1) return (words[0] ?? '').slice(0, 2).toUpperCase();
  return ((words[0] ?? '').charAt(0) + (words[words.length - 1] ?? '').charAt(0)).toUpperCase();
}

/** "not_now" -> "Not now" */
export function humanize(code: string): string {
  const s = code.replace(/[_-]+/g, ' ').trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}
