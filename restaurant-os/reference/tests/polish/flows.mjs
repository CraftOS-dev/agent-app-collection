// The polish pass, end to end on a fresh database (no scratch hooks needed):
//   1. a platform-paid delivery order closes with the channel's own "Paid by <channel>" tender, the
//      day closes, the tender shows apart in the day's tenders and in payouts; cash on delivery stays open
//   2. (the timings are timing.mjs) the close path still writes what it wrote: one sale, its payments
//      with the sale, the check paid
//   3. purchase orders: a person marks an order sent (how, a note, who); the agent's send job still works
//   4. orders.draft and orders.update answer your AI agent the line keys in their short answer
//   5. roles: a cashier reads the X report of their own drawer (blind: no cash), not another's;
//      a server seats a booking; servers may use the host stand
//   7. every JSON param your AI agent may send gives its shape and an example
//   node flows.mjs <app dir> <port>
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [appDir, portArg] = process.argv.slice(2);
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port: Number(portArg || 3255), app: appDir });
const O = { as: 'owner' };
const AG = { as: 'agent' };
let pass = 0;
let fail = 0;
const t = (name, ok, detail) => {
  if (ok) pass++;
  else fail++;
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || detail === undefined ? '' : ' :: ' + JSON.stringify(detail).slice(0, 400)));
};

const st = await api.op('setup.status', {}, { as: 'anon' });
if (!st.needed) throw new Error('reset the database first');
const s = await api.setup();
const outlet = s.outlet.id;

// A small menu.
const stations = (await api.op('stations.list', { outlet }, O)).stations;
const kitchen = stations.find((x) => x.kind === 'prep');
const cat = await api.op('categories.add', { name: 'Mains', station: kitchen.id, course: 'mains' }, O);
const items = [];
for (const [name, price] of [['Nasi lemak', '18.00'], ['Mee goreng', '16.50'], ['Teh tarik', '5.50']]) items.push(await api.op('items.add', { name, category: cat.id, price, prep_min: 8, tax_class: 'food', status: 'live' }, O));

/* ------------------------------------------------ 1. platform-paid orders */
const ch = await api.op('channels.connect', { outlet, provider: 'webhook', kind: 'delivery', name: 'MakanGo', auto_accept: false, auto_fire: true, commission_bp: 2500 }, O);
const own = 'paid_' + ch.id;
t('1 a delivery channel without a tender gets its own', ch.tender === own, ch.tender);
let o1 = await api.op('outlets.get', { outlet }, O);
const tn = (o1.tenders || []).find((x) => x.code === own);
t('1 the outlet has "Paid by MakanGo", kind platform', tn !== undefined && tn.name === 'Paid by MakanGo' && tn.kind === 'platform' && tn.active === true, tn);
const rs = await api.op('register.state', { outlet }, O);
t('1 the register reads the tenders, the platform one marked (the screen leaves it out)', rs.outlet.tenders.some((x) => x.code === own && x.kind === 'platform'), rs.outlet.tenders);

const placed = await api.op('channel-orders.add', { channel: ch.id, lines: [{ item: items[0].id, qty: 2 }, { item: items[2].id, qty: 1 }], external_id: 'mg-1', display_id: 'MG-1001', mode: 'delivery', name: 'Aina', paid: true }, O);
// Keyed in by a person: accepted at once (and fired: the channel fires by itself).
await api.call('channel-orders.accept', { order: placed.id }, O);
const done1 = await api.op('channel-orders.done', { order: placed.id, status: 'delivered' }, O);
t('1 delivered: the check is paid (not left open)', done1.check_open === false, done1);
const idOf = (c) => (c && typeof c === 'object' ? c.id : c);
const chk = await api.op('checks.get', { check: idOf(done1.check) || idOf(placed.check) }, O);
t('1 the check closed with the platform tender', chk.status === 'paid' && chk.payments.length === 1 && chk.payments[0].tender === own, chk.payments);

// Cash on delivery (the platform says the order is not paid): stays open for the person who takes the money.
const cod = await api.op('channel-orders.add', { channel: ch.id, lines: [{ item: items[1].id, qty: 1 }], external_id: 'mg-2', display_id: 'MG-1002', mode: 'delivery', name: 'Ravi', paid: false }, O);
await api.call('channel-orders.accept', { order: cod.id }, O);
const done2 = await api.op('channel-orders.done', { order: cod.id, status: 'delivered' }, O);
t('1 cash on delivery stays open', done2.check_open === true, done2);
const close1 = await api.call('days.close', { outlet }, O);
t('1 the day waits for the open cash-on-delivery check only', close1.status === 409 && close1.body.code === 'day_blocked' && close1.body.data.blockers.filter((b) => b.kind === 'check').length === 1, close1.body);
await api.op('shifts.open', { outlet, float_minor: 10000 }, O).catch(() => null);
const codCheck = await api.op('checks.get', { check: idOf(done2.check) || idOf(cod.check) }, O);
await api.op('checks.pay', { check: codCheck.id, payments: [{ tender: 'cash', tendered_minor: codCheck.total_minor + 1000 }] }, O);
const sh = await api.op('shifts.current', { outlet }, O);
if (sh.shift) await api.op('shifts.close', { shift: sh.shift.id, counted_minor: sh.shift.expected_minor ?? sh.shift.report?.expected_minor ?? 0 }, O).catch(() => null);
const closed = await api.call('days.close', { outlet }, O);
t('1 the day closes', closed.status === 200, closed.body);
const dayv = closed.body;
const tens = (dayv.summary && dayv.summary.tenders) || [];
t('1 the day\'s tenders show "Paid by MakanGo" apart from cash', tens.some((x) => x.tender === own && x.name === 'Paid by MakanGo' && x.kind === 'platform') && tens.some((x) => x.kind === 'cash'), tens);
const ps = await api.op('payouts.summary', { outlet }, O);
const pr = (ps.channels || []).find((x) => x.channel === ch.id);
t('1 payouts: paid by the platform and paid here apart', pr && pr.platform_paid_minor > 0 && pr.paid_here_minor > 0 && pr.platform_paid_minor + pr.paid_here_minor === pr.sales_minor, pr);

// The tender follows the channel's name; a tender emptied becomes the channel's own again.
await api.op('channels.update', { channel: ch.id, name: 'MakanGo Express', expected_version: (await api.op('channels.get', { channel: ch.id }, O)).version }, O);
o1 = await api.op('outlets.get', { outlet }, O);
t('1 renamed channel: its tender is "Paid by MakanGo Express"', (o1.tenders || []).find((x) => x.code === own)?.name === 'Paid by MakanGo Express', o1.tenders);
const c2 = await api.op('channels.get', { channel: ch.id }, O);
await api.op('channels.update', { channel: ch.id, tender: 'card', expected_version: c2.version }, O);
t('1 a tender chosen by a person is kept', (await api.op('channels.get', { channel: ch.id }, O)).tender === 'card');
const c3 = await api.op('channels.get', { channel: ch.id }, O);
await api.op('channels.update', { channel: ch.id, tender: '', expected_version: c3.version }, O);
t('1 emptied: back to its own tender', (await api.op('channels.get', { channel: ch.id }, O)).tender === own);
// A person editing tenders in Settings keeps the platform one.
o1 = await api.op('outlets.get', { outlet }, O);
const up = await api.call('outlets.update', { outlet, tenders: o1.tenders }, O);
t('1 outlets.update accepts the platform tender back', up.status === 200 && (up.body.tenders || []).some((x) => x.code === own && x.kind === 'platform'), up.body);

/* ------------------------------------------- 2. the close path's records */
const c4 = await api.op('checks.open', { outlet, mode: 'takeaway', lines: [{ item: items[1].id, qty: 1 }] }, O);
const paid = await api.op('checks.pay', { check: c4.id, payments: [{ tender: 'card', amount_minor: Math.floor(c4.total_minor / 2) }] }, O);
t('2 a part payment keeps the check open', paid.closed === false && paid.balance_minor > 0, paid);
const paid2 = await api.op('checks.pay', { check: c4.id, payments: [{ tender: 'card' }] }, O);
const sale = paid2.sale;
t('2 the rest closes it into one sale', paid2.closed === true && sale !== null && sale.payments.length === 2, paid2);
const view = await api.op('checks.get', { check: c4.id }, O);
t('2 every payment carries the sale; the takeaway was sent on pay', view.payments.every((p) => p.sale === sale.id) && paid2.sent.length === 1 && view.status === 'paid', { payments: view.payments, sent: paid2.sent });
const v2 = await api.op('sales.verify', { outlet }, O).catch((e) => e.body);
t('2 the sales chain verifies', v2 && (v2.ok === true || v2.valid === true || v2.broken === 0), v2);

/* ------------------------------------------------ 3 and 4. purchase orders */
const sup = await api.op('suppliers.add', { name: 'Pasar Borong', email: 'orders@pasar.test', order_channel: 'whatsapp', lead_days: 1 }, O);
const lines = [];
for (let i = 0; i < 12; i++) {
  const it = await api.op('stock-edit.add', { outlet, name: 'Ingredient number ' + (i + 1) + ' with a long supplier name', count_unit: 'kg', category: 'Produce' }, O);
  await api.op('suppliers.item-save', { supplier: sup.id, item: it.id, pack: 'Box 10 kg', pack_qty: 10, price: '30.00', preferred: true }, O);
  lines.push({ item: it.id, qty: 10, reason: 'par 20 kg, 6 kg on hand, delivery Thursday morning before service' });
}
const d = await api.op('orders.draft', { supplier: sup.id, outlet, lines: JSON.stringify(lines) }, AG);
const ll = d.lines_list || [];
t('4 the agent\'s short draft answer keeps every line with its keys', d.more !== undefined && ll.length === 12 && ll.every((l) => l.key && l.stock_item && l.supplier_item && l.name && l.qty_packs === 1), { more: d.more, n: ll.length, first: ll[0] });
const upd = await api.op('orders.update', { order: d.id, lines: JSON.stringify(ll.slice(0, 11).map((l) => ({ supplier_item: l.supplier_item, qty_packs: 2, key: l.key }))) }, AG);
t('4 orders.update answers the keys too (one line dropped, packs 2)', (upd.lines_list || []).length === 11 && upd.lines_list.every((l) => l.qty_packs === 2 && l.key), upd.lines_list);
await api.op('orders.approve', { order: d.id }, O);
const ms = await api.op('orders.mark-sent', { order: d.id, via: 'whatsapp', note: 'Sent the PDF to Mr Lim at 9:10' }, O);
t('3 a person marks it sent: how, the note and who', ms.status === 'sent' && ms.sent_via === 'whatsapp' && ms.sent_by !== '' && ms.sent_by !== 'Your AI agent' && /Mr Lim/.test(ms.note), { status: ms.status, via: ms.sent_via, by: ms.sent_by, note: ms.note });
// The agent's way: Send fires order_send; the agent marks it sent.
const d2 = await api.op('orders.draft', { supplier: sup.id, outlet, lines: JSON.stringify([lines[0]]) }, O);
await api.op('orders.approve', { order: d2.id }, O);
const sent = await api.call('orders.send', { order: d2.id, note: 'Ask for the Thursday slot' }, O);
const po2 = await api.op('orders.get', { order: d2.id }, O);
t('3 Send with your AI agent asks the agent (order_send), the order stays approved', sent.status === 200 && po2.status === 'approved' && po2.ask && po2.ask.open === true, { s: sent.status, b: sent.body?.code, ask: po2.ask });
const ams = await api.op('orders.mark-sent', { order: d2.id, via: 'whatsapp', full: true }, AG);
const po3 = await api.op('orders.get', { order: d2.id }, O);
t('3 the agent marks it sent: by your AI agent, its ask closed', po3.status === 'sent' && po3.sent_by === 'Your AI agent' && (po3.ask === null || po3.ask.open !== true), { by: po3.sent_by, ask: po3.ask, ans: ams.status });

/* ------------------------------------------------------------- 5. roles */
const roles = await api.op('roles.list', {}, O);
const server = (roles.roles || roles).find((r) => r.code === 'server');
t('5 servers may use the host stand (fresh installs)', server && server.devices.includes('host'), server && server.devices);
const cashier = await api.op('staff.add', { name: 'Hafiz Rahim', display_name: 'Hafiz', role: 'cashier', outlets: [outlet], pin: '4604' }, O);
const waiter = await api.op('staff.add', { name: 'Daniel Lee', display_name: 'Daniel', role: 'server', outlets: [outlet], pin: '6120' }, O);
await api.device('register');
await api.unlock('register', cashier.id, '4604');
const R = { as: 'device:register' };
await api.op('shifts.open', { outlet, float_minor: 20000 }, R);
const cc = await api.op('checks.open', { outlet, mode: 'counter', lines: [{ item: items[2].id, qty: 2 }] }, R);
await api.op('checks.pay', { check: cc.id, payments: [{ tender: 'cash', tendered_minor: 5000 }] }, R);
await api.op('checks.pay', { check: (await api.op('checks.open', { outlet, mode: 'counter', lines: [{ item: items[0].id, qty: 1 }] }, R)).id, payments: [{ tender: 'card' }] }, R);
const x = await api.call('shifts.x', {}, R);
t('5 a cashier reads the X report of their own drawer', x.status === 200 && x.body.report !== undefined, x.body);
t('5 blind close (the default): no cash part, no expected cash', x.status === 200 && x.body.blind_report === true && x.body.report.cash === null && x.body.report.expected_minor === null && x.body.report.tenders.every((r) => r.kind !== 'cash') && x.body.expected_minor === undefined, x.body.report);
const other = await api.device('register', { key: 'reg2', name: 'Bar register' });
await api.unlock('reg2', waiter.id, '6120');
await api.op('shifts.open', { outlet, float_minor: 10000 }, { as: 'device:reg2' });
const theirs = (await api.op('shifts.current', { outlet }, { as: 'device:reg2' })).shift;
const sx = await api.call('shifts.x', {}, { as: 'device:reg2' });
t('5 a server (no drawer_x) still cannot read an X report, worded as before', sx.status === 403 && sx.body.message === 'Your role cannot do this (needs view access to Cash and payments or full access to Register).', sx.body);
const cashierRole = (roles.roles || roles).find((r) => r.code === 'cashier');
t('5 the seeded cashier role reads its own drawer (drawer_x), the server role does not', cashierRole.limits.drawer_x === true && server.limits.drawer_x !== true, { cashier: cashierRole.limits, server: server.limits });
const cur2 = await api.op('shifts.current', { outlet }, R);
t('5 the drawer offers the cashier the X report (own_x)', cur2.own_x === true && cur2.sees_cash === false, { own_x: cur2.own_x, sees_cash: cur2.sees_cash });
const x2 = await api.call('shifts.x', { shift: theirs.id }, R);
t('5 not another drawer\'s', x2.status === 403, x2.body);
const xm = await api.op('shifts.x', { shift: theirs.id }, O);
t('5 a manager reads any drawer with the cash', xm.report && xm.report.cash !== null && typeof xm.report.expected_minor === 'number', xm.report);
await api.op('register.settings-save', { outlet, blind_close: false }, O);
const x3 = await api.op('shifts.x', {}, R);
t('5 not blind: the cashier sees the cash part too', x3.report.cash !== null && typeof x3.report.expected_minor === 'number', x3.report);

// A server seats a booking (floor work), and still cannot make one.
const main = (await api.op('areas.list', {}, O))[0];
await api.op('floor.save', { area: main.id, expected_version: 0, edits: [{ op: 'add', kind: 'table', label: 'T1', shape: 'square', seats: 4, x: 100, y: 100, w: 100, h: 100 }, { op: 'add', kind: 'table', label: 'T2', shape: 'square', seats: 4, x: 300, y: 100, w: 100, h: 100 }] }, O);
await api.op('booking-shifts.defaults', { outlet }, O);
const live = await api.op('floor.live', {}, O);
const T1 = live.items.find((x) => x.label === 'T1').id;
const today = (await api.op('bookings.day', {}, O)).today;
// Tomorrow evening (any hour of running the test): seating does not wait for the booking's day.
const tomorrow = new Date(Date.parse(today + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
const bk = await api.op('bookings.create', { outlet, day: tomorrow, time: '19:30', party: 2, name: 'Mei Ling', phone: '+60123456789', tables: [T1], force: true }, O);
const hh = await api.device('handheld');
await api.unlock('handheld', waiter.id, '6120');
const H = { as: 'device:handheld' };
const mk = await api.call('bookings.create', { outlet, day: tomorrow, time: '20:00', party: 2, name: 'Not allowed', phone: '+60120000000', force: true }, H);
t('5 a server still cannot make a booking', mk.status === 403, mk.body);
const seat = await api.call('bookings.seat', { booking: bk.id }, H);
t('5 a server seats a booking: the check opens on its table', seat.status === 200 && (seat.body.check || seat.body.booking?.check), seat.body);
const host = await api.device('host');
const tiles = await api.op('devices.tiles', {}, { as: 'device:host' });
const names = (tiles.tiles || tiles.staff || tiles).map((x) => x.name || x.display_name);
t('5 the host stand offers servers a tile', names.some((n) => /Daniel/.test(n)), names);

/* ------------------------------------------------------- 7. agent docs */
const g = await api.op('app.guide', { topic: 'tips.pool-save' }, AG);
const gt = typeof g === 'string' ? g : g.text || JSON.stringify(g);
t('7 an op topic shows a JSON param with its shape and example', /e\.g\./.test(gt), gt.slice(0, 300));
const cat2 = (await import(pathToFileURL(join(appDir, 'tools', 'operations.catalog.json')).href, { with: { type: 'json' } })).default;
let missing = [];
for (const op of cat2.operations) for (const [k, d] of Object.entries(op.params || {})) if (d.type === 'string' && /\bJSON\b/.test(d.description || '') && !/e\.g\. *[[{'"]/.test(d.description) && !/[[{]\s*"/.test(d.description)) missing.push(op.name + ' --' + k);
t('7 every JSON param your AI agent is offered gives an example (operations catalog)', missing.length === 0, missing);

console.log('\npolish flows: ' + pass + '/' + (pass + fail) + ' passed');
process.exitCode = fail > 0 ? 1 : 0;
