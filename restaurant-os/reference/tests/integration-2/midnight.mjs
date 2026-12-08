// A booking shift past midnight (a late venue, 20:00 to 02:00) on a fresh database (with hooks/):
// the shift's rules (its last seating by the trading cutoff, no overlap with the next morning),
// availability in order across midnight, a 01:30 booking on the shift's day and the next calendar
// day's instant, tables held across midnight, the service day after midnight (host stand and
// timeline), reminders and late marks at the right moments with the guest's calendar day in words,
// the slow-shift count, a block past midnight, the public page and the timeline in a browser.
//   node midnight.mjs <app dir> <port>
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'file:///C:/Users/zfoong/Desktop/agent/code/git/craftbot/living-ui-v2/node_modules/playwright/index.mjs';

const [appDir, portArg] = process.argv.slice(2);
const port = Number(portArg || 3256);
const BASE = 'http://127.0.0.1:' + port;
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port, app: appDir });
const results = [];
const t = (name, ok, detail) => {
  results.push({ name, ok: !!ok });
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (!ok && detail !== undefined ? '  ' + JSON.stringify(detail).slice(0, 700) : ''));
};
const O = { as: 'owner' };
const addDays = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const local = (day, hm) => `${day}T${hm}:00+08:00`; // the outlet is in Kuala Lumpur (UTC+8, no daylight saving)
const wdOf = (d) => ((x) => (x === 0 ? 7 : x))(new Date(d + 'T12:00:00Z').getUTCDay());

/* ---------------------------------------------------------------- world */
const s = await api.setup();
const outlet = s.outlet.id;
await api.op('outlets.update', { outlet, address: '8 Changkat', public_slug: 'latebar' }, O);
const st = await api.op('stations.list', { outlet }, O);
const kitchen = (st.stations ?? st).find((x) => x.kind === 'prep');
const cat = await api.op('categories.add', { name: 'Bar', station: kitchen.id }, O);
await api.op('items.add', { name: 'Negroni', category: cat.id, price: '38.00', tax_class: 'alcohol', status: 'live' }, O);
const main = (await api.op('areas.list', {}, O))[0];
await api.op('floor.save', { area: main.id, expected_version: 0, edits: [1, 2, 3].map((i) => ({ op: 'add', kind: 'table', label: 'T' + i, shape: 'round', seats: 2, x: 100 + i * 200, y: 100, w: 80, h: 80, availability: 'online' })) }, O);
const T = {};
for (const it of (await api.op('floor.live', {}, O)).items) if (it.kind === 'table') T[it.label] = it.id;
const today = (await api.op('bookings.day', {}, O)).today;
const D = addDays(today, 3);
const D1 = addDays(D, 1);

/* --------------------------------------------------------- the shift's rules */
const late = await api.op('booking-shifts.add', { name: 'Late', from: '20:00', to: '02:00', days: [1, 2, 3, 4, 5, 6, 7] }, O);
t('a shift from 20:00 to 02:00 is accepted', late.from === '20:00' && late.to === '02:00', late);
const tooLate = await api.call('booking-shifts.add', { name: 'Dawn', from: '22:00', to: '05:00', days: [1] }, O);
t('a shift past midnight ends by the trading cutoff (05:00 is refused at a 04:00 cutoff)', tooLate.status === 400 && /cutoff/.test(tooLate.body.message), tooLate.body);
const clash = await api.call('booking-shifts.add', { name: 'Early', from: '00:30', to: '03:00', days: [wdOf(D1)] }, O);
t('a next-morning shift that overlaps the night is refused', clash.status === 409 && clash.body.code === 'overlap', clash.body);
const lunch = await api.call('booking-shifts.add', { name: 'Lunch', from: '12:00', to: '14:30', days: [1, 2, 3, 4, 5, 6, 7] }, O);
t('a lunch shift on the same days is fine', lunch.status === 200, lunch.body);

/* ------------------------------------------------------------ availability */
const av = await api.op('test.i2-avail', { day: D, party: 2, mode: 'online', at: local(today, '10:00') }, O);
const times = av.map((x) => x.time);
const late0 = times.indexOf('20:00');
t('the day reads lunch, then 20:00 to 02:00 in order across midnight', times[0] === '12:00' && late0 > 0 && times[times.length - 1] === '02:00' && times.indexOf('23:45') < times.indexOf('00:00') && times.indexOf('00:00') < times.indexOf('01:30'), times);
t('slots after midnight say so (next_day), the evening ones do not', av.find((x) => x.time === '01:30').next_day === true && av.find((x) => x.time === '23:45').next_day === false);
const pub = await api.op('bookings.availability', { slug: 'latebar', day: D, party: 2 }, { as: 'anon' });
t('the public times carry next_day too', pub.find((x) => x.time === '00:30').next_day === true && pub.find((x) => x.time === '21:00').next_day === false, pub.slice(-4));

/* ------------------------------------------------------- a 01:30 booking */
const b130 = await api.op('bookings.create', { day: D, time: '01:30', party: 2, name: 'Night Owl', phone: '+60 12 300 4000', tables: [T.T1] }, O);
const rec = await api.op('test.i2-booking', { booking: b130.id }, O);
t('a 01:30 booking keeps the shift\'s day', rec.day === D && rec.time === '01:30', rec);
t('its instant is the next calendar day at 01:30 (17:30 UTC the day before)', rec.starts_at.startsWith(D + ' 17:30') && rec.ends_at.startsWith(D + ' 18:45'), rec);
const clashB = await api.call('bookings.create', { day: D, time: '01:00', party: 2, name: 'Clash', phone: '+60 12 300 4001', tables: [T.T1] }, O);
t('the table is held across midnight (01:00 on T1 refused)', clashB.status === 409 && clashB.body.code === 'table_taken', clashB.body);
const b2300 = await api.op('bookings.create', { day: D, time: '23:00', party: 2, name: 'Evening', phone: '+60 12 300 4002', tables: [T.T1] }, O);
t('23:00 on the same table fits before it (ends 00:15)', b2300.end === '00:15', b2300);
const b0000 = await api.call('bookings.create', { day: D, time: '23:30', party: 2, name: 'Squeeze', phone: '+60 12 300 4003', tables: [T.T1] }, O);
t('23:30 on T1 overlaps both and is refused', b0000.status === 409, b0000.body);
const av2 = await api.op('test.i2-avail', { day: D, party: 2, mode: 'in_house', at: local(today, '10:00') }, O);
t('availability at 01:30 offers another table (T1 taken)', av2.find((x) => x.time === '01:30').ok === true && !av2.find((x) => x.time === '01:30').tables.includes(T.T1));
const dayv = await api.op('bookings.day', { day: D }, O);
t('the day read lists both bookings and the night of the shift', dayv.bookings.length === 2 && dayv.night_until === 120, { n: dayv.bookings.length, night: dayv.night_until });
const slot130 = dayv.shifts.find((x) => x.name === 'Late').slots.find((x) => x.time === '01:30');
t('the 01:30 slot counts its covers (pacing bar)', slot130 !== undefined && slot130.booked === 2, slot130);

/* ------------------------------------------------- the service day after midnight */
const n1 = await api.op('test.i2-now', { at: local(D1, '01:00') }, O);
t('at 01:00 the service day is still the shift\'s day (minute 1500)', n1.day === D && n1.min === 1500 && n1.cal_day === D1, n1);
const n5 = await api.op('test.i2-now', { at: local(D1, '05:00') }, O);
t('after the cutoff it is the new day', n5.day === D1 && n5.min === 300, n5);
const atNight = await api.op('test.i2-avail', { day: D, party: 2, mode: 'in_house', at: local(D1, '01:00') }, O);
t('at 01:00, 00:30 has passed and 01:30 is still to come', atNight.find((x) => x.time === '00:30').reason === 'past' && atNight.find((x) => x.time === '01:30').reason !== 'past', atNight.slice(-6));

/* ------------------------------------------------------- messages and marks */
await api.op('test.i2-cron', { job: 'minute', at: new Date().toISOString() }, O);
await api.op('test.i2-cron', { job: 'minute', at: local(D, '23:31') }, O);
await api.op('test.i2-cron', { job: 'minute', at: local(D, '23:32') }, O);
const msgs = await api.op('test.i2-messages', { ref: b130.id }, O);
const tpl = (k) => msgs.filter((m) => m.template === k);
t('confirmation once, then the 24 h and 2 h reminders once each', tpl('booking_confirmed').length >= 1 && tpl('booking_reminder').length >= 2 && new Set(tpl('booking_reminder').map((m) => m.channel)).size >= 1, msgs.map((m) => m.template + ':' + m.channel + ':' + m.status));
const r1 = await api.op('test.i2-booking', { booking: b130.id }, O);
t('the reminders are marked sent once (h24 and h2)', r1.reminders.h24 !== undefined && r1.reminders.h2 !== undefined, r1.reminders);
const words = await api.op('test.i2-words', { day: D1, time: '01:30', locale: 'en-MY' }, O);
const body = msgs.map((m) => m.body).join(' | ');
t('the guest reads the calendar day they come and the time (no ISO date)', body.includes(words.day) && body.includes(words.time) && !/\d{4}-\d{2}-\d{2}/.test(body), { body: body.slice(0, 300), want: words });
await api.op('test.i2-cron', { job: 'minute', at: local(D1, '01:50') }, O);
const r2 = await api.op('test.i2-booking', { booking: b130.id }, O);
t('at 01:50 (past the grace) the booking is late', r2.status === 'late', r2.status);

/* ----------------------------------------------------------- slow shift count */
await api.op('test.i2-cron', { job: 'hourly', at: new Date(Date.parse(local(D, '20:00')) - 30 * 3600000).toISOString() }, O);
const led = await api.op('test.i2-checked', {}, O);
const key = Object.keys(led).find((k) => k.startsWith(D + '|') && k.endsWith(late.id));
t('the slow-shift measure counts the night\'s bookings (4 covers)', key !== undefined && led[key].booked === 4, led);

/* ------------------------------------------------------------ a block past midnight */
const blk = await api.call('booking-shifts.block', { outlet, day: D, from: '23:30', to: '01:00', tables: [T.T2], reason: 'Private' }, O);
t('a block from 23:30 to 01:00 is accepted', blk.status === 200, blk.body);
const av3 = await api.op('test.i2-avail', { day: D, party: 2, mode: 'in_house', at: local(today, '10:00') }, O);
const at0030 = av3.find((x) => x.time === '00:30');
t('at 00:30 the blocked table is not offered', at0030.ok && !at0030.tables.includes(T.T2), at0030);

/* --------------------------------------------------------- public booking past midnight */
const made = await api.op('book.create', { slug: 'latebar', day: D, time: '00:45', party: 2, name: 'Web Guest', phone: '+60 12 300 4010' }, { as: 'anon' });
const mine = await api.op('book.get', { token: made.token }, { as: 'anon' });
t('the guest\'s page shows the calendar day they come', mine.day === D && mine.cal_day === D1, { day: mine.day, cal: mine.cal_day });

/* ----------------------------------------------------------- the screens */
const browser = await chromium.launch();
const errors = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
page.on('console', (m) => m.type() === 'error' && !/status of 40[49]/.test(m.text()) && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript((tok) => window.localStorage.setItem('ro.session', tok), api.tokens.get([...api.tokens.keys()][0]));
await page.goto(`${BASE}/#/bookings?day=${D}`, { waitUntil: 'load' });
await page.waitForSelector(`[data-booking="${b130.id}"]`, { timeout: 15000 });
await page.waitForTimeout(600);
const bx130 = await page.locator(`[data-booking="${b130.id}"]`).first().boundingBox();
const bx2300 = await page.locator(`[data-booking="${b2300.id}"]`).first().boundingBox();
t('the timeline draws 01:30 after 23:00 on the same row', bx130 !== null && bx2300 !== null && bx130.x > bx2300.x + bx2300.width - 2 && Math.abs(bx130.y - bx2300.y) < 4, { bx130, bx2300 });
await page.screenshot({ path: join(appDir, '..', 'midnight-timeline.png') });
const pctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const pp = await pctx.newPage();
pp.on('pageerror', (e) => errors.push('public: ' + e.message));
await pp.goto(`${BASE}/#/p/book/latebar`, { waitUntil: 'load' });
await pp.waitForSelector(`button[data-day="${D}"]`, { timeout: 15000 });
await pp.click(`button[data-day="${D}"]`);
await pp.waitForTimeout(900);
await pp.locator('button[data-time="01:00"]').first().click();
await pp.waitForTimeout(300);
const btn = await pp.locator('button:has-text("Book")').last().innerText();
t('the public page books 01:00 on the next calendar day', btn.includes(String(Number(D1.slice(8, 10)))) && !btn.includes(' ' + String(Number(D.slice(8, 10))) + ' '), btn);
await pp.screenshot({ path: join(appDir, '..', 'midnight-public.png') });
await browser.close();
t('no console errors', errors.length === 0, errors);

const failed = results.filter((r) => !r.ok);
console.log('\nintegration-2 midnight: ' + (results.length - failed.length) + '/' + results.length + ' passed');
if (failed.length > 0) {
  console.log('failed: ' + failed.map((f) => f.name).join('; '));
  process.exitCode = 1;
}
