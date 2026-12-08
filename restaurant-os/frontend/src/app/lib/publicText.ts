/**
 * Guest pages (online ordering, QR at the table, booking, waitlist,
 * feedback, the e-receipt, catering): every word through t() in the
 * outlet's language (when a catalog exists for it; English otherwise) and
 * every day, time and amount in the outlet's locale, time zone and currency,
 * whatever the guest's phone is set to.
 *
 *   usePublicOutlet({ locale, timezone, currency, language })   during render, before
 *       anything is formatted (idempotent): format, currency, language and
 *       the page's lang attribute
 *   pubError(err, scope)    a server refusal as guest copy: 'pub.err.<scope>.<code>',
 *       'pub.err.<code>.<param>' or 'pub.err.<code>' (amounts formatted), else
 *       the server's words
 *   pubProblem(problem, names)   a cart line's problem ("Choose Doneness for Burger")
 */
import { OpError } from './api.ts';
import { setOutletFormat } from './format.ts';
import { dirOf, has, language, languageOf, setLanguage, t } from './i18n.ts';
import { formatMoney, setReportingCurrency } from './money.ts';

export interface PublicFacts {
  locale?: string | undefined;
  timezone?: string | undefined;
  currency?: string | undefined;
  /** The outlet's language for guests (Settings, Outlets, Details); without it, the language of the locale. */
  language?: string | undefined;
}

let currency = '';

/** The outlet's way of writing and its language, set during render (the first paint never shows the phone's own). */
export function usePublicOutlet(o: PublicFacts | null | undefined): void {
  if (o === null || o === undefined) return;
  setOutletFormat(o.locale ?? '', o.timezone ?? '');
  if (o.currency !== undefined && o.currency !== '') {
    currency = o.currency;
    setReportingCurrency(o.currency);
  }
  setLanguage(guestLanguage(o));
}

/** The language guests read at an outlet: its own setting, else the language of its locale (English without a catalog). */
export function guestLanguage(o: PublicFacts): string {
  return languageOf(o.language !== undefined && o.language !== '' ? o.language : o.locale);
}

/**
 * A guest's paper (a printed receipt or bill) inside the staff app: the copy
 * reads in the outlet's language while it renders, whatever the person
 * printing it reads; the app goes back to theirs on its next render. The page
 * keeps the staff's direction: put the answer on the paper's wrapper
 * (`<div lang={g.lang} dir={g.dir}>`).
 */
export function useGuestCopy(o: PublicFacts | null | undefined): { lang: string; dir: 'rtl' | 'ltr' } {
  const lang = o === null || o === undefined ? language() : guestLanguage(o);
  setLanguage(lang, { document: false });
  return { lang, dir: dirOf(lang) };
}

function moneyVar(v: unknown): string {
  return typeof v === 'number' ? formatMoney(v, currency, { display: 'symbol' }) : '';
}

/** A server refusal in the guest's words. */
export function pubError(e: unknown, scope: string): string {
  if (!(e instanceof OpError)) return e instanceof Error ? e.message : String(e);
  if (e.status === 429) return t('app.busy');
  const d = e.data ?? {};
  const param = typeof d['param'] === 'string' ? d['param'] : '';
  const reason = typeof d['reason'] === 'string' ? d['reason'] : '';
  const vars = { min: moneyVar(d['min_minor']), total: moneyVar(d['total_minor']) };
  for (const key of [`pub.err.${scope}.${e.code}.${reason}`, `pub.err.${scope}.${e.code}`, `pub.err.${e.code}.${reason}`, `pub.err.${e.code}.${param}`, `pub.err.${e.code}`]) {
    if (!key.endsWith('.') && has(key)) return t(key, vars);
  }
  return e.message;
}

/** A cart line's problem (from order.quote / table.page): its code with the dish and the choice it names. */
export function pubProblem(x: { code: string; message: string; group?: string | undefined; min_minor?: number | undefined; reason?: string | undefined }, names: { item?: string | undefined; group?: string | undefined }): string {
  const key = 'pub.problem.' + x.code + (x.reason ? '.' + x.reason : '');
  if (has(key)) return t(key, { name: names.item ?? '', group: names.group ?? '', min: moneyVar(x.min_minor) });
  if (has('pub.problem.' + x.code)) return t('pub.problem.' + x.code, { name: names.item ?? '', group: names.group ?? '', min: moneyVar(x.min_minor) });
  return x.message;
}
