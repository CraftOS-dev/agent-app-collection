/// <reference path="../pb_data/types.d.ts" />
/**
 * Words the server writes for guests (texts, the emailed receipt, offers),
 * in the outlet's language. Each language is one catalog file,
 * `data/i18n/<lang>.js` (a flat object of dotted keys; English is the full
 * one, a key another language lacks reads from English): adding a language
 * is adding its file (and its frontend catalogs, frontend/src/app/i18n).
 *
 *   outletLanguage(rec)          the outlet's guest language: its own setting
 *                                (outlets.language), else its country's first
 *                                language with a catalog, else 'en'
 *   guestLocale(app, rec)        the locale guest words are written in ('ms-my'
 *                                for a Malay outlet whose locale is en-MY; the
 *                                outlet's own locale while it reads English)
 *   t(lang, key, vars, locale?)  a catalog text with {vars} filled (number vars in
 *                                the locale's digits when a locale is given)
 *   languages()                  the languages with a catalog ['ar', 'en', 'ms']
 *   eastern(locale)              does this locale write Eastern Arabic digits
 *   digits(text, locale)         ASCII digits in the locale's own digits
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}

const cats = {};
let _langs = null;

/** The languages that have a catalog file. */
function languages() {
  if (_langs !== null) return _langs;
  const out = [];
  try {
    for (const e of $os.readDir(`${__hooks}/data/i18n`)) {
      const n = String(e.name());
      const m = /^([a-z]{2,3})\.js$/.exec(n);
      if (m) out.push(m[1]);
    }
  } catch {
    out.push('en');
  }
  _langs = out.sort();
  return _langs;
}

function catalog(lang) {
  if (cats[lang] !== undefined) return cats[lang];
  let c = null;
  if (languages().indexOf(lang) >= 0) {
    try {
      c = require(`${__hooks}/data/i18n/${lang}.js`);
    } catch {
      c = null;
    }
  }
  cats[lang] = c;
  return c;
}

/** A known language code ('ms-MY' -> 'ms'), or '' when there is no catalog for it. */
function known(code) {
  const l = String(code || '').toLowerCase().split('-')[0];
  return languages().indexOf(l) >= 0 ? l : '';
}

/** The outlet's guest language. */
function outletLanguage(rec) {
  if (!rec) return 'en';
  const own = known(rec.getString('language'));
  if (own !== '') return own;
  return countryLanguage(rec.getString('country'));
}

/** A country's first language with a catalog (country data's languages), else English. */
function countryLanguage(country) {
  let list = [];
  try {
    list = L('lib_countries').restaurant(country).languages || [];
  } catch {
    list = [];
  }
  for (const l of list) if (known(l) !== '') return known(l);
  return 'en';
}

/*
 * Arabic digits follow the country (CLDR, as the screens do in lib/format.ts):
 * Eastern Arabic digits in Saudi Arabia, Egypt, the Levant, Iraq and most of
 * the Gulf; Western in the UAE, the Maghreb and outside the Arab world.
 */
const EASTERN_ARABIC = ['sa', 'eg', 'qa', 'kw', 'bh', 'om', 'jo', 'lb', 'iq', 'sy', 'ye', 'sd', 'ps', 'km', 'dj', 'so', 'er', 'td', 'mr'];

/** The locale guest words are written in, lower case ('en-my', 'ms-my', 'ar-sa'). */
function guestLocale(app, rec) {
  const own = rec ? rec.getString('locale') : '';
  const base = (own || L('lib_settings').row(app).getString('default_locale') || 'en').toLowerCase();
  const lang = outletLanguage(rec);
  const parts = base.split('-');
  if (lang === 'en' || parts[0] === lang) return base;
  return parts.length > 1 ? lang + '-' + parts[parts.length - 1] : lang;
}

function eastern(locale) {
  const parts = String(locale || '').toLowerCase().split('-');
  return parts[0] === 'ar' && parts.length > 1 && EASTERN_ARABIC.indexOf(parts[parts.length - 1]) >= 0;
}

/** ASCII digits as the locale writes them (Eastern Arabic where it uses them; the decimal mark is left to the caller). */
function digits(text, locale) {
  if (!eastern(locale)) return String(text);
  return String(text).replace(/[0-9]/g, (d) => String.fromCharCode(0x0660 + Number(d)));
}

function fill(text, vars, locale) {
  const v = vars || {};
  return String(text).replace(/\{([a-z_]+)\}/g, (m, k) => (v[k] === undefined || v[k] === null ? m : typeof v[k] === 'number' ? digits(String(v[k]), locale) : String(v[k])));
}

/**
 * A catalog text in a language (English where the language has none; the key
 * itself when no catalog has it). Number vars are written in the locale's
 * digits when one is given (Eastern Arabic at a Saudi outlet).
 */
function t(lang, key, vars, locale) {
  const own = catalog(known(lang) || 'en');
  const en = catalog('en');
  const text = own !== null && own[key] !== undefined ? own[key] : en !== null && en[key] !== undefined ? en[key] : key;
  return fill(text, vars, locale);
}

/** Is there a text for this key in any catalog? */
function has(key) {
  const en = catalog('en');
  return en !== null && en[key] !== undefined;
}

module.exports = {
  languages: languages,
  known: known,
  outletLanguage: outletLanguage,
  countryLanguage: countryLanguage,
  guestLocale: guestLocale,
  eastern: eastern,
  digits: digits,
  t: t,
  has: has,
};
