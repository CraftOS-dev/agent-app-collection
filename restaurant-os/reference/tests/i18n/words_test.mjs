// Guest words (texts, emailed receipt, offers) in Arabic and Malay: days, times, money, digits.
//   node words_test.mjs [port] [app dir]
import { pathToFileURL } from 'node:url';
const HERE = 'C:/Users/zfoong/AppData/Local/Temp/claude/c--Users-zfoong-Desktop-agent-code-git-living-ui-marketplace/0785e98b-ce8d-485e-8078-009e8b26417f/scratchpad/ros/i18n';
const PORT = Number(process.argv[2] ?? 3257);
const APP = process.argv[3] ?? process.env.RO_APP ?? HERE + '/app';
const { client } = await import(pathToFileURL(APP + '/tools/dev/api.mjs').href);
const api = client({ port: PORT, app: APP });
const tok = await api.call('auth.login', { email: 'owner@restaurant.test', password: 'demo-pass-1' }, { as: 'anon' });
api.setToken('owner@restaurant.test', tok.body.token);
const cases = [
  { country: 'MY', locale: 'en-MY', language: 'en', currency: 'MYR' },
  { country: 'MY', locale: 'en-MY', language: 'ms', currency: 'MYR' },
  { country: 'MY', locale: 'en-MY', language: 'ar', currency: 'MYR' },
  { country: 'SA', locale: 'en-SA', language: '', currency: 'SAR' },
  { country: 'AE', locale: 'en-AE', language: 'ar', currency: 'AED' },
  { country: 'SA', locale: 'ar-JO', language: 'ar', currency: 'JOD' },
  { country: 'DE', locale: 'de-DE', language: '', currency: 'EUR' },
];
const r = await api.op('zzi18n.words', { cases: JSON.stringify(cases) }, { as: 'owner' });
let pass = 0;
let fail = 0;
const ok = (name, cond, got) => {
  if (cond) pass++;
  else fail++;
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (cond ? '' : '  got ' + JSON.stringify(got)));
};
const [en, ms, arMy, sa, ae, jo, de] = r.cases;
console.log('languages with catalogs:', r.languages.join(', '));
for (const c of r.cases) console.log(`\n# ${c.case.country} ${c.case.locale} lang=${c.language} locale=${c.locale}\n  day ${c.day} | time ${c.time} / ${c.morning} | money ${c.money} / ${c.negative}\n  offer: ${c.offer}\n  receipt: ${c.receipt_subject} | ${c.points}\n  booking_confirmed: ${c.msgs.booking_confirmed}\n  waitlist_joined: ${c.msgs.waitlist_joined}`);
console.log('');
ok('English unchanged: Sat 21 Nov 7:30 pm RM 1,234.50', en.day === 'Sat 21 Nov' && en.time === '7:30 pm' && en.money === 'RM 1,234.50' && en.msgs.booking_confirmed.includes('your table for 4 on Sat 21 Nov at 7:30 pm is booked'), en);
ok('Malay outlet language at an en-MY outlet writes ms-my', ms.language === 'ms' && ms.locale === 'ms-my', [ms.language, ms.locale]);
ok('Malay day and time: Sab 21 Nov, 19:30', ms.day === 'Sab 21 Nov' && ms.time === '19:30', [ms.day, ms.time]);
ok('Malay booking text', ms.msgs.booking_confirmed.includes('meja anda untuk 4 orang pada Sab 21 Nov jam 19:30 telah ditempah'), ms.msgs.booking_confirmed);
ok('Malay money stays RM 1,234.50', ms.money === 'RM 1,234.50', ms.money);
ok('Malay offer words', ms.offer === 'Diskaun RM 10.00 untuk kunjungan seterusnya', ms.offer);
ok('Arabic at a Malaysian outlet: Western digits, Arabic names', arMy.day === 'السبت، 21 نوفمبر' && arMy.time === '7:30 م', [arMy.day, arMy.time]);
ok('Saudi outlet speaks Arabic by default (country data)', sa.language === 'ar' && sa.locale === 'ar-sa', [sa.language, sa.locale]);
ok('Saudi: Eastern Arabic digits in day and time', sa.day === 'السبت، ٢١ نوفمبر' && sa.time === '٧:٣٠ م', [sa.day, sa.time]);
ok('Saudi money: ١٬٢٣٤٫٥٠ ر.س.', sa.money === '١٬٢٣٤٫٥٠ ر.س.', sa.money);
ok('Saudi booking text: Eastern digits for the day and the party', sa.msgs.booking_confirmed.includes('٢١') && sa.msgs.booking_confirmed.includes('عدد الأشخاص ٤'), sa.msgs.booking_confirmed);
ok('UAE: Western digits, dirham sign after the number', ae.money === '1,234.50 د.إ.' && ae.day === 'السبت، 21 نوفمبر', [ae.money, ae.day]);
ok('Jordan-style locale names the month the Levant way', jo.day.includes('تشرين الثاني') && jo.day.includes('٢١'), jo.day);
ok('German outlet without a German catalog: English words, German formats', de.language === 'en' && de.day === 'Sa., 21. Nov.' && de.money === '1.234,50 €', [de.language, de.day, de.money]);
ok('Arabic emailed receipt subject', sa.receipt_subject === 'إيصالك R-000123', sa.receipt_subject);
ok('Malay waitlist text with the quote', ms.msgs.waitlist_joined.includes('lebih kurang 25 minit'), ms.msgs.waitlist_joined);
ok('no ISO day in any text', r.cases.every((c) => Object.values(c.msgs).every((m) => !/2026-11-21/.test(m))), null);
ok('no en or em dash in any text', r.cases.every((c) => Object.values(c.msgs).every((m) => !/[\u2013\u2014]/.test(m))), null);
console.log(`\n${pass}/${pass + fail} passed`);
process.exitCode = fail === 0 ? 0 : 1;
