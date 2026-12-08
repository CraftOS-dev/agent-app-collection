#!/usr/bin/env node
/**
 * The languages check (CI style): every language's catalogs against English.
 *
 *   node tools/i18n_check.mjs [--verbose] [--lang=ar,ms]
 *
 * Frontend catalogs: frontend/src/app/i18n/<module>.<lang>.ts (English, `en`,
 * is the full set). Server catalogs: pb/pb_hooks/data/i18n/<lang>.js. For
 * each other language it reports:
 *   missing       a key of an English catalog that the same module's catalog
 *                 in that language lacks (fails)
 *   placeholders  a text whose {vars} differ from the English one (fails)
 *   dashes        an en or em dash (U+2013, U+2014) in any catalog (fails)
 *   extra         a key English does not have (fails), except the plural
 *                 forms another language needs (`x.zero`, `.two`, `.few`,
 *                 `.many` beside an English `x.other`)
 *   untranslated  a text identical to English (listed, not a failure: brand
 *                 names, units and codes such as "86", "PIN", "QR" read the same)
 * and for English alone, every literal t('key') / tn('key') in the frontend
 * source exists (fails when not).
 * Exit code 1 when anything fails.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FE = join(ROOT, 'frontend', 'src', 'app');
const FE_I18N = join(FE, 'i18n');
const BE_I18N = join(ROOT, 'pb', 'pb_hooks', 'data', 'i18n');
const verbose = process.argv.includes('--verbose');
const only = (process.argv.find((a) => a.startsWith('--lang=')) ?? '').slice(7).split(',').filter((x) => x !== '');
const PLURAL_EXTRA = ['zero', 'two', 'few', 'many'];
const DASH = new RegExp('[\\u2013\\u2014]');

function readTs(file) {
  const txt = readFileSync(file, 'utf8').replace(/^[\s\S]*?export default/, 'return').replace(/\}\s*as const;?\s*$/, '};');
  return new Function(txt)();
}
function readJs(file) {
  const module = { exports: {} };
  new Function('module', 'exports', readFileSync(file, 'utf8'))(module, module.exports);
  return module.exports;
}
const vars = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
/** Same {vars}; a plural form 'one', 'two' or 'zero' may leave out {n} ("يوم واحد", "satu hari"). */
const sameVars = (en, tr, key) => {
  if (vars(en) === vars(tr)) return true;
  const cat = (/\.(\w+)$/.exec(key) ?? [])[1];
  return ['one', 'two', 'zero'].includes(cat) && vars(en).split(',').filter((v) => v !== 'n' && v !== '').join(',') === vars(tr);
};

/** { set name: { lang: catalog } } for the frontend modules and the server. */
const sets = {};
for (const f of readdirSync(FE_I18N)) {
  const m = /^(.+)\.([a-z]{2,3})\.ts$/.exec(f);
  if (m === null) continue;
  (sets[`frontend ${m[1]}`] ??= {})[m[2]] = readTs(join(FE_I18N, f));
}
for (const f of readdirSync(BE_I18N)) {
  const m = /^([a-z]{2,3})\.js$/.exec(f);
  if (m !== null) (sets['server'] ??= {})[m[1]] = readJs(join(BE_I18N, f));
}

const langs = [...new Set(Object.values(sets).flatMap((s) => Object.keys(s)))].filter((l) => l !== 'en' && (only.length === 0 || only.includes(l))).sort();
let failed = 0;
const fail = (n) => {
  failed += n;
};

// Dashes anywhere.
for (const [name, byLang] of Object.entries(sets))
  for (const [lang, cat] of Object.entries(byLang))
    for (const [k, v] of Object.entries(cat))
      if (DASH.test(String(v))) {
        console.log(`dash  ${lang}  ${name}  ${k}`);
        fail(1);
      }

// English: every literal key in the source exists.
const EN = Object.assign({}, ...Object.entries(sets).filter(([n]) => n.startsWith('frontend ')).map(([, s]) => s.en ?? {}));
let unknown = 0;
const walk = (d) => {
  for (const n of readdirSync(d)) {
    const p = join(d, n);
    if (statSync(p).isDirectory()) {
      if (n !== 'i18n') walk(p);
      continue;
    }
    if (!/\.tsx?$/.test(n)) continue;
    // Comments are not copy (the examples in lib/i18n.ts and routes.tsx).
    const s = readFileSync(p, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    for (const m of s.matchAll(/\b(t|tn)\('([a-z][a-z0-9_.]*[a-z0-9_])'\s*[,)]/g)) {
      const k = m[2];
      const ok = m[1] === 'tn' ? EN[k] !== undefined || EN[k + '.one'] !== undefined || EN[k + '.other'] !== undefined : EN[k] !== undefined;
      if (!ok) {
        unknown++;
        console.log(`unknown key  ${k}  (${relative(FE, p)})`);
      }
    }
  }
};
walk(FE);
fail(unknown);
const enKeys = Object.values(sets).reduce((n, s) => n + Object.keys(s.en ?? {}).length, 0);
console.log(`en: ${enKeys} keys in ${Object.keys(sets).length} catalogs; ${unknown === 0 ? 'every literal key in the source exists' : unknown + ' unknown keys in the source'}`);

for (const lang of langs) {
  let missing = 0;
  let extra = 0;
  let ph = 0;
  const same = [];
  for (const [name, byLang] of Object.entries(sets)) {
    const en = byLang.en ?? {};
    const cat = byLang[lang] ?? {};
    for (const [k, v] of Object.entries(en)) {
      if (cat[k] === undefined) {
        missing++;
        if (verbose || missing <= 40) console.log(`missing  ${lang}  ${name}  ${k}`);
        continue;
      }
      if (!sameVars(v, cat[k], k)) {
        ph++;
        console.log(`placeholders  ${lang}  ${name}  ${k}  en {${vars(v)}} ${lang} {${vars(cat[k])}}`);
      }
      if (String(cat[k]) === String(v) && /[A-Za-z]{2}/.test(String(v))) same.push(`${name}  ${k}  "${v}"`);
    }
    for (const [k, v] of Object.entries(cat)) {
      if (en[k] !== undefined) continue;
      const m = /^(.*)\.(\w+)$/.exec(k);
      if (m !== null && PLURAL_EXTRA.includes(m[2]) && en[`${m[1]}.other`] !== undefined) {
        if (!sameVars(en[`${m[1]}.other`], v, k)) {
          ph++;
          console.log(`placeholders  ${lang}  ${name}  ${k}  en {${vars(en[`${m[1]}.other`])}} ${lang} {${vars(v)}}`);
        }
        continue;
      }
      extra++;
      console.log(`extra  ${lang}  ${name}  ${k}`);
    }
  }
  if (missing > 40 && !verbose) console.log(`... ${missing - 40} more missing (--verbose lists them)`);
  if (verbose) for (const x of same) console.log(`untranslated  ${lang}  ${x}`);
  console.log(`${lang}: ${missing} missing, ${ph} placeholder mismatches, ${extra} extra, ${same.length} the same as English${verbose ? '' : ' (--verbose lists them)'}`);
  fail(missing + ph + extra);
}
console.log(failed === 0 ? 'i18n check passed' : `i18n check FAILED (${failed})`);
process.exitCode = failed === 0 ? 0 : 1;
