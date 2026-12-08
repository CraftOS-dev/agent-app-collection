// Integration 2 through the operations, on a fresh database (with hooks/ copied into pb_hooks):
// guests at the register (attach from a register device, the guest on the check view, consent per
// channel), the guest's allergies on the check and the kitchen (auto mark, edit for this visit,
// Save to guest, take off, the agent refused), a booking's guest and allergies when it is seated,
// loyalty at the register (balance, redeem as a loyalty discount, points on the receipt and the
// e-receipt), device kinds and their modules, guest-facing words in the outlet's locale.
//   node backend.mjs <app dir> <port>
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [appDir, portArg] = process.argv.slice(2);
const port = Number(portArg || 3256);
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port, app: appDir });
const results = [];
const t = (name, ok, detail) => {
  results.push({ name, ok: !!ok });
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (!ok && detail !== undefined ? '  ' + JSON.stringify(detail).slice(0, 700) : ''));
};
const O = { as: 'owner' };
const R = { as: 'device:register' };
const A = { as: 'agent' };
const codesOf = (a) => (a && Array.isArray(a.codes) ? [...a.codes].sort().join(',') : '');

/* ---------------------------------------------------------------- world */
const s = await api.setup();
const outlet = s.outlet.id;
await api.op('outlets.update', { outlet, address: '12 Jalan Telawi', public_slug: 'telawi' }, O);
const roles = await api.op('roles.list', {}, O);
const role = (code) => roles.find((r) => r.code === code).id;
const ben = await api.op('staff.add', { name: 'Ben Tan', display_name: 'Ben', role: role('server'), pin: '4321', colour: 3 }, O);
const st = await api.op('stations.list', { outlet }, O);
const kitchen = (st.stations ?? st).find((x) => x.kind === 'prep');
const cat = await api.op('categories.add', { name: 'Mains', station: kitchen.id, course: 'mains' }, O);
const nasi = (await api.op('items.add', { name: 'Nasi lemak', category: cat.id, price: '22.00', tax_class: 'food', status: 'live' }, O)).id;
const teh = (await api.op('items.add', { name: 'Teh tarik', category: cat.id, price: '5.00', tax_class: 'drink', status: 'live' }, O)).id;
const main = (await api.op('areas.list', {}, O))[0];
await api.op('floor.save', { area: main.id, expected_version: 0, edits: [1, 2, 3].map((i) => ({ op: 'add', kind: 'table', label: 'T' + i, shape: 'square', seats: 4, x: 100 + i * 200, y: 100, w: 100, h: 100 })) }, O);
const T = {};
for (const it of (await api.op('floor.live', {}, O)).items) if (it.kind === 'table') T[it.label] = it.id;
await api.device('register');
await api.unlock('register', ben.id, '4321');

/* ------------------------------------------- 1. a guest at the register */
const g = (await api.op('guests.upsert', { name: 'Aminah Yusof', phone: '012-345 6789', outlet }, R)).guest;
t('a server adds a guest from the register', g.name === 'Aminah Yusof' && g.phone.startsWith('+60'), g);
await api.op('consent.grant', { guest: g.id, channel: 'sms', purpose: 'feedback', outlet, source: 'At the register' }, R);
await api.op('consent.grant', { guest: g.id, channel: 'whatsapp', purpose: 'marketing', outlet, source: 'At the register' }, R);
const gv = (await api.op('guests.get', { guest: g.id }, O)).guest ?? (await api.op('guests.get', { guest: g.id }, O));
t('consent recorded per channel and purpose (feedback by SMS, offers by WhatsApp, nothing else)', gv.consent.sms.feedback === 'granted' && gv.consent.whatsapp.marketing === 'granted' && gv.consent.sms.marketing !== 'granted' && gv.consent.email.feedback !== 'granted', gv.consent);
await api.op('guests.update', { guest: g.id, allergies: { codes: ['peanuts'], note: 'severe' }, vip: true }, O);

let c = await api.op('checks.open', { table: T.T1, covers: 2, lines: [{ item: nasi, qty: 1, seat: 1 }] }, R);
c = await api.op('checks.fire', { check: c.id }, R);
c = c.check ?? c;
const fired = c.lines.find((l) => l.state === 'fired');
t('a line is sent before the guest is known', fired !== undefined && fired.allergy === null, c.lines);

let at = await api.op('guests.attach', { check: c.id, guest: g.id }, R);
let v = at.check_view;
t('guests.attach answers the check with the guest (name, visits, VIP)', v.guest === g.id && v.guest_profile.name === 'Aminah Yusof' && v.guest_profile.vip === true && typeof v.guest_profile.visits === 'number', v.guest_profile);
t('the guest\'s allergy becomes the whole check\'s mark, tagged with the guest', codesOf(v.allergies.all) === 'peanuts' && v.allergies.all.note === 'severe' && v.allergies.all.guest === g.id, v.allergies);
t('the sent line carries it', codesOf(v.lines.find((l) => l.id === fired.id).allergy) === 'peanuts');
let kc = await api.op('kitchen.check', { check: c.id }, O);
t('the kitchen item of the sent line shows the allergy (red chip data)', JSON.stringify(kc).includes('peanuts'), kc);
v = await api.op('checks.add-lines', { check: c.id, lines: [{ item: teh, qty: 1, seat: 2 }], expected_version: v.version }, R);
t('a line added later carries the allergy too', codesOf(v.lines.find((l) => l.item === teh).allergy) === 'peanuts');
const shown = await api.op('checks.get', { check: c.id }, O);
t('checks.get shows the guest on the check', shown.guest_profile !== null && shown.guest_profile.id === g.id);

// Taken off: the guest's own mark goes with them, on the check and in the kitchen.
at = await api.op('guests.attach', { check: c.id, guest: '' }, R);
v = at.check_view;
t('taking the guest off removes their mark and the lines follow', v.guest === '' && v.guest_profile === null && v.allergies.all === undefined && v.lines.every((l) => l.allergy === null), v.allergies);
kc = await api.op('kitchen.check', { check: c.id }, O);
t('the kitchen item loses it too', !JSON.stringify(kc).includes('peanuts'), kc);
at = await api.op('guests.attach', { check: c.id, guest: g.id }, R);
v = at.check_view;
t('put back on: the mark is back', codesOf(v.allergies.all) === 'peanuts');

// The server edits it for this visit: the profile stays.
v = await api.op('checks.allergy', { check: c.id, codes: ['peanuts', 'milk'], note: 'severe' }, R);
let prof = await api.op('guests.get', { guest: g.id }, O);
prof = prof.guest ?? prof;
t('an edit for this visit leaves the profile as it was', codesOf(v.allergies.all) === 'milk,peanuts' && codesOf(prof.allergies) === 'peanuts' && v.allergies.all.guest === undefined, { check: v.allergies, profile: prof.allergies });
kc = await api.op('kitchen.check', { check: c.id }, O);
t('the kitchen gets the edited allergy', JSON.stringify(kc).includes('milk'));
// Hand marks stay when the guest goes (an allergy is never dropped by accident).
v = (await api.op('guests.attach', { check: c.id, guest: '' }, R)).check_view;
t('a mark a person set stays when the guest is taken off', codesOf(v.allergies.all) === 'milk,peanuts');
v = (await api.op('guests.attach', { check: c.id, guest: g.id }, R)).check_view;
t('the guest back on a hand-marked check: their codes join it', codesOf(v.allergies.all) === 'milk,peanuts');
// Save to guest.
v = await api.op('checks.allergy', { check: c.id, codes: ['peanuts', 'milk', 'sesame'], note: 'severe', save_to_guest: true }, R);
prof = await api.op('guests.get', { guest: g.id }, O);
prof = prof.guest ?? prof;
t('Save to guest writes the profile and tags the mark', codesOf(prof.allergies) === 'milk,peanuts,sesame' && v.allergies.all.guest === g.id, { profile: prof.allergies, mark: v.allergies.all });
const bad = await api.call('checks.allergy', { check: c.id, line: v.lines[0].id, codes: ['milk'], save_to_guest: true }, R);
t('Save to guest goes with the whole check only', bad.status === 400, bad.body);
const draft = await api.op('checks.open', { mode: 'counter', lines: [{ item: teh, qty: 1 }] }, A);
const ag = await api.call('checks.allergy', { check: draft.id, codes: ['milk'], save_to_guest: true }, A);
t('your AI agent cannot save an allergy to a guest profile', ag.status === 403 && ag.body.code === 'agent_not_permitted', ag.body);
const ng = await api.call('checks.allergy', { check: draft.id, codes: ['milk'], save_to_guest: true }, O);
t('Save to guest needs a guest on the check', ng.status === 409 && ng.body.code === 'no_guest', ng.body);

/* ----------------------------------------------- 1b. a booking seated */
const today = (await api.op('bookings.day', {}, O)).today;
const wd = ((d) => (d === 0 ? 7 : d))(new Date(today + 'T00:00:00Z').getUTCDay());
await api.op('booking-shifts.add', { name: 'All day', days: [wd], from: '00:00', to: '23:45' }, O);
const g2 = (await api.op('guests.upsert', { name: 'Kumar Raj', phone: '+60 12 999 8877', outlet }, O)).guest;
await api.op('guests.update', { guest: g2.id, allergies: { codes: ['sesame'], note: '' } }, O);
const nowMin = (await api.op('bookings.day', {}, O)).now_min;
const soon = String(Math.floor((Math.min(nowMin + 30, 23 * 60)) / 60)).padStart(2, '0') + ':' + String(Math.floor((Math.min(nowMin + 30, 23 * 60) % 60) / 15) * 15).padStart(2, '0');
const bk = await api.op('bookings.create', { day: today, time: soon, party: 3, name: 'Kumar Raj', phone: '+60 12 999 8877', tables: [T.T2], allergies: { codes: ['fish'], note: 'no anchovies' } }, O);
t('the booking found the guest by phone', bk.guest === g2.id, { booking: bk.guest, guest: g2.id });
const seated = await api.op('bookings.seat', { booking: bk.id }, O);
const sc = await api.op('checks.get', { check: seated.check.id }, O);
t('seating puts the booking\'s guest on the check', sc.guest === g2.id && sc.guest_profile.name === 'Kumar Raj' && sc.booking === bk.id, { guest: sc.guest, booking: sc.booking });
t('the check carries the guest\'s and the booking\'s allergies (whole check)', codesOf(sc.allergies.all) === 'fish,sesame' && sc.allergies.all.note.includes('no anchovies'), sc.allergies);
let sc2 = await api.op('checks.add-lines', { check: sc.id, lines: [{ item: nasi, qty: 1 }], expected_version: sc.version }, R);
sc2 = await api.op('checks.fire', { check: sc.id }, R);
kc = await api.op('kitchen.check', { check: sc.id }, O);
t('the kitchen ticket of the seated booking shows fish and sesame', JSON.stringify(kc).includes('fish') && JSON.stringify(kc).includes('sesame'), kc);

/* ---------------------------------------------------- 3. loyalty at the register */
await api.op('loyalty.program-save', { name: 'Mamak Club', active: true, earn: 'visit', earn_rate: 10, tiers: [{ name: 'Silver', min_points: 0 }, { name: 'Gold', min_points: 100 }], rewards: [{ name: 'RM5 off', points: 20, kind: 'amount', value_minor: 500 }] }, O);
await api.op('loyalty.adjust', { guest: g.id, points: 30, reason: 'Welcome' }, O);
const bal = await api.op('loyalty.balance', { guest: g.id }, R);
const reward = bal.rewards.find((x) => x.name === 'RM5 off');
t('the register reads the balance, tier and the reward they can take', bal.points === 30 && bal.tier === 'Silver' && reward !== undefined && reward.can === true, bal);
let cur = await api.op('checks.get', { check: c.id }, R);
const before = cur.totals.total_minor;
const red = await api.op('loyalty.redeem', { guest: g.id, check: c.id, reward: reward.code, expected_version: cur.version }, R);
cur = red.check;
t('redeeming turns the reward into a check discount with reason loyalty', cur.discounts.length === 1 && cur.discounts[0].reason === 'loyalty' && cur.totals.total_minor < before, { d: cur.discounts, before, after: cur.totals.total_minor });
const agr = await api.call('loyalty.redeem', { guest: g.id, check: c.id, reward: reward.code }, A);
t('your AI agent cannot redeem', agr.status === 403, agr.body);
const paid = await api.op('checks.pay', { check: c.id, payments: [{ tender: 'card', ref: 'T1' }], expected_version: cur.version }, R);
t('the check closes', paid.closed === true && paid.sale !== null, paid);
const rc = await api.op('sales.receipt', { sale: paid.sale.id }, R);
t('the receipt shows the points earned, used and the balance', rc.loyalty !== null && rc.loyalty.earned === 10 && rc.loyalty.redeemed === 20 && rc.loyalty.balance === 20 && rc.loyalty.program === 'Mamak Club', rc.loyalty);
const pub = await api.op('sales.public', { token: rc.token }, { as: 'anon' });
t('the e-receipt shows them, with the outlet locale and time zone', pub.loyalty !== null && pub.loyalty.balance === 20 && pub.locale !== '' && pub.timezone === 'Asia/Kuala_Lumpur', { loyalty: pub.loyalty, locale: pub.locale, tz: pub.timezone });
const reach = await api.op('reach.receipt', { token: rc.token }, { as: 'anon' });
t('the receipt carries the feedback link (every guest)', typeof reach.feedback === 'string' && reach.feedback !== '', reach);
const counter = await api.op('checks.open', { mode: 'counter', lines: [{ item: teh, qty: 1 }] }, R);
const cpaid = await api.op('checks.pay', { check: counter.id, payments: [{ tender: 'card', ref: 'C1' }] }, R);
const crc = await api.op('sales.receipt', { sale: cpaid.sale.id }, R);
t('a sale without a guest has no loyalty lines', crc.loyalty === null, crc.loyalty);

/* ------------------------------------------------- 5. device kinds and modules */
const shell = await api.op('app.shell', {}, O);
const host = await api.call('devices.add', { outlet, name: 'Host stand', kind: 'host' }, O);
t('a host stand pairs with bookings shipped', host.status === 200 && shell.modules.includes('bookings'), host.body);
const kiosk = await api.call('devices.add', { outlet, name: 'Clock', kind: 'kiosk' }, O);
t('a kiosk pairs only when its module ships', shell.modules.includes('team') ? kiosk.status === 200 : kiosk.status === 409 && kiosk.body.code === 'module_missing', kiosk.body);

/* ---------------------------------------------- 8. guest words in the outlet's locale */
const w = async (minor, currency, locale, day, time) => api.op('test.i2-words', { minor, currency, locale, day: day ?? '', time: time ?? '' }, O);
const de = await w(149050, 'EUR', 'de-DE', '2026-11-20', '19:30');
t('German: 1.490,50 €, Fr., 20. Nov., 19:30', de.money === '1.490,50 €' && de.day === 'Fr., 20. Nov.' && de.time === '19:30', de);
const my = await w(1490, 'MYR', 'en-MY', '2026-11-20', '19:30');
t('Malaysia: RM 14.90, Fri 20 Nov, 7:30 pm', my.money === 'RM 14.90' && my.day === 'Fri 20 Nov' && my.time === '7:30 pm', my);
const ja = await w(1490, 'JPY', 'ja-JP', '2026-11-20', '19:30');
t('Japan: ¥1,490 (no decimals), 11月20日(金), 19:30', ja.money === '¥1,490' && ja.day === '11月20日(金)' && ja.time === '19:30', ja);
const fr = await w(123456, 'EUR', 'fr-FR');
t('France: 1 234,56 € (narrow space grouping)', fr.money === '1' + String.fromCharCode(0x202f) + '234,56 €', fr);
const us = await w(1490, 'USD', 'en-US', '2026-11-20');
t('US: $14.90, Fri, Nov 20', us.money === '$14.90' && us.day === 'Fri, Nov 20', us);
const ms = await w(-500, 'MYR', 'ms-MY');
t('a refund: -RM 5.00', ms.money === '-RM 5.00', ms);

const failed = results.filter((r) => !r.ok);
console.log('\nintegration-2 backend: ' + (results.length - failed.length) + '/' + results.length + ' passed');
if (failed.length > 0) {
  console.log('failed: ' + failed.map((f) => f.name).join('; '));
  process.exitCode = 1;
}
