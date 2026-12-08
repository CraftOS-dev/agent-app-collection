// Bookings flows end to end on a freshly reset database (BUILD_SPEC 14.3):
// an empty sweep (anonymous, owner, agent, host stand, a server on a
// register, a kitchen screen), then availability (pacing, turn times,
// blocks, combinations, table availability types, online maximum), online
// pacing never exceeded, double booking refused, the agent's booking and its
// proposed move, seating (the check on the right tables, the floor seated),
// finish on check.closed with the turn time (over 4 hours left out of the
// stats), reserved on the floor within 60 minutes, the offer when a check
// opens on a booked table, confirmations and reminders exactly once at the
// right moments (simulated time, and PocketBase's cron API for the real
// minute job), late and no-show prompts, the waitlist (quote, text, seat,
// accuracy), the public pages (book, manage, change, confirm, cancel within
// policy, waitlist join and status, no other guest's data, rate limits),
// slow shifts written once 48 hours ahead, and permission refusals.
//   node flows.mjs <app dir> <port>     (on a reset database, with testhooks)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { t, done, sleep } from './harness.mjs';
import { seed } from './seed.mjs';

const [appDir, portArg] = process.argv.slice(2);
const port = Number(portArg || 3247);
const base = 'http://127.0.0.1:' + port;
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const pre = client({ port, app: appDir });
const ops = JSON.parse(readFileSync(join(appDir, 'tools', 'operations.catalog.json'), 'utf8')).operations;
const mine = ops.filter((o) => /^(bookings|waitlist|booking-shifts|booking-settings|book|wait)\./.test(o.name));
const reads = mine.filter((o) => o.executor.method === 'GET').map((o) => o.name);
const no5xx = (r) => r.status < 500;
const statusOf = (r) => r.status + (r.body && r.body.code ? ' ' + r.body.code : '');

/* -------------------------------------------------------- empty sweep */

for (const name of reads) {
  const r1 = await pre.call(name, { slug: 'nowhere', day: '2026-12-01', party: 2, token: 'x'.repeat(28) }, { as: 'anon' });
  t('before setup anon ' + name + ' no 5xx', no5xx(r1), statusOf(r1));
  const r2 = await pre.call(name, {}, { as: 'agent' });
  t('before setup agent ' + name + ' no 5xx', no5xx(r2), statusOf(r2));
}

const w = await seed(appDir, port, { devices: false });
const { api, T, staff, outlet } = w;
const own = { as: 'owner' };
const agent = { as: 'agent' };
const day = (n) => new Date(Date.parse(w.today + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const D1 = day(1);
const D2 = day(2);
const ids = (labels) => labels.map((l) => T[l]);

// Empty sweep after setup (no bookings yet) as every kind of caller.
await api.device('host');
await api.unlock('host', staff.Hana.id, '4325');
await api.device('register');
await api.unlock('register', staff.Ben.id, '4321');
await api.device('kitchen');
for (const name of reads) {
  const p = { day: D1, party: 2 };
  for (const as of ['owner', 'agent', 'device:host', 'device:register', 'device:kitchen', 'anon']) {
    const r = await api.call(name, name.startsWith('book.') || name.startsWith('wait.') ? { slug: 'bangsar', token: 'y'.repeat(28) } : name === 'bookings.get' ? { booking: 'nope' } : p, { as });
    t('empty ' + as + ' ' + name + ' no 5xx', no5xx(r), statusOf(r));
  }
}
const kitchenDay = await api.call('bookings.day', {}, { as: 'device:kitchen' });
t('a kitchen screen cannot read the bookings', kitchenDay.status === 401 || kitchenDay.status === 403, statusOf(kitchenDay));
const serverDay = await api.call('bookings.day', {}, { as: 'device:register' });
t('a server on a register reads the day', serverDay.status === 200, statusOf(serverDay));

/* -------------------------------------------------------- availability */

const avail = (p, as = own) => api.op('bookings.availability', Object.assign({ day: D1 }, p), as);
const at = (list, time) => list.find((s) => s.time === time);
let a2 = await avail({ party: 2 });
t('slots of Lunch and Dinner for tomorrow', a2.length === 11 + 17, a2.length);
t('a two goes to a two-top first', at(a2, '19:00').tables[0] === T.T3, at(a2, '19:00').tables);
const on2 = await avail({ party: 2, mode: 'online' });
const offered = new Set(on2.flatMap((s) => s.tables));
t('online never offers walk-in or in-house tables', !offered.has(T.T1) && !offered.has(T.T2) && !offered.has(T.T8), [...offered]);
const a4 = await avail({ party: 4 });
t('people get the in-house four-top first', at(a4, '19:00').tables[0] === T.T8, at(a4, '19:00').tables);
const a10 = await avail({ party: 10 });
t('a party of ten joins the combinable six-tops', JSON.stringify(at(a10, '19:00').tables.slice().sort()) === JSON.stringify(ids(['T9', 'T10']).sort()), at(a10, '19:00').tables);
const a9on = await avail({ party: 9, mode: 'online' });
t('online refuses a party over the online maximum', at(a9on, '19:00').ok === false && at(a9on, '19:00').reason === 'party', at(a9on, '19:00'));
const a20 = await avail({ party: 30 });
t('no table for thirty', at(a20, '19:00').ok === false && at(a20, '19:00').reason === 'tables');

// Pacing: 4 covers a slot at 19:00 for this test.
const dinner = w.shifts.dinner;
await api.op('booking-shifts.update', { shift: dinner.id, pacing: { default_covers: 10, per_slot: { '19:00': 4 } } }, own);
const pub = (p) => api.call('book.create', Object.assign({ slug: 'bangsar', day: D1, time: '19:00', party: 2, name: 'Guest', phone: '+6012' + String(Math.floor(Math.random() * 1e7)).padStart(7, '0') }, p), { as: 'anon' });
const o1 = await pub({ name: 'Online One' });
const o2 = await pub({ name: 'Online Two' });
const o3 = await pub({ name: 'Online Three' });
t('online books up to pacing', o1.status === 200 && o2.status === 200, [statusOf(o1), statusOf(o2)]);
t('online never exceeds pacing', o3.status === 409 && o3.body.data.reason === 'pacing' && o3.body.data.alternatives.length > 0, o3.body);
const ag = await api.call('bookings.create', { day: D1, time: '19:00', party: 2, name: 'Agent Guest', phone: '+60111222333' }, agent);
t('the agent keeps pacing too', ag.status === 409 && ag.body.data.reason === 'pacing', statusOf(ag));
const over = await api.call('bookings.create', { day: D1, time: '19:00', party: 2, name: 'Walk Phone', phone: '+60111222334' }, own);
t('a person may book over pacing', over.status === 200, statusOf(over));
const slot19 = at(await avail({ party: 2 }), '19:00');
t('pacing shows the slot over its cap', slot19.covers_left === -2, slot19.covers_left);
const dayD1 = await api.op('bookings.day', { day: D1 }, own);
const pslot = dayD1.shifts.find((s) => s.name === 'Dinner').slots.find((s) => s.time === '19:00');
t('the day shows booked covers against pacing per slot', pslot.booked === 6 && pslot.pacing === 4, pslot);

// Turn times: a two holds its table 75 minutes; a double booking is refused.
const b1 = await api.op('bookings.create', { day: D1, time: '17:30', party: 2, name: 'Turn Test', phone: '+60100000001', tables: [T.T7] }, own);
t('booking ends after the turn of a two', b1.end === '18:45' && b1.tables[0] === T.T7, b1.end);
const dbl = await api.call('bookings.create', { day: D1, time: '18:30', party: 2, name: 'Double', phone: '+60100000002', tables: [T.T7] }, own);
t('double booking a table is refused', dbl.status === 409 && dbl.body.code === 'table_taken', statusOf(dbl));
const after = await api.call('bookings.create', { day: D1, time: '18:45', party: 2, name: 'After Turn', phone: '+60100000003', tables: [T.T7] }, own);
t('the table is free again at the end of the turn', after.status === 200, statusOf(after));
const small = await api.call('bookings.create', { day: D1, time: '12:00', party: 5, name: 'Too Many', phone: '+60100000004', tables: [T.T5] }, own);
t('a table too small is refused', small.status === 409 && small.body.code === 'too_small', statusOf(small));
const kept = await api.call('bookings.create', { day: D1, time: '12:00', party: 2, name: 'Agent T1', phone: '+60100000005', tables: [T.T1] }, agent);
t('the agent cannot book a walk-in table', kept.status === 409 && kept.body.code === 'table_kept', statusOf(kept));

// Blocks: the whole outlet, then one table.
const blk = await api.op('booking-shifts.block', { day: D1, from: '20:00', to: '21:00', reason: 'Private event' }, own);
const a2b = await avail({ party: 2 });
t('a block closes its slots', at(a2b, '20:00').reason === 'blocked' && at(a2b, '20:45').reason === 'blocked' && at(a2b, '21:00').ok, [at(a2b, '20:00').reason, at(a2b, '21:00').reason]);
await api.op('booking-shifts.unblock', { block: blk.id }, own);
await api.op('booking-shifts.block', { day: D1, from: '11:00', to: '15:00', tables: [T.T3, T.T4], reason: 'Held' }, own);
const a2t = await avail({ party: 2 });
t('a table block keeps its tables out', !at(a2t, '12:00').tables.includes(T.T3) && at(a2t, '12:00').ok, at(a2t, '12:00').tables);
const blkd = await api.call('bookings.create', { day: D1, time: '12:00', party: 2, name: 'Blocked', phone: '+60100000006', tables: [T.T3] }, own);
t('booking a blocked table is refused', blkd.status === 409 && blkd.body.code === 'table_taken', statusOf(blkd));

// Combinations booked and held.
const big = await api.op('bookings.create', { day: D1, time: '18:30', party: 11, name: 'Big Party', phone: '+60100000007' }, own);
t('a big party books joined tables', big.tables.length === 2 && big.table_labels.sort().join('+') === 'T10+T9', big.table_labels);
const big2 = at(await avail({ party: 11 }), '19:00');
t('joined tables are held for the turn', big2.ok === false || !big2.tables.includes(T.T9), big2);

/* --------------------------------------------------- agent and proposals */

const ab = await api.op('bookings.create', { day: D1, time: '13:00', party: 3, name: 'Chat Guest', phone: '+60123000111' }, agent);
t('an agent booking lands booked with source agent', ab.status === 'booked' && ab.source === 'agent' && ab.token === undefined, [ab.status, ab.source, ab.token]);
const mv = await api.op('bookings.update', { booking: ab.id, time: '13:30', why: 'The guest asked for later' }, agent);
const still = await api.op('bookings.get', { booking: ab.id }, own);
t('an agent move becomes a proposal', mv.proposal !== undefined && still.time === '13:00', mv);
const props = await api.op('proposals.list', { status: 'pending' }, own);
const prop = (props.proposals || props.items || props).find((x) => x.id === mv.proposal);
t('the proposal shows before and after', prop && prop.kind === 'bookings' && JSON.stringify(prop.changes[0].fields || []).includes('13:30'), prop && prop.changes);
await api.op('proposals.accept', { proposal: mv.proposal }, own);
const moved = await api.op('bookings.get', { booking: ab.id }, own);
t('accepting the proposal moves the booking', moved.time === '13:30', moved.time);
for (const [name, p] of [
  ['bookings.cancel', { booking: ab.id }],
  ['bookings.no-show', { booking: ab.id }],
  ['bookings.seat', { booking: ab.id }],
  ['bookings.walk-in', { party: 2, table: T.T1 }],
  ['booking-settings.save', { public: { on: false } }],
  ['booking-shifts.add', { name: 'X', from: '15:00', to: '16:00' }],
  ['waitlist.seat', { entry: 'x' }],
  ['bookings.deposit', { booking: ab.id, status: 'taken' }],
  ['book.create', { slug: 'bangsar' }],
]) {
  const r = await api.call(name, p, agent);
  t('the agent is refused ' + name, r.status === 403, statusOf(r));
}
const note = await api.op('bookings.note', { booking: ab.id, note: 'Window please', occasion: 'birthday' }, agent);
t('the agent notes on a booking directly', note.note === 'Window please' && note.occasion === 'birthday');

/* ---------------------------------------------- seating and turn times */

const live0 = await api.op('bookings.day', {}, own);
const nowMin = live0.now_min;
const slotNow = (add) => {
  const m = Math.ceil((nowMin + add) / 15) * 15;
  return m <= 23 * 60 + 45 ? String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0') : null;
};
const soon = slotNow(30);
if (soon !== null) {
  const sb = await api.op('bookings.create', { day: w.today, time: soon, party: 4, name: 'Soon Party', phone: '+60100000010', tables: [T.T6] }, { as: 'device:host' });
  const fl = await api.op('floor.live', {}, own);
  const t6 = fl.items.find((x) => x.id === T.T6);
  t('the floor shows reserved within 60 minutes', t6.state === 'reserved' && t6.booking && t6.booking.booking === sb.id, t6.state);
  const later = slotNow(105);
  if (later !== null) {
    await api.op('bookings.create', { day: w.today, time: later, party: 2, name: 'Later Party', phone: '+60100000011', tables: [T.T7] }, own);
    const fl2 = await api.op('floor.live', {}, own);
    t('a booking further than an hour is not reserved yet', fl2.items.find((x) => x.id === T.T7).state === 'free', fl2.items.find((x) => x.id === T.T7).state);
  }
  const seated = await api.op('bookings.seat', { booking: sb.id }, { as: 'device:host' });
  t('seating opens a check on the booking table', seated.check && seated.check.table === T.T6 && seated.booking.status === 'seated', seated);
  const chk = await api.op('checks.get', { check: seated.check.id }, own);
  const raw = await api.op('test.bk-check', { check: seated.check.id }, own);
  t('the check carries the booking, covers and source booking', raw.booking === sb.id && chk.covers === 4 && chk.source === 'booking' && raw.guest === sb.guest && raw.guest !== '', [raw.booking, chk.covers, chk.source]);
  const fl3 = await api.op('floor.live', {}, own);
  t('the floor shows the table seated', fl3.items.find((x) => x.id === T.T6).state === 'seated');
  await api.op('test.bk-age-check', { booking: sb.id, minutes: 80 }, own);
  const withLine = await api.op('checks.add-lines', { check: chk.id, lines: [{ item: w.item, qty: 1 }] }, own);
  const total = withLine.money ? withLine.money.due : withLine.totals.total_minor;
  await api.op('checks.pay', { check: chk.id, payments: [{ tender: 'card', amount_minor: total, ref: 'auth 1' }] }, own);
  const fin = await api.op('bookings.get', { booking: sb.id }, own);
  t('the booking finishes when its check closes', fin.status === 'finished' && fin.finished_at !== '', fin.status);
  t('turn time runs Seated to Finished', fin.turn_min >= 79 && fin.turn_min <= 82, fin.turn_min);

  // A stay over four hours is left out of the turn stats.
  const lng = await api.op('bookings.walk-in', { party: 2, table: T.T3 }, { as: 'device:host' });
  t('a walk-in seats at once with its check', lng.booking.source === 'walk_in' && lng.booking.status === 'seated' && lng.check.table === T.T3);
  await api.op('test.bk-age-check', { booking: lng.booking.id, minutes: 300 }, own);
  const c2 = await api.op('checks.add-lines', { check: lng.check.id, lines: [{ item: w.item, qty: 1 }] }, own);
  await api.op('checks.pay', { check: lng.check.id, payments: [{ tender: 'card', amount_minor: c2.money ? c2.money.due : c2.totals.total_minor, ref: 'auth 2' }] }, own);
  const st = await api.op('bookings.stats', {}, own);
  t('stays over 4 hours stay out of the turn stats', st.turns['3-4'].n === 1 && st.turns['3-4'].median >= 79 && st.turns['1-2'].n === 0, st.turns);

  // The offer: a check opened on a booked table.
  const ob = await api.op('bookings.create', { day: w.today, time: soon, party: 2, name: 'Offer Party', phone: '+60100000012', tables: [T.T5] }, own);
  const opened = await api.op('checks.open', { table: T.T5, covers: 2 }, { as: 'device:register' });
  const dd = await api.op('bookings.day', {}, own);
  t('a check opened on a booked table offers that booking', dd.prompts.some((p) => p.kind === 'offer' && p.booking === ob.id && p.check === opened.id), dd.prompts);
  const took = await api.op('bookings.seat', { booking: ob.id, check: opened.id }, { as: 'device:host' });
  const oc = await api.op('test.bk-check', { check: opened.id }, own);
  t('seating with the offered check links it', took.booking.status === 'seated' && took.booking.check === opened.id && oc.booking === ob.id);
} else console.log('skip: too late in the day for today flows');

/* ------------------------------------- confirmations, reminders, prompts */

// Three days ahead, so its 24 hour reminder moment is always still to come when the suite runs (booked
// on D1 after 19:30 local the 24 hour reminder would be skipped as booked after its moment).
const DR = day(3);
const rb = await api.op('bookings.create', { day: DR, time: '19:30', party: 2, name: 'Remind Me', phone: '+60100000020', email: 'remind@example.com' }, own);
const starts = Date.parse(rb.starts_at.replace(' ', 'T'));
const msgs = async (id) => api.op('test.bk-messages', { ref: id }, own);
const cron = (ms, job = 'minute') => api.op('test.bk-cron', { job, at: new Date(ms).toISOString() }, own);
// Each send is one claim on the booking (reminders.<key>) and its message rows (one per channel tried:
// with no provider set up a channel is blocked and the next one is tried); a second run adds nothing.
const count = async (id, tpl) => (await msgs(id)).filter((m) => m.template === tpl).length;
const remOf = async (id) => (await api.op('bookings.get', { booking: id }, own)).reminders;
const c0 = await count(rb.id, 'booking_confirmed');
t('the confirmation goes at booking time', c0 >= 1 && (await remOf(rb.id)).confirm !== undefined, c0);
await cron(Date.now());
await cron(Date.now() + 60000);
t('the confirmation goes once', (await count(rb.id, 'booking_confirmed')) === c0);
await cron(starts - 25 * 3600000);
t('no reminder before its hour', (await count(rb.id, 'booking_reminder')) === 0 && (await remOf(rb.id)).h24 === undefined);
await cron(starts - 24 * 3600000 + 60000);
const r1 = await count(rb.id, 'booking_reminder');
await cron(starts - 24 * 3600000 + 120000);
let rk = await remOf(rb.id);
t('the 24 hour reminder goes once', r1 >= 1 && (await count(rb.id, 'booking_reminder')) === r1 && rk.h24 !== undefined && rk.h2 === undefined, r1);
await cron(starts - 2 * 3600000 + 60000);
const r2 = await count(rb.id, 'booking_reminder');
await cron(starts - 2 * 3600000 + 90000);
rk = await remOf(rb.id);
t('the 2 hour reminder goes once', r2 > r1 && (await count(rb.id, 'booking_reminder')) === r2 && rk.h2 !== undefined, [r1, r2]);
await cron(starts + 10 * 60000);
t('not late inside the grace', (await api.op('bookings.get', { booking: rb.id }, own)).status === 'booked');
await cron(starts + 16 * 60000);
t('late after the grace', (await api.op('bookings.get', { booking: rb.id }, own)).status === 'late');
let notes = await api.op('test.bk-notifications', {}, own);
t('the host is prompted once that the party is late', notes.filter((n) => n.ref === 'booking:' + rb.id + ':late').length === 1, notes);
await cron(starts + 25 * 60000);
t('no no-show prompt before its minutes', notes.filter((n) => n.ref === 'booking:' + rb.id + ':no_show').length === 0);
await cron(starts + 31 * 60000);
await cron(starts + 32 * 60000);
notes = await api.op('test.bk-notifications', {}, own);
t('the no-show prompt comes once', notes.filter((n) => n.ref === 'booking:' + rb.id + ':no_show').length === 1, notes.length);
const dl = await api.op('bookings.day', { day: DR }, own);
t('the day lists the no-show prompt', dl.prompts.some((p) => p.kind === 'no_show' && p.booking === rb.id));
const ns = await api.call('bookings.no-show', { booking: rb.id }, own);
t('a no-show waits for its time', ns.status === 409 && ns.body.code === 'too_early', statusOf(ns));

// Booked after a reminder's moment: that reminder is skipped; a blocked channel passes to the next.
await api.op('test.bk-block-channel', { channel: 'whatsapp', on: true }, own);
const late = await api.op('bookings.create', { day: D1, time: '12:30', party: 2, name: 'Short Notice', phone: '+60100000021' }, own);
const ls = Date.parse(late.starts_at.replace(' ', 'T'));
const lm = await msgs(late.id);
t('a blocked channel passes to the next', lm.length >= 2 && lm[0].channel === 'whatsapp' && lm[0].status === 'blocked' && lm[1].channel === 'sms', lm.map((m) => m.channel + ':' + m.status));
await api.op('test.bk-block-channel', { channel: 'whatsapp', on: false }, own);
if (ls - 24 * 3600000 < Date.now()) {
  await cron(ls - 2 * 3600000 + 60000);
  const lr = (await msgs(late.id)).filter((m) => m.template === 'booking_reminder');
  const g = await api.op('bookings.get', { booking: late.id }, own);
  t('a reminder whose moment passed before booking is skipped', lr.length >= 1 && g.reminders.h2 !== undefined && g.reminders.h24.skipped === 'booked_after', [lr.length, g.reminders.h24]);
}

// The real minute job through PocketBase's cron API.
const su = JSON.parse(readFileSync(join(appDir, '.superuser'), 'utf8'));
const auth = await (await fetch(base + '/api/collections/_superusers/auth-with-password', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identity: su.email, password: su.password }) })).json();
const crons = await (await fetch(base + '/api/crons', { headers: { authorization: auth.token } })).json();
t('PocketBase lists the minute job', Array.isArray(crons) && crons.some((c) => c.id === 'ro_minute'), crons);
const soon2 = slotNow(60);
if (soon2 !== null) {
  const cb = await api.op('bookings.create', { day: w.today, time: soon2, party: 2, name: 'Cron Path', phone: '+60100000030' }, own);
  await api.op('test.bk-age-created', { booking: cb.id, minutes: 180 }, own);
  const cc = await count(cb.id, 'booking_confirmed');
  // PocketBase runs a triggered job in the background: wait for it.
  await fetch(base + '/api/crons/ro_minute', { method: 'POST', headers: { authorization: auth.token } });
  for (let i = 0; i < 40 && (await remOf(cb.id)).h2 === undefined; i++) await sleep(250);
  await sleep(500);
  const cr = await count(cb.id, 'booking_reminder');
  for (let i = 0; i < 2; i++) await fetch(base + '/api/crons/ro_minute', { method: 'POST', headers: { authorization: auth.token } });
  await sleep(2500);
  const ck = await remOf(cb.id);
  t('through the cron API the 2 hour reminder goes once', cr >= 1 && (await count(cb.id, 'booking_reminder')) === cr && (await count(cb.id, 'booking_confirmed')) === cc && ck.h2 !== undefined, [cc, cr]);
}

/* ------------------------------------------------------------ waitlist */

const q = await api.op('waitlist.quote', { party: 2 }, { as: 'device:host' });
t('a quote is suggested from the tables', typeof q.quote_min === 'number', q);
const e1 = await api.op('waitlist.add', { name: 'Wait One', party: 2, phone: '+60100000040' }, { as: 'device:host' });
t('a walk-in joins the waitlist with the suggested quote', e1.status === 'waiting' && e1.quote_min === q.quote_min && e1.token.length >= 20);
t('the party gets its place-in-line text', (await count(e1.id, 'waitlist_joined')) >= 1);
const nt = await api.op('waitlist.notify', { entry: e1.id }, { as: 'device:host' });
const tr = await count(e1.id, 'table_ready');
t('table ready texts at once', nt.status === 'notified' && tr >= 1 && nt.reminders.ready !== undefined);
await cron(Date.now() + 60000);
t('the table-ready text goes once', (await count(e1.id, 'table_ready')) === tr);
const free = (await api.op('floor.live', {}, own)).items.find((x) => x.state === 'free' && x.seats >= 2 && x.kind === 'table');
const ws = await api.op('waitlist.seat', { entry: e1.id, table: free.id }, { as: 'device:host' });
t('seating from the waitlist opens the check and keeps the wait', ws.entry.status === 'seated' && ws.check.table === free.id && ws.booking.source === 'walk_in' && ws.booking.quote_min === e1.first_quote_min, ws.entry);
const st2 = await api.op('bookings.stats', {}, own);
t('quote accuracy is recorded', st2.quotes.n === 1 && st2.quotes.within_5_pct !== null, st2.quotes);
const e2 = await api.op('waitlist.add', { name: 'Wait Two', party: 4, quote_min: 25 }, agent);
t('the agent may add a caller to the waitlist', e2.status === 'waiting' && e2.quote_min === 25 && e2.token === undefined);
const rm = await api.op('waitlist.remove', { entry: e2.id }, { as: 'device:host' });
t('a party that walked away leaves the list', rm.status === 'left');

/* -------------------------------------------------------- public pages */

const page = await api.op('book.page', { slug: 'bangsar' }, { as: 'anon' });
t('the booking page opens by slug', page.on === true && page.outlet.name === 'Bangsar' && page.max_party === 8 && page.allergens.length > 0, page);
t('the booking page shows no internal data', page.outlet.id === undefined && JSON.stringify(page).indexOf(outlet) < 0);
const pav = await api.op('bookings.availability', { slug: 'bangsar', day: D2, party: 2 }, { as: 'anon' });
// next_day (integration-2): a time after midnight of a late shift is on the next calendar day.
t('public availability answers times only', pav.length > 0 && Object.keys(pav[0]).sort().join(',') === 'next_day,ok,shift_name,time', Object.keys(pav[0]));
const okTime = pav.find((s) => s.ok).time;
const made = await api.op('book.create', { slug: 'bangsar', day: D2, time: okTime, party: 2, name: 'Pat Online', phone: '+60100000050', email: 'pat@example.com', occasion: 'anniversary', allergies: { codes: ['peanuts'], note: '' }, marketing: false }, { as: 'anon' });
t('a guest books online and gets a token', made.token.length >= 20 && made.status === 'booked' && made.can_cancel && made.can_change, made);
t('the online booking view carries no tables or ids', made.tables === undefined && made.id === undefined && made.guest === undefined);
const got = await api.op('book.get', { token: made.token }, { as: 'anon' });
t('the manage link reads the booking', got.name === 'Pat Online' && got.time === okTime);
const ch = await api.op('book.change', { token: made.token, party: 3 }, { as: 'anon' });
t('the guest changes the party online', ch.party === 3);
const cf = await api.op('book.confirm', { token: made.token }, { as: 'anon' });
t('the guest confirms online', cf.status === 'confirmed');
const cn = await api.op('book.cancel', { token: made.token }, { as: 'anon' });
t('the guest cancels within the policy', cn.status === 'cancelled' && cn.can_cancel === false);
const bad = await api.call('book.get', { token: 'z'.repeat(28) }, { as: 'anon' });
t('an unknown token reads nothing', bad.status === 404, statusOf(bad));
const mk = await api.op('book.create', { slug: 'bangsar', day: D2, time: okTime, party: 2, name: 'Marketing Yes', email: 'yes@example.com', marketing: true }, { as: 'anon' });
const mkb = (await api.op('bookings.list', { from: D2, to: D2, q: 'Marketing Yes' }, own))[0];
t('the marketing tick is recorded with the booking', mk.token && mkb && mkb.id !== undefined);
const soonOnline = slotNow(75);
if (soonOnline !== null) {
  const so = await api.call('book.create', { slug: 'bangsar', day: w.today, time: soonOnline, party: 2, name: 'Cutoff', phone: '+60100000051' }, { as: 'anon' });
  if (so.status === 200) {
    const cut = await api.call('book.cancel', { token: so.body.token }, { as: 'anon' });
    t('cancelling online closes inside the window', cut.status === 409 && cut.body.code === 'too_late', statusOf(cut));
  }
}
const ph = '+60100000099';
const many = [];
for (let i = 0; i < 5; i++) many.push(await api.call('book.create', { slug: 'bangsar', day: day(3 + i), time: '12:00', party: 2, name: 'Spam', phone: ph }, { as: 'anon' }));
t('one phone holds at most four bookings to come', many.slice(0, 4).every((r) => r.status === 200) && many[4].status === 409 && many[4].body.code === 'too_many', many.map(statusOf));

// Waitlist page.
const wp0 = await api.op('wait.page', { slug: 'bangsar' }, { as: 'anon' });
t('the waitlist page is off by default', wp0.on === false);
const jn0 = await api.call('wait.join', { slug: 'bangsar', name: 'Remote', phone: '+60100000060', party: 2 }, { as: 'anon' });
t('joining is refused while off', jn0.status === 409, statusOf(jn0));
await api.op('booking-settings.save', { public: { waitlist: true } }, own);
const wp = await api.op('wait.page', { slug: 'bangsar' }, { as: 'anon' });
t('the waitlist page opens when switched on (all-day shift)', wp.on === true && typeof wp.quotes['2'] === 'number', wp);
const jn = await api.op('wait.join', { slug: 'bangsar', name: 'Remote Guest', phone: '+60100000061', party: 2 }, { as: 'anon' });
t('a guest joins the waitlist remotely', jn.token.length >= 20 && jn.status === 'waiting' && jn.position >= 1, jn);
const ws2 = await api.op('wait.status', { token: jn.token }, { as: 'anon' });
t('the status page shows place and quote only', ws2.position === jn.position && Object.keys(ws2).indexOf('phone') < 0 && Object.keys(ws2).indexOf('id') < 0, Object.keys(ws2));
const dup = await api.call('wait.join', { slug: 'bangsar', name: 'Again', phone: '+60100000061', party: 2 }, { as: 'anon' });
t('the same phone joins once', dup.status === 409, statusOf(dup));
const lv = await api.op('wait.leave', { token: jn.token }, { as: 'anon' });
t('a guest leaves the waitlist', lv.status === 'left' && lv.position === 0);

// Rate limits (raw requests; the client would wait on 429).
let limited = 0;
for (let i = 0; i < 16; i++) {
  const r = await fetch(base + '/api/ops/book/create', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slug: 'bangsar' }) });
  await r.text();
  if (r.status === 429) limited++;
}
t('public booking is rate-limited per address', limited > 0, limited);

/* ---------------------------------------------------------- slow shifts */

// Dinner of D2 starts at 17:30 local: run the hourly job 36 hours before it.
const sample = await api.op('bookings.create', { day: D2, time: '17:30', party: 2, name: 'Slow Sample', phone: '+60100000070' }, own);
const dStart = Date.parse(sample.starts_at.replace(' ', 'T'));
await sleep(1100);
await cron(dStart - 36 * 3600000, 'hourly');
await cron(dStart - 35 * 3600000, 'hourly');
const slow = await api.op('test.bk-slow', {}, own);
const d2slow = slow.filter((s) => s.day === D2 && s.period === 'Dinner');
t('a slow shift is written once 48 hours ahead', d2slow.length === 1 && d2slow[0].fill_pct < 40, slow);

/* ---------------------------------------------------------- permissions */

const srv = await api.call('bookings.create', { day: D2, time: '12:00', party: 2, name: 'Server Try' }, { as: 'device:register' });
t('a server cannot make bookings', srv.status === 403, statusOf(srv));
const hostSet = await api.call('booking-settings.save', { public: { on: false } }, { as: 'device:host' });
t('a host cannot change the settings', hostSet.status === 403, statusOf(hostSet));
const dep = await api.op('booking-settings.save', { policies: { deposit: { on: true, min_party: 6, amount_minor: 5000, per: 'person' } } }, own);
t('a deposit policy is recorded', dep.policies.deposit.on === true);
const db = await api.op('bookings.create', { day: D2, time: '12:30', party: 6, name: 'Deposit Party', phone: '+60100000080' }, own);
t('a big party gets the deposit asked', db.deposit.status === 'requested' && db.deposit.amount_minor === 30000, db.deposit);
const waive = await api.call('bookings.deposit', { booking: db.id, status: 'none' }, { as: 'device:host' });
t('waiving a deposit needs a manager', waive.status === 409 && waive.body.code === 'needs_approval', statusOf(waive));
const take = await api.op('bookings.deposit', { booking: db.id, status: 'taken', ref: 'TX1' }, { as: 'device:host' });
t('a host records a deposit taken', take.deposit.status === 'taken');

done('bookings flows');
