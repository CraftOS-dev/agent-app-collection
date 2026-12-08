// Every static t('key') / tn('key') of the given frontend files exists in an English catalog.
//   node i18n_check.mjs <app dir> <file> ...
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
const [app, ...files] = process.argv.slice(2);
const dir = join(app, 'frontend', 'src', 'app', 'i18n');
const EN = {};
for (const f of readdirSync(dir).filter((x) => x.endsWith('.en.ts'))) {
  const txt = readFileSync(join(dir, f), 'utf8').replace(/^[\s\S]*?export default/, 'return').replace(/as const;\s*$/, ';');
  Object.assign(EN, new Function(txt)());
}
let missing = 0;
for (const f of files) {
  const s = readFileSync(f, 'utf8');
  for (const m of s.matchAll(/\b(t|tn)\('([a-z][a-z0-9_.]*[a-z0-9_])'/g)) {
    const k = m[2];
    const ok = m[1] === 'tn' ? EN[k] !== undefined || EN[k + '.one'] !== undefined || EN[k + '.other'] !== undefined : EN[k] !== undefined;
    if (!ok) {
      missing++;
      console.log('missing ' + k + '  (' + f.split(/[\\/]/).pop() + ')');
    }
  }
}
console.log(missing === 0 ? 'i18n: every key exists' : `i18n: ${missing} missing`);
process.exitCode = missing === 0 ? 0 : 1;
