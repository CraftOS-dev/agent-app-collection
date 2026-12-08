// Scan the guests and reach files for en and em dashes, emoji and placeholder words (BUILD_SPEC 14.3).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
const app = process.argv[2];
const h = join(app, 'pb', 'pb_hooks');
const files = [];
for (const n of readdirSync(h)) if (/^(lib_(guests|loyalty|messaging|feedback|reviews|campaigns|journeys|reach)[a-z_]*|cat_(guests|reach)_[a-z]+|events_guests|jobs_reach|guide_guests|search_guests|cron_reach)\.js$/.test(n)) files.push(join(h, n));
files.push(join(h, 'data', 'messaging_rules.js'));
for (const n of readdirSync(join(app, 'pb', 'pb_migrations'))) if (/^174000501?\d_/.test(n)) files.push(join(app, 'pb', 'pb_migrations', n));
const fe = join(app, 'frontend', 'src', 'app');
const walk = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else files.push(p); } };
for (const d of ['pages/guests', 'pages/reach', 'components/guests', 'components/reach']) walk(join(fe, d));
files.push(join(fe, 'i18n', 'guests.en.ts'), join(fe, 'i18n', 'reach.en.ts'));
const bad = [];
for (const f of files) {
  const s = readFileSync(f, 'utf8');
  s.split('\n').forEach((line, i) => {
    if (/[\u2013\u2014]/.test(line)) bad.push(f + ':' + (i + 1) + ' dash');
    if (/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(line)) bad.push(f + ':' + (i + 1) + ' emoji');
    if (/coming soon|lorem|\bTODO\b|FIXME|\bTBD\b/i.test(line)) bad.push(f + ':' + (i + 1) + ' placeholder');
    if (/agent_requests/.test(line)) bad.push(f + ':' + (i + 1) + ' agent_requests');
  });
}
console.log(files.length + ' files scanned; ' + (bad.length === 0 ? 'clean' : bad.join('\n')));
process.exitCode = bad.length === 0 ? 0 : 1;
