/**
 * Money on screen. Storage is always integer minor units with the currency
 * code beside it; the exponent decides the decimals (JPY 0, KWD 3, most 2).
 * Display uses Intl with the current outlet's locale; input accepts either
 * decimal mark when it is unambiguous ("14.90" and "14,90"), grouping
 * between thousands, and never floats.
 *
 * 'auto' (default) shows the narrow symbol ("RM 12.50", "$12.50") for the
 * current outlet's currency while every amount on the screen is in it, and
 * the ISO code otherwise (two outlets in SGD and USD would both read "$").
 * 'code' and 'symbol' force one; 'none' drops the currency.
 *
 *   formatMoney(1250, 'MYR')                       -> "RM 12.50" at a Malaysian outlet
 *   formatMoney(250000, 'JPY', { display: 'code' }) -> "JPY 250,000"
 *   parseMoney('12,345.6', 'MYR')                  -> 1234560
 *   parseMoney('14,90', 'MYR'), parseMoney('14.90', 'EUR') -> 1490 in any locale
 *   parseMoney('abc', 'MYR')                       -> null
 */
import { latinDigits, outletLocale } from './format.ts';

const EXPONENT: Record<string, number> = {
  JPY: 0,
  KRW: 0,
  VND: 0,
  CLP: 0,
  ISK: 0,
  UGX: 0,
  XAF: 0,
  XOF: 0,
  PYG: 0,
  KWD: 3,
  BHD: 3,
  OMR: 3,
  JOD: 3,
  TND: 3,
  LYD: 3,
  IQD: 3,
};

/** Digits after the decimal mark that storage keeps for a currency. */
export function exponent(currency: string): number {
  return EXPONENT[currency.toUpperCase()] ?? 2;
}

/** Digits shown (IDR is stored with 2 but shown with none). */
function shownDigits(currency: string): number {
  if (currency.toUpperCase() === 'IDR') return 0;
  return exponent(currency);
}

/** Major units as a number, for charts only (never for sums that are stored). */
export function toMajor(minor: number, currency: string): number {
  return minor / 10 ** exponent(currency);
}

/* ------------------------------------------------ which currencies are shown */

let reporting = '';
const onScreen = new Map<string, number>();
let screen = 0;
const screenSubs = new Set<() => void>();

function bump(): void {
  screen++;
  for (const fn of screenSubs) fn();
}

/** The current outlet's currency (set by the session when the shell loads). */
export function setReportingCurrency(currency: string): void {
  const c = currency.toUpperCase();
  if (c === reporting) return;
  reporting = c;
  bump();
}

/** A <Money> on screen says its currency; the returned function takes it back. */
export function showCurrency(currency: string): () => void {
  const c = currency.toUpperCase();
  if (c === '') return () => undefined;
  const n = onScreen.get(c) ?? 0;
  onScreen.set(c, n + 1);
  if (n === 0) bump();
  return () => {
    const m = (onScreen.get(c) ?? 1) - 1;
    if (m <= 0) {
      onScreen.delete(c);
      bump();
    } else onScreen.set(c, m);
  };
}

/** For useSyncExternalStore: changes when the set of shown currencies (or the reporting one) changes. */
export function subscribeCurrencies(fn: () => void): () => void {
  screenSubs.add(fn);
  return () => {
    screenSubs.delete(fn);
  };
}
export function currenciesVersion(): number {
  return screen;
}

/** 'auto': the symbol only for the reporting currency while it is the only one on screen. */
function autoStyle(currency: string): 'symbol' | 'code' {
  const c = currency.toUpperCase();
  if (reporting === '' || c !== reporting) return 'code';
  for (const other of onScreen.keys()) if (other !== c) return 'code';
  return 'symbol';
}

const fmtCache = new Map<string, Intl.NumberFormat>();

function formatter(currency: string, style: 'symbol' | 'code' | 'none', compact: boolean): Intl.NumberFormat {
  const key = `${outletLocale() ?? ''}|${currency}|${style}|${compact ? 1 : 0}`;
  let f = fmtCache.get(key);
  if (f === undefined) {
    const digits = shownDigits(currency);
    try {
      f =
        style === 'none'
          ? new Intl.NumberFormat(outletLocale(), { minimumFractionDigits: compact ? 0 : digits, maximumFractionDigits: compact ? 1 : digits, notation: compact ? 'compact' : 'standard' })
          : new Intl.NumberFormat(outletLocale(), {
              style: 'currency',
              currency,
              currencyDisplay: style === 'code' ? 'code' : 'narrowSymbol',
              minimumFractionDigits: compact ? 0 : digits,
              maximumFractionDigits: compact ? 1 : digits,
              notation: compact ? 'compact' : 'standard',
            });
    } catch {
      f = new Intl.NumberFormat(outletLocale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
    }
    fmtCache.set(key, f);
  }
  return f;
}

export type MoneyDisplay = 'auto' | 'code' | 'symbol' | 'none';

export interface MoneyFormat {
  /** 'auto' (default, see the top), 'code' "MYR 1,200.00", 'symbol' "RM 1,200.00", 'none' "1,200.00". */
  display?: MoneyDisplay | undefined;
  /** "RM 1.2K" for chart axes and tiles. */
  compact?: boolean | undefined;
  /** Show a + on positive values (variances). */
  sign?: boolean | undefined;
}

export function formatMoney(minor: number | null | undefined, currency: string, f: MoneyFormat = {}): string {
  if (minor === null || minor === undefined || !Number.isFinite(minor)) return '';
  const cur = currency === '' ? 'USD' : currency;
  const major = minor / 10 ** exponent(cur);
  const want = f.display ?? 'auto';
  const style = currency === '' ? 'none' : want === 'auto' ? autoStyle(cur) : want;
  const text = formatter(cur, style, f.compact === true).format(major);
  return f.sign === true && minor > 0 ? `+${text}` : text;
}

/**
 * A canonical major-unit string from the server or a link ("6500.00", "-12.5",
 * "250000") to minor units, whatever the viewer's locale. Null when it is not
 * one or has more decimals than the currency keeps.
 */
export function minorFromMajor(text: string, currency: string): number | null {
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text.trim());
  if (m === null) return null;
  const e = exponent(currency);
  const frac = (m[3] ?? '').replace(/0+$/, '');
  if (frac.length > e) return null;
  const n = Number((m[2] ?? '0') + frac.padEnd(e, '0'));
  if (!Number.isSafeInteger(n)) return null;
  return m[1] === '-' ? -n : n;
}

/** The locale's decimal and grouping marks. */
function marks(): { decimal: string; group: string } {
  const parts = new Intl.NumberFormat(outletLocale()).formatToParts(12345.6);
  return { decimal: parts.find((p) => p.type === 'decimal')?.value ?? '.', group: parts.find((p) => p.type === 'group')?.value ?? ',' };
}

/**
 * Typed digits read whatever the locale: { neg, int, frac } or null. Spaces, apostrophes and a
 * currency sign or code around the number are dropped. One mark ("14.90", "14,90", "14,9") is
 * the decimal mark when at most `decimals` digits follow it; the mark that is not the locale's
 * decimal mark, before exactly three digits, is grouping ("1.490" is 1490 in German, "1,490" in
 * English), while the locale's decimal mark never turns into grouping ("14,905" in German is
 * refused, not 14905). With both marks the last is the decimal mark ("1.234,56", "1,234.56").
 * Grouping only between thousands.
 */
export function readDecimal(text: string, decimals: number): { neg: boolean; int: string; frac: string } | null {
  let s = latinDigits(text).trim().replace(/[\s\u00a0\u202f\u2009'\u2019]/g, '');
  s = s.replace(/\u2212/g, '-');
  s = s.replace(/^[^\d\-.,]+/, '').replace(/[^\d.,]+$/, '');
  let neg = false;
  if (s.startsWith('-')) {
    neg = true;
    s = s.slice(1);
  }
  if (s === '' || !/^[\d.,]+$/.test(s)) return null;
  const dots = s.split('.').length - 1;
  const commas = s.split(',').length - 1;
  const grouped = (part: string, mark: string): string | null => (new RegExp(`^\\d{1,3}(\\${mark}\\d{3})+$`).test(part) ? part.split(mark).join('') : null);
  let int = s;
  let frac = '';
  if (dots + commas === 1) {
    const mark = dots === 1 ? '.' : ',';
    const i = s.indexOf(mark);
    const before = s.slice(0, i);
    const after = s.slice(i + 1);
    const groupLike = after.length === 3 && before.length >= 1 && before.length <= 3;
    // The locale's own decimal mark stays a decimal mark ("14,905" in German is refused, never
    // read as 14905); the other mark before exactly three digits is grouping ("1.490" in German,
    // "1,490" in English). A currency without decimals reads either mark as grouping.
    const isDecimalMark = mark === marks().decimal;
    if (isDecimalMark ? decimals === 0 && groupLike : groupLike) int = before + after;
    else if (after.length <= decimals) {
      int = before;
      frac = after;
    } else return null;
  } else if (dots + commas > 1) {
    if (dots > 0 && commas > 0) {
      const dec = s.lastIndexOf('.') > s.lastIndexOf(',') ? '.' : ',';
      const grp = dec === '.' ? ',' : '.';
      const i = s.lastIndexOf(dec);
      if (s.indexOf(dec) !== i) return null;
      const g = grouped(s.slice(0, i), grp);
      if (g === null) return null;
      int = g;
      frac = s.slice(i + 1);
      if (frac.length > decimals) return null;
    } else {
      const g = grouped(s, dots > 0 ? '.' : ',');
      if (g === null) return null;
      int = g;
    }
  }
  if (!/^\d*$/.test(int) || !/^\d*$/.test(frac) || (int === '' && frac === '')) return null;
  return { neg, int, frac };
}

/**
 * Typed text to minor units: "14.90" and "14,90" are both 1490 in any locale (see readDecimal),
 * at most the currency's decimals ("14.9" is fine, "14.905" is not; JPY takes none). Returns
 * null for anything else.
 */
export function parseMoney(text: string, currency: string): number | null {
  const e = exponent(currency);
  const r = readDecimal(text, e);
  if (r === null) return null;
  const digits = (r.int === '' ? '0' : r.int) + r.frac.padEnd(e, '0');
  const n = Number(digits);
  if (!Number.isSafeInteger(n)) return null;
  return r.neg ? -n : n;
}

/** Typed text to a number with at most `decimals` decimals (percentages, rates, quantities), read as parseMoney reads money. */
export function parseDecimal(text: string, decimals: number): number | null {
  const r = readDecimal(text, decimals);
  if (r === null) return null;
  const n = Number((r.int === '' ? '0' : r.int) + (r.frac !== '' ? '.' + r.frac : ''));
  if (!Number.isFinite(n)) return null;
  return r.neg ? -n : n;
}

/** A number as a person would type it in the outlet's locale (its decimal mark, no grouping): 8.25 -> "8,25" in German. */
export function decimalInputText(n: number | null | undefined, decimals: number): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '';
  const fixed = n.toFixed(decimals).replace(/\.?0+$/, '');
  return fixed.replace('.', marks().decimal);
}

/** Minor units back to the text a person would type (no symbol, locale marks, no grouping). */
export function moneyInputText(minor: number | null | undefined, currency: string): string {
  if (minor === null || minor === undefined) return '';
  const e = exponent(currency);
  const neg = minor < 0;
  const s = String(Math.abs(Math.trunc(minor))).padStart(e + 1, '0');
  const intPart = e === 0 ? s : s.slice(0, -e);
  const frac = e === 0 ? '' : s.slice(-e);
  const { decimal } = marks();
  return (neg ? '-' : '') + intPart + (frac !== '' ? decimal + frac : '');
}

/** The symbol for a currency in the viewer's locale ("RM", "¥", "S$"). */
export function currencySymbol(currency: string): string {
  try {
    const parts = new Intl.NumberFormat(outletLocale(), { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).formatToParts(0);
    return parts.find((p) => p.type === 'currency')?.value ?? currency;
  } catch {
    return currency;
  }
}
