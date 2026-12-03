// Build i18n/<module>.<lang>.ts from a values-only translation file that mirrors the English
// catalog line by line (same groups, separated by blank lines; '#' lines are notes).
// A line may carry extra Arabic plural forms: "text |two| text |few| text |many| text |zero| text".
//   node mkcat.mjs dump <module>              print the English catalog as groups of "key = value"
//   node mkcat.mjs build <module> <lang>      tr/<module>.<lang>.txt -> app i18n/<module>.<lang>.ts
//   node mkcat.mjs build all <lang>
import { existsSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const HERE = 'C:/Users/zfoong/AppData/Local/Temp/claude/c--Users-zfoong-Desktop-agent-code-git-living-ui-marketplace/0785e98b-ce8d-485e-8078-009e8b26417f/scratchpad/ros/i18n';
const I18N = join(HERE, 'app', 'frontend', 'src', 'app', 'i18n');
const TR = join(HERE, 'tr');
const NAMES = { ar: 'Arabic', ms: 'Bahasa Malaysia' };

function english(module) {
  const file = join(I18N, `${module}.en.ts`);
  const src = readFileSync(file, 'utf8');
  const values = new Function(src.replace(/^[\s\S]*?export default/, 'return').replace(/\}\s*as const;?\s*$/, '};'))();
  const groups = [[]];
  for (const line of src.split('\n')) {
    const m = /^\s*'([^']+)':\s/.exec(line);
    if (m) groups[groups.length - 1].push(m[1]);
    else if (groups[groups.length - 1].length > 0) groups.push([]);
  }
  return { values, groups: groups.filter((g) => g.length > 0) };
}

const vars = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
/** Plural forms 'one', 'two' and 'zero' may leave out {n} ("يوم واحد"); everything else keeps the same vars. */
const sameVars = (en, tr, cat) => vars(en) === vars(tr) || (['one', 'two', 'zero'].includes(cat) && vars(en).split(',').filter((v) => v !== 'n').join(',') === vars(tr));
const q = (s) => "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";

function build(module, lang) {
  const { values, groups } = english(module);
  const file = join(TR, `${module}.${lang}.txt`);
  if (!existsSync(file)) return { module, missing: true };
  const tg = [[]];
  for (const raw of readFileSync(file, 'utf8').replace(/\r/g, '').split('\n')) {
    if (raw.startsWith('#')) continue;
    if (raw.trim() === '') {
      if (tg[tg.length - 1].length > 0) tg.push([]);
      continue;
    }
    tg[tg.length - 1].push(raw.trim());
  }
  const tgroups = tg.filter((g) => g.length > 0);
  const problems = [];
  if (tgroups.length !== groups.length) problems.push(`groups: en ${groups.length}, ${lang} ${tgroups.length}`);
  const out = [];
  for (let i = 0; i < Math.min(groups.length, tgroups.length); i++) {
    const g = groups[i];
    const t = tgroups[i];
    if (g.length !== t.length) {
      problems.push(`group ${i + 1} (${g[0]}): en ${g.length} lines, ${lang} ${t.length}`);
      continue;
    }
    g.forEach((k, j) => {
      const parts = t[j].split(/ \|(zero|two|few|many)\| /);
      const main = parts[0];
      if (!sameVars(values[k], main, (/\.(one|other)$/.exec(k) ?? [])[1])) problems.push(`${k}: en {${vars(values[k])}} ${lang} {${vars(main)}}  "${main}"`);
      if (/[\u2013\u2014]/.test(t[j])) problems.push(`${k}: dash`);
      out.push([k, main]);
      for (let x = 1; x < parts.length; x += 2) {
        const base = k.replace(/\.(one|other)$/, '');
        if (base === k) problems.push(`${k}: plural forms on a key that is not .one or .other`);
        if (!sameVars(values[k], parts[x + 1], parts[x])) problems.push(`${k}.${parts[x]}: placeholders`);
        out.push([`${base}.${parts[x]}`, parts[x + 1]]);
      }
    });
    out.push(null);
  }
  if (problems.length > 0) return { module, problems };
  const body = out.map((e) => (e === null ? '' : `  ${q(e[0])}: ${q(e[1])},`)).join('\n').replace(/\n+$/, '');
  const ts = `/**\n * ${module}: ${NAMES[lang] ?? lang} copy (a key missing here reads from ${module}.en.ts).\n * Same keys and {placeholders} as English; checked by tools/i18n_check.mjs.\n */\nexport default {\n${body}\n} as const;\n`;
  writeFileSync(join(I18N, `${module}.${lang}.ts`), ts);
  return { module, keys: out.filter((e) => e !== null).length };
}

const [cmd, module, lang] = process.argv.slice(2);
if (cmd === 'dump') {
  const { values, groups } = english(module);
  console.log(groups.map((g) => g.map((k) => `${k} = ${values[k]}`).join('\n')).join('\n\n'));
} else {
  const mods = module === 'all' ? readdirSync(I18N).filter((f) => f.endsWith('.en.ts')).map((f) => f.slice(0, -6)) : [module];
  for (const m of mods) {
    const r = build(m, lang);
    if (r.missing) console.log(`${m}.${lang}: no translation file`);
    else if (r.problems) console.log(`${m}.${lang}: ${r.problems.length} problems\n  ` + r.problems.slice(0, 30).join('\n  '));
    else console.log(`${m}.${lang}: ${r.keys} keys written`);
  }
}
