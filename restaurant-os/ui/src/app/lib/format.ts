/**
 * Days, times, numbers and names as people read them. Days travel as
 * 'YYYY-MM-DD' text and are never shifted by the browser's time zone (they
 * are read at noon). Timestamps are PocketBase UTC dates ("2026-11-04 08:02:09.874Z").
 *
 * Everything follows the current outlet (BUILD_SPEC 0.3): its locale decides
 * the date order, month names, the 12 or 24 hour clock and the number marks;
 * its time zone decides which day and which hour a timestamp falls on. The
 * session sets both (lib/auth.tsx); every module formats with these helpers
 * only (fmtDay, fmtRange, fmtMonth, fmtDateTime, time, ago, relDay, number),
 * never toLocaleDateString, never an ISO day on screen.
 *
 *   fmtDay('2026-11-16')                 en-GB "16 Nov"   en-US "Nov 16"   ja-JP "11月16日"
 *   fmtDay('2026-11-16', { year: 'always', weekday: true })
 *   time('2026-11-16 06:05:00.000Z')     the hour in the outlet's time zone ("14:05", "2:05 PM")
 *   today()                              the outlet's trading day (the shell's), 'YYYY-MM-DD'
 */
import { language, onLanguage, setDigitShaper, t, tn } from './i18n.ts';

/* --------------------------------------------------------------- locale */

let outletLoc: string | undefined;
let locale: string | undefined;
let zone: string | undefined;
let trading = '';
let version = 0;

/*
 * Arabic digits follow the country's own convention (CLDR): Eastern Arabic
 * digits (U+0660 to U+0669) in Saudi Arabia, Egypt, the Levant, Iraq and most
 * of the Gulf; Western digits in the UAE, the Maghreb, plain `ar` and Arabic
 * at an outlet outside the Arab world (the country's own digits).
 */
const EASTERN_ARABIC = new Set(['SA', 'EG', 'QA', 'KW', 'BH', 'OM', 'JO', 'LB', 'IQ', 'SY', 'YE', 'SD', 'PS', 'KM', 'DJ', 'SO', 'ER', 'TD', 'MR']);

/**
 * The locale screens format with: the outlet's locale, in the language people
 * read now. English copy keeps the outlet's own locale (a German outlet shows
 * "8,90 €" and German day names, as before); another language takes the
 * outlet's region ('ms' at an 'en-MY' outlet formats as 'ms-MY', Arabic at
 * 'en-SA' as 'ar-SA'), with its digits chosen above.
 */
export function formatLocaleFor(outlet: string | undefined, lang: string): string | undefined {
  const base = outlet === undefined || outlet === '' ? undefined : outlet;
  if (lang === 'en' || lang === '') return base;
  const parts = (base ?? '').split('-');
  const region = parts.length > 1 && /^[A-Za-z]{2}$/.test(parts[parts.length - 1] ?? '') ? (parts[parts.length - 1] ?? '').toUpperCase() : '';
  let loc = (parts[0] ?? '').toLowerCase() === lang && base !== undefined ? base : region !== '' ? `${lang}-${region}` : lang;
  if (lang === 'ar') loc += EASTERN_ARABIC.has(region) ? '-u-nu-arab' : '-u-nu-latn';
  try {
    return Intl.DateTimeFormat.supportedLocalesOf([loc]).length > 0 ? loc : lang;
  } catch {
    return base;
  }
}

/** Western digits to the current locale's digits (for numbers written into copy). */
let digitMap: string[] | null = null;
function shapeDigits(s: string): string {
  const m = digitMap;
  return m === null ? s : s.replace(/[0-9]/g, (d) => m[Number(d)] ?? d);
}

function relocale(): void {
  let next = formatLocaleFor(outletLoc, language());
  try {
    new Intl.DateTimeFormat(next, { timeZone: zone });
  } catch {
    next = undefined;
  }
  locale = next;
  const zero = new Intl.NumberFormat(locale, { useGrouping: false }).format(0);
  if (zero === '0') digitMap = null;
  else {
    const f = new Intl.NumberFormat(locale, { useGrouping: false });
    digitMap = Array.from({ length: 10 }, (_, i) => f.format(i));
  }
  setDigitShaper(digitMap === null ? null : shapeDigits);
  cache.clear();
  version++;
}

/** The session sets the outlet's locale, time zone and trading day ('' = the browser's own). */
export function setOutletFormat(loc: string, tz: string, tradingDay = ''): void {
  const nextLoc = loc === '' ? undefined : loc;
  const nextZone = tz === '' ? undefined : tz;
  if (nextLoc === outletLoc && nextZone === zone && tradingDay === trading) return;
  // A locale or zone the browser does not know falls back to its own.
  try {
    new Intl.DateTimeFormat(nextLoc, { timeZone: nextZone });
    outletLoc = nextLoc;
    zone = nextZone;
  } catch {
    outletLoc = undefined;
    zone = undefined;
  }
  trading = tradingDay;
  relocale();
}

onLanguage(relocale);

/** Typed digits in any script (Eastern Arabic, Persian) as ASCII digits and marks, for parsing what people type. */
export function latinDigits(s: string): string {
  return s
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\u066b/g, '.')
    .replace(/\u066c/g, ',');
}

/** The outlet's locale (undefined = the browser's), for Intl calls a module makes itself. */
export function outletLocale(): string | undefined {
  return locale;
}

/** The outlet's time zone (undefined = the browser's). */
export function outletZone(): string | undefined {
  return zone;
}

/** Changes when the locale or zone changes (a key for memoised text). */
export function formatVersion(): number {
  return version;
}

const cache = new Map<string, Intl.DateTimeFormat>();
function fmt(key: string, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  let f = cache.get(key);
  if (f === undefined) {
    try {
      f = new Intl.DateTimeFormat(locale, opts);
    } catch {
      f = new Intl.DateTimeFormat(undefined, { ...opts, timeZone: undefined });
    }
    cache.set(key, f);
  }
  return f;
}

/* ------------------------------------------------------------------ days */

export function ms(v: string | null | undefined): number {
  if (v === undefined || v === null || v === '') return 0;
  const s = v.length === 10 ? v + 'T12:00:00' : v.replace(' ', 'T');
  const n = Date.parse(s);
  return Number.isFinite(n) ? n : 0;
}

/** The calendar day of a moment in the outlet's time zone: "2026-11-05". */
function dayIn(n: number): string {
  const p = fmt('day-key', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', calendar: 'gregory', numberingSystem: 'latn' }).formatToParts(new Date(n));
  const g = (k: string): string => p.find((x) => x.type === k)?.value ?? '';
  return `${g('year')}-${g('month')}-${g('day')}`;
}

/** The calendar day now at the outlet. */
export function calendarToday(): string {
  return dayIn(Date.now());
}

/** The outlet's trading day (it honours the cutoff: 01:30 still belongs to yesterday's service). */
export function today(): string {
  return trading !== '' ? trading : calendarToday();
}

/** The calendar day of a timestamp at the outlet (a 'YYYY-MM-DD' day comes back as it is). */
export function dayOf(v: string | null | undefined): string {
  if (v === null || v === undefined || v === '') return '';
  if (v.length === 10) return v;
  const n = ms(v);
  return n === 0 ? '' : dayIn(n);
}

/** A calendar day key: "2026-11-04". Without a date: the outlet's trading day. */
export function dayKey(d?: Date): string {
  if (d === undefined) return today();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function isDay(v: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + 'T12:00:00'));
}

export function dateOf(day: string): Date {
  return new Date(day + 'T12:00:00');
}

export function addDays(day: string, n: number): string {
  const d = dateOf(day);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}

export function addMonths(day: string, n: number): string {
  const d = dateOf(day);
  const want = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(want, last));
  return dayKey(d);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((dateOf(b).getTime() - dateOf(a).getTime()) / 86400000);
}

export function startOfMonth(day: string): string {
  return day.slice(0, 8) + '01';
}

/** A day key as the UTC noon of that day, so formatting in 'UTC' never shifts it. */
function utcNoon(day: string): Date {
  return new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)), 12));
}

/** The order the locale writes a numeric date in (for typed days). */
export type DateOrder = 'dmy' | 'mdy' | 'ymd';
export function dateOrder(): { order: DateOrder } {
  const parts = fmt('order', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(utcNoon('2026-11-22'));
  const seq = parts.filter((p) => p.type === 'year' || p.type === 'month' || p.type === 'day').map((p) => p.type[0]);
  const s = seq.join('');
  return { order: s === 'mdy' ? 'mdy' : s.startsWith('y') ? 'ymd' : 'dmy' };
}

/** A day in the outlet's style: "16 Nov" (the year when it is not this year, unless asked). Takes a day or a timestamp. */
export function fmtDay(day: string | null | undefined, opts: { year?: 'always' | 'auto' | 'never'; weekday?: boolean } = {}): string {
  if (day === null || day === undefined || day === '') return '';
  const key = day.length > 10 ? dayOf(day) : day;
  if (!isDay(key)) return day;
  const showYear = opts.year === 'always' || (opts.year !== 'never' && key.slice(0, 4) !== today().slice(0, 4));
  const o: Intl.DateTimeFormatOptions = { timeZone: 'UTC', day: 'numeric', month: 'short' };
  if (showYear) o.year = 'numeric';
  if (opts.weekday === true) o.weekday = 'short';
  return fmt(`day|${showYear ? 1 : 0}|${opts.weekday === true ? 1 : 0}`, o).format(utcNoon(key));
}

/** The separator Intl puts between the two ends of a range: a dash, sometimes with (thin) spaces ("16\u201318", "Oct 28 \u2013 Nov 3", "12.\u201318."). */
const RANGE_DASH = /[\s\u2009\u202f]*[\u2012\u2013\u2014][\s\u2009\u202f]*/;

/**
 * Two days in the locale's own shape ("16 to 18 Nov", "Nov 16 to 18"): Intl
 * lays the range out (what the two ends share is written once) and its dash
 * between the ends becomes the word "to" (BUILD_SPEC 0.2: no en or em dashes).
 */
export function fmtRange(from: string, to: string): string {
  if (from === '' && to === '') return '';
  if (to === '' || from === to) return fmtDay(from);
  if (from === '') return t('format.until', { day: fmtDay(to) });
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  const showYear = !sameYear || to.slice(0, 4) !== today().slice(0, 4);
  try {
    const f = fmt(`range|${showYear ? 1 : 0}`, { timeZone: 'UTC', day: 'numeric', month: 'short', ...(showYear ? { year: 'numeric' as const } : {}) }) as Intl.DateTimeFormat & { formatRangeToParts?: (a: Date, b: Date) => { type: string; value: string; source?: string }[] };
    if (typeof f.formatRangeToParts === 'function') {
      const parts = f.formatRangeToParts(utcNoon(from), utcNoon(to));
      const out = parts.map((p) => (p.type === 'literal' && p.source === 'shared' ? p.value.replace(RANGE_DASH, ` ${t('format.to')} `) : p.value)).join('');
      if (!/[\u2013\u2014]/.test(out)) return out;
    }
  } catch {
    /* older engines */
  }
  return t('format.range', { from: fmtDay(from, { year: showYear ? 'always' : 'never' }), to: fmtDay(to, { year: showYear ? 'always' : 'never' }) });
}

/** A month: "Nov 2026". */
export function fmtMonth(month: string): string {
  if (month === '') return '';
  const key = month.length === 7 ? month + '-01' : month;
  return fmt('month', { timeZone: 'UTC', month: 'short', year: 'numeric' }).format(utcNoon(key));
}

export function weekday(day: string, style: 'narrow' | 'short' | 'long' = 'short'): string {
  return fmt(`wd|${style}`, { timeZone: 'UTC', weekday: style }).format(utcNoon(day));
}

export function monthName(month: number, style: 'short' | 'long' = 'long'): string {
  return fmt(`mn|${style}`, { timeZone: 'UTC', month: style }).format(utcNoon(`2026-${String(month).padStart(2, '0')}-15`));
}

/* ---------------------------------------------------------------- times */

/** A clock time at the outlet: from a timestamp, or "HH:MM" text as it is written ("14:05" or "2:05 PM" by the locale). */
export function time(v: string): string {
  if (/^\d{1,2}:\d{2}$/.test(v)) {
    const [h, m] = v.split(':').map(Number);
    return fmt('hm-plain', { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' }).format(new Date(Date.UTC(2026, 0, 1, h ?? 0, m ?? 0)));
  }
  const n = ms(v);
  if (n === 0) return '';
  return fmt('hm', { timeZone: zone, hour: 'numeric', minute: '2-digit' }).format(new Date(n));
}

/** A clock with seconds at the outlet, for a live clock on a device ("14:05"). */
export function clock(now: Date = new Date()): string {
  return fmt('clock', { timeZone: zone, hour: 'numeric', minute: '2-digit' }).format(now);
}

/** A timestamp as its day and time at the outlet: "16 Nov, 14:05". */
export function fmtDateTime(v: string | null | undefined): string {
  const n = ms(v);
  if (n === 0) return '';
  return t('format.day_time', { day: fmtDay(dayOf(v)), time: time(v ?? '') });
}

/**
 * A table's label as words: a short code ("T24", "12", "B3") reads "Table T24"; a label that already
 * names itself ("Patio 3", "Window booth") stays as it is.
 */
export function tableName(label: string): string {
  if (label === '') return '';
  return /[A-Za-zÀ-￿]{4,}/.test(label) ? label : t('format.table', { label });
}

/** "just now", "5 min ago", "3 h ago", "yesterday", "12 Oct". */
export function ago(v: string | null | undefined): string {
  const n = ms(v);
  if (n === 0) return '';
  const s = Math.max(0, (Date.now() - n) / 1000);
  if (s < 45) return t('format.just_now');
  if (s < 3600) return t('format.min_ago', { n: Math.round(s / 60) });
  if (s < 86400) return t('format.h_ago', { n: Math.round(s / 3600) });
  if (s < 172800) return t('format.yesterday');
  if (s < 7 * 86400) return t('format.days_ago', { n: Math.floor(s / 86400) });
  return fmtDay(v ?? '');
}

/** "today", "tomorrow", "in 3 days", "2 days ago" for a day. */
export function relDay(day: string, from = today()): string {
  if (day === '') return '';
  const n = daysBetween(from, day);
  if (n === 0) return t('format.today');
  if (n === 1) return t('format.tomorrow');
  if (n === -1) return t('format.yesterday');
  if (n > 1) return tn('format.in_days', n);
  return tn('format.days_before', -n);
}

/** Seconds as a length of time in words: "8 min 42 s", "45 s", "1 h 5 min" (never "8:42", which reads as a clock time). */
export function seconds(v: number | null | undefined): string {
  const s = Math.max(0, Math.round(v ?? 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return m === 0 ? t('format.h', { h }) : t('format.hm', { h, m });
  if (m === 0) return t('format.s', { s: sec });
  return sec === 0 ? t('format.m', { m }) : t('format.ms', { m, s: sec });
}

/** Minutes as "1 h 20 min". */
export function minutes(v: number | null | undefined): string {
  if (v === null || v === undefined) return '';
  const h = Math.floor(Math.abs(v) / 60);
  const m = Math.round(Math.abs(v) - h * 60);
  const sign = v < 0 ? '-' : '';
  if (h === 0) return sign + t('format.m', { m });
  return sign + (m === 0 ? t('format.h', { h }) : t('format.hm', { h, m }));
}

export function pad2(n: number): string {
  return String(Math.max(0, Math.round(n))).padStart(2, '0');
}

/* -------------------------------------------------------------- numbers */

/** A number in the outlet's locale ("1,250", "1.250", "1 250"). */
export function number(n: number | null | undefined, digits = 0): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '';
  return n.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** Basis points as a percentage ("6%", "8.25%"): rates travel as rate_bp (600 = 6.00%). */
export function percentBp(bp: number | null | undefined): string {
  if (bp === null || bp === undefined || !Number.isFinite(bp)) return '';
  return (bp / 10000).toLocaleString(locale, { style: 'percent', maximumFractionDigits: 3 });
}

/* ---------------------------------------------------------------- names */

/** Two letters for an avatar, in the name's own order. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter((x) => x !== '');
  if (parts.length === 0) return '?';
  const chars = (s: string): string => Array.from(s)[0] ?? '';
  if (parts.length === 1) return Array.from(parts[0] ?? '').slice(0, 2).join('').toUpperCase();
  return (chars(parts[0] ?? '') + chars(parts[parts.length - 1] ?? '')).toUpperCase();
}

/** Lower-case words for status enums ("on_hold" -> "On hold"). */
export function humanize(v: string): string {
  if (v === '') return '';
  const s = v.replace(/[_-]+/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

relocale();
