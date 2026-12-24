/**
 * All copy goes through t('key'). Each module ships `i18n/<module>.<lang>.ts`
 * exporting a flat object of dotted keys (English, `en`, is the full catalog;
 * another language may cover only part of it), and this file loads every one
 * of them at build time:
 *
 *   // i18n/leave.en.ts
 *   export default { 'leave.title': 'Leave', 'leave.days': '{n} days' } as const;
 *
 *   t('leave.days', { n: 3 })            -> "3 days"
 *   tn('people.count', 1)                 -> 'people.count.<plural category>' ('one', 'other'; Arabic
 *                                            also 'zero', 'two', 'few', 'many'), else '.other'
 *
 * Adding a language is adding its catalog files (`i18n/<module>.<lang>.ts`):
 * nothing here names a language. languages() lists the ones with copy and
 * their own names (Intl), dirOf() says which read right to left.
 *
 * Which language: setLanguage(lang) picks the catalog copy reads from (a key
 * the language lacks reads from English), sets <html lang dir> and tells
 * subscribers (the App re-renders under the new language). The session
 * decides it (lib/auth.tsx): the member's choice (Your account), the device's
 * (its prefs), else the outlet's language; guest pages use the outlet's
 * (lib/publicText.ts); before anyone signs in, the language this browser
 * used last, else the browser's own when there is a catalog for it.
 * languageOf(locale) is the language a locale has a catalog in, else English.
 * A missing key shows the key itself (and a console warning in dev), so a
 * typo is visible on screen instead of silently blank.
 */

type Catalog = Record<string, string>;

const files = import.meta.glob<{ default: Catalog }>('../i18n/*.ts', { eager: true });

const CATALOGS: Record<string, Catalog> = {};
for (const [path, mod] of Object.entries(files)) {
  const m = /\.([a-z]{2,3}(?:-[a-z0-9]+)?)\.ts$/i.exec(path);
  const lang = m !== null && m[1] !== undefined ? m[1].toLowerCase() : 'en';
  CATALOGS[lang] = Object.assign(CATALOGS[lang] ?? {}, mod.default);
}
const EN: Catalog = CATALOGS['en'] ?? {};
const STORE_KEY = 'ro.lang';

let current: Catalog = EN;
let currentLang = 'en';
let plural = new Intl.PluralRules('en');
let version = 0;
const subs = new Set<() => void>();

export type Vars = Record<string, string | number>;

/** Writes a number var's digits in the locale's own digits (lib/format.ts sets it; null keeps "0" to "9"). */
let shape: ((digits: string) => string) | null = null;

/** lib/format.ts: how number vars are written (Eastern Arabic digits where the locale uses them). */
export function setDigitShaper(fn: ((digits: string) => string) | null): void {
  shape = fn;
}

function fill(text: string, vars?: Vars): string {
  if (vars === undefined) return text;
  return text.replace(/\{(\w+)\}/g, (m, k: string) => {
    const v = vars[k];
    if (v === undefined) return m;
    return typeof v === 'number' && shape !== null ? shape(String(v)) : String(v);
  });
}

function lookup(key: string): string | undefined {
  return current[key] ?? EN[key];
}

/** The language with a catalog for a locale ("ms-MY" -> "ms" when there is one), else English. */
export function languageOf(locale: string | undefined | null): string {
  const loc = String(locale ?? '').toLowerCase();
  if (loc !== '' && CATALOGS[loc] !== undefined) return loc;
  const lang = loc.split('-')[0] ?? '';
  return lang !== '' && CATALOGS[lang] !== undefined ? lang : 'en';
}

/** Languages that read right to left (Intl knows; the list covers engines without getTextInfo). */
const RTL = new Set(['ar', 'he', 'fa', 'ur', 'ps', 'dv', 'yi', 'ckb', 'sd', 'ug']);

/** 'rtl' or 'ltr' for a language. */
export function dirOf(lang: string): 'rtl' | 'ltr' {
  const base = (lang.split('-')[0] ?? '').toLowerCase();
  try {
    const loc = new Intl.Locale(base) as Intl.Locale & { getTextInfo?: () => { direction?: string }; textInfo?: { direction?: string } };
    const info = typeof loc.getTextInfo === 'function' ? loc.getTextInfo() : loc.textInfo;
    if (info?.direction === 'rtl' || info?.direction === 'ltr') return info.direction;
  } catch {
    /* an engine without Intl.Locale text info */
  }
  return RTL.has(base) ? 'rtl' : 'ltr';
}

/** The languages that have copy, English first, each with its own name ("English", "العربية", "Bahasa Melayu"). */
export function languages(): { code: string; name: string }[] {
  const codes = Object.keys(CATALOGS).sort((a, b) => (a === 'en' ? -1 : b === 'en' ? 1 : a.localeCompare(b)));
  return codes.map((code) => ({ code, name: languageName(code) }));
}

/** A language in its own words ("Bahasa Melayu"); the code when Intl does not know it. */
export function languageName(code: string): string {
  try {
    const n = new Intl.DisplayNames([code], { type: 'language' }).of(code);
    if (n !== undefined && n !== '' && n !== code) return n.charAt(0).toLocaleUpperCase(code) + n.slice(1);
  } catch {
    /* unknown to this engine */
  }
  return code;
}

function applyDocument(lang: string): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (root.lang !== lang) root.lang = lang;
  const dir = dirOf(lang);
  if (root.dir !== dir) root.dir = dir;
}

/**
 * Read copy from this language's catalog (English where it has no copy) and
 * lay the page out in its direction. Idempotent. `{ document: false }` leaves
 * <html lang dir> alone (a guest's receipt inside the staff app sets its own
 * on its wrapper).
 */
export function setLanguage(lang: string, opts: { document?: boolean } = {}): void {
  const l = languageOf(lang);
  if (opts.document !== false) applyDocument(l);
  if (l === currentLang) return;
  currentLang = l;
  current = CATALOGS[l] ?? EN;
  try {
    plural = new Intl.PluralRules(l);
  } catch {
    plural = new Intl.PluralRules('en');
  }
  version++;
  for (const fn of subs) fn();
}

/** The language copy reads from now. */
export function language(): string {
  return currentLang;
}

/** Changes whenever the language changes (for useSyncExternalStore and memo keys). */
export function languageVersion(): number {
  return version;
}

/** Called after every language change; the returned function unsubscribes. */
export function onLanguage(fn: () => void): () => void {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
}

/** The language this browser used last (a session's language), '' when none. */
export function rememberedLanguage(): string {
  try {
    return window.localStorage.getItem(STORE_KEY) ?? '';
  } catch {
    return '';
  }
}

/** Keep a session's language for the next start in this browser (the screens before sign-in). */
export function rememberLanguage(lang: string): void {
  try {
    if (rememberedLanguage() !== lang) window.localStorage.setItem(STORE_KEY, lang);
  } catch {
    /* a private window */
  }
}

/** Before anyone signs in: the language this browser used last, else the browser's own (with a catalog), else English. */
export function startLanguage(): string {
  const kept = rememberedLanguage();
  if (kept !== '' && CATALOGS[kept] !== undefined) return kept;
  const nav = typeof navigator !== 'undefined' ? navigator.language : '';
  return languageOf(nav);
}

setLanguage(startLanguage());

export function t(key: string, vars?: Vars): string {
  const text = lookup(key);
  if (text === undefined) {
    if (import.meta.env.DEV) console.warn('[i18n] missing key', key);
    return key;
  }
  return fill(text, vars);
}

/** A counted phrase: `key.<category>` by the language's plural rules (`.one`, `.other`, ...), else `.other`; `{n}` is the count. */
export function tn(key: string, n: number, vars?: Vars): string {
  const cat = plural.select(n);
  const text = lookup(`${key}.${cat}`) ?? lookup(`${key}.other`) ?? lookup(`${key}.one`);
  if (text === undefined) return t(key, { n, ...vars });
  return fill(text, { n, ...vars });
}

/** True when a key exists (optional copy, such as a hint). */
export function has(key: string): boolean {
  return lookup(key) !== undefined;
}
