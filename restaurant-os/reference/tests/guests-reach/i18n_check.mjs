// Every t('gu.*') / t('re.*') key used in the guests and reach screens exists (static keys and the known dynamic families).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
const app = process.argv[2];
const src = join(app, 'frontend', 'src', 'app');
const load = (f) => {
  const txt = readFileSync(join(src, 'i18n', f), 'utf8').replace(/^[\s\S]*?export default/, 'return').replace(/as const;\s*$/, ';');
  return new Function(txt)();
};
const EN = Object.assign({}, load('guests.en.ts'), load('reach.en.ts'), load('kernel.en.ts'));
const files = [];
const walk = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else if (/\.tsx?$/.test(n)) files.push(p); } };
for (const d of ['pages/guests', 'pages/reach', 'components/guests', 'components/reach']) walk(join(src, d));
files.push(join(src, 'pages/print/register/RegisterPrints.tsx'), join(src, 'pages/register/EReceipt.tsx'));
const missing = new Set();
for (const f of files) {
  const s = readFileSync(f, 'utf8');
  for (const m of s.matchAll(/\bt\('((?:gu|re|ui|agent)\.[a-z0-9_.]+)'/g)) if (!m[1].endsWith('.') && EN[m[1]] === undefined) missing.add(m[1] + '  (' + f.split(/[\/]/).pop() + ')');
}
const fam = {
  'gu.auto.': ['first_timer', 'regular', 'lapsed', 'big_spender', 'no_shows', 'birthday_soon', 'happy', 'unhappy', 'allergy'],
  'gu.seg.': ['all', 'regulars', 'first_timers', 'lapsed', 'vip', 'birthdays', 'unhappy', 'allergy'],
  'gu.channel.': ['sms', 'whatsapp', 'email'],
  'gu.consent.': ['granted', 'revoked', 'none', 'marketing', 'feedback'],
  'gu.consent.q.': ['marketing', 'feedback'],
  'gu.diet.': ['vegetarian', 'vegan', 'gluten_free', 'dairy_free', 'nut_free', 'halal', 'kosher'],
  'gu.move.': ['earn', 'redeem', 'adjust', 'expire'],
  'gu.src.': ['staff', 'register', 'agent', 'phone', 'walk_in', 'online', 'booking', 'form'],
  're.aud.': ['everyone', 'regulars', 'first_timers', 'lapsed', 'birthdays', 'vip', 'happy'],
  're.camp.st.': ['draft', 'proposed', 'scheduled', 'sending', 'sent', 'cancelled'],
  're.cat.src.': ['phone', 'form', 'agent'],
  're.cat.st.': ['new', 'quoted', 'won', 'lost'],
  're.fb.rec.': ['none', 'drafted', 'sent', 'resolved'],
  're.j.': ['post_visit', 'first_visit', 'fourth_visit', 'birthday', 'lapsed', 'rebook', 'slow_shift'],
  're.msg.': ['sent', 'queued', 'failed', 'blocked'],
  're.purpose.': ['marketing', 'feedback', 'transactional'],
};
for (const [p, list] of Object.entries(fam)) for (const k of list) if (EN[p + k] === undefined) missing.add(p + k);
for (const k of ['re.minutes_after', 're.days_after', 're.days_before', 're.days_away', 're.days_between']) if (EN[k] === undefined) missing.add(k);
const dash = Object.entries(EN).filter(([k, v]) => /^(gu|re)\./.test(k) && /[\u2013\u2014]/.test(v));
console.log(missing.size === 0 ? 'i18n: every key exists' : 'MISSING:\n' + [...missing].join('\n'));
if (dash.length) console.log('DASHES:', dash);
process.exitCode = missing.size === 0 && dash.length === 0 ? 0 : 1;
