// Decimal entry wherever money or numbers are typed (the kernel's lib/money.ts parseMoney,
// parseDecimal, decimalInputText and the keypad's pressEntry, used by MoneyInput, PercentInput,
// DecimalInput and the register's amount keypads): "14.90" and "14,90" read alike in any locale
// when unambiguous, and show in the locale's format. Bundled from the app's own source with the
// frontend's esbuild and run in Node (full ICU) for de, fr, en, ja (no decimals) and ms.
//   node decimal.mjs <app dir>
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';

const appDir = resolve(process.argv[2] ?? '.');
const src = join(appDir, 'frontend', 'src', 'app');
const esbuild = await import(pathToFileURL(join(appDir, 'frontend', 'node_modules', 'esbuild', 'lib', 'main.js')).href);
const dir = mkdtempSync(join(tmpdir(), 'ro-decimal-'));
const entry = join(dir, 'entry.ts');
const p = (f) => JSON.stringify(join(src, f).replace(/\\/g, '/'));
writeFileSync(entry, `export { parseMoney, parseDecimal, decimalInputText, moneyInputText, formatMoney } from ${p('lib/money.ts')};\nexport { setOutletFormat } from ${p('lib/format.ts')};\nexport { pressEntry, NO_ENTRY } from ${p('components/device/Keypad.tsx')};\n`);
const out = join(dir, 'bundle.mjs');
// The copy (lib/i18n.ts reads Vite's import.meta.glob): words are not under test, so keys stand in;
// the language is English (lib/format.ts asks it and registers its digit shaper).
const i18n = { name: 'i18n', setup(b) { b.onResolve({ filter: /i18n\.ts$/ }, () => ({ path: 'i18n', namespace: 'stub' })); b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: "export const t = (k) => k; export const tn = (k) => k; export const has = () => false; export const language = () => 'en'; export const onLanguage = () => () => undefined; export const setDigitShaper = () => undefined;", loader: 'js' })); } };
await esbuild.build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'esm', outfile: out, jsx: 'automatic', logLevel: 'error', plugins: [i18n], nodePaths: [join(appDir, 'frontend', 'node_modules')], absWorkingDir: join(appDir, 'frontend') });
const m = await import(pathToFileURL(out).href);

const results = [];
const t = (name, ok, detail) => {
  results.push({ name, ok: !!ok });
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (!ok && detail !== undefined ? '  ' + JSON.stringify(detail) : ''));
};
const NNBSP = String.fromCharCode(0x202f);
const NBSP = String.fromCharCode(0xa0);

const cases = [
  // locale, currency, typed, minor
  ['de-DE', 'EUR', '14,90', 1490], ['de-DE', 'EUR', '14.90', 1490], ['de-DE', 'EUR', '14,9', 1490], ['de-DE', 'EUR', '1.490', 149000], ['de-DE', 'EUR', '1.234,56', 123456], ['de-DE', 'EUR', '1,234.56', 123456], ['de-DE', 'EUR', '14,905', null], ['de-DE', 'EUR', '1,490', null], ['de-DE', 'EUR', '14 €', 1400],
  ['fr-FR', 'EUR', '14,90', 1490], ['fr-FR', 'EUR', '14.90', 1490], ['fr-FR', 'EUR', '1' + NNBSP + '234,56', 123456], ['fr-FR', 'EUR', '1 234,56', 123456], ['fr-FR', 'EUR', '1' + NBSP + '234.5', 123450],
  ['en-GB', 'GBP', '14.90', 1490], ['en-GB', 'GBP', '14,90', 1490], ['en-GB', 'GBP', '1,490', 149000], ['en-GB', 'GBP', '1,234.56', 123456], ['en-GB', 'GBP', '£12.5', 1250], ['en-GB', 'GBP', 'abc', null], ['en-GB', 'GBP', '1,23,4', null], ['en-GB', 'GBP', '14.905', null],
  ['ja-JP', 'JPY', '1490', 1490], ['ja-JP', 'JPY', '1,490', 1490], ['ja-JP', 'JPY', '1.490', 1490], ['ja-JP', 'JPY', '14.90', null], ['ja-JP', 'JPY', '14,9', null], ['ja-JP', 'JPY', '¥1,490', 1490],
  ['ms-MY', 'MYR', '14.90', 1490], ['ms-MY', 'MYR', '14,90', 1490], ['ms-MY', 'MYR', 'RM 14.90', 1490], ['ms-MY', 'MYR', '1,234.50', 123450], ['ms-MY', 'MYR', '-5,50', -550],
  ['de-CH', 'CHF', "1'234.50", 123450], ['en-US', 'KWD', '1.490', 1490], ['en-US', 'KWD', '1,490', 1490000],
];
for (const [loc, cur, text, want] of cases) {
  m.setOutletFormat(loc, 'UTC');
  const got = m.parseMoney(text, cur);
  t(`${loc} ${cur} "${text}" reads ${want}`, got === want, { got });
}

// Shown in the locale's own way once typed (the field reformats on blur).
const show = [
  ['de-DE', 'EUR', 1490, '14,90'], ['fr-FR', 'EUR', 1490, '14,90'], ['en-GB', 'GBP', 1490, '14.90'], ['ja-JP', 'JPY', 1490, '1490'], ['ms-MY', 'MYR', 1490, '14.90'],
];
for (const [loc, cur, minor, want] of show) {
  m.setOutletFormat(loc, 'UTC');
  t(`${loc} shows ${minor} ${cur} as "${want}" in the field`, m.moneyInputText(minor, cur) === want, m.moneyInputText(minor, cur));
}

// Percentages and rates (PercentInput, DecimalInput).
for (const [loc, text, dec, want] of [['de-DE', '8,25', 2, 8.25], ['de-DE', '8.25', 2, 8.25], ['fr-FR', '9,975', 3, 9.975], ['en-GB', '9.975', 2, null], ['ja-JP', '10', 2, 10], ['ms-MY', '6,5', 2, 6.5]]) {
  m.setOutletFormat(loc, 'UTC');
  t(`${loc} percent "${text}" (${dec} decimals) reads ${want}`, m.parseDecimal(text, dec) === want, m.parseDecimal(text, dec));
}
m.setOutletFormat('de-DE', 'UTC');
t('a rate shows with the German mark: 8,25', m.decimalInputText(8.25, 2) === '8,25', m.decimalInputText(8.25, 2));
m.setOutletFormat('en-GB', 'UTC');
t('and the English one: 9.975', m.decimalInputText(9.975, 3) === '9.975', m.decimalInputText(9.975, 3));

// The register's keypads (pay screen, a changed price): digits fill like a till, a typed mark writes it out.
const typeKeys = (keys, dec) => [...keys].reduce((e, k) => m.pressEntry(e, k === ',' ? '.' : k === 'B' ? 'back' : k, dec), m.NO_ENTRY).minor;
t('keypad: 1490 is 14.90 (till style)', typeKeys('1490', 2) === 1490);
t('keypad: "14.90" is 14.90', typeKeys('14.90', 2) === 1490);
t('keypad: "14,90" is 14.90', typeKeys('14,90', 2) === 1490);
t('keypad: "14,9" is 14.90', typeKeys('14,9', 2) === 1490);
t('keypad: "14." is 14.00', typeKeys('14.', 2) === 1400);
t('keypad: no third decimal ("14.905" is 14.90)', typeKeys('14.905', 2) === 1490);
t('keypad: back after the mark takes the last decimal ("14.95" back = 14.90)', typeKeys('14.95B', 2) === 1490);
t('keypad JPY: "1490" is 1,490 and a mark adds nothing', typeKeys('1490', 0) === 1490 && typeKeys('1490.5', 0) === 1490);
t('keypad: "00" after the mark', typeKeys('5.00', 2) === 500 && [...'5.'].reduce((e, k) => m.pressEntry(e, k, 2), m.NO_ENTRY) && m.pressEntry(m.pressEntry(m.pressEntry(m.NO_ENTRY, '5', 2), '.', 2), '00', 2).minor === 500);

const failed = results.filter((r) => !r.ok);
console.log('\nintegration-2 decimal: ' + (results.length - failed.length) + '/' + results.length + ' passed');
if (failed.length > 0) {
  console.log('failed: ' + failed.map((f) => f.name).join('; '));
  process.exitCode = 1;
}
