// Register flows end to end (BUILD_SPEC 14.3) on a freshly reset database:
// counter sale with cash and change; table check with seats and two courses,
// hold then fire, fire by prep time; void after fire with a manager PIN;
// discount over the role limit; split by seat paid by two tenders; merge and
// transfer; reopen; refund; idempotent close; stale versions; shifts with
// cash moves and a blind close with a difference; day close blocked then
// allowed; briefing and exception asks only when switched on, once; the
// agent's drafts and refusals; a cook's device refused; 200 sales with the
// hash chain verified; a rush of 40 checks on 6 devices in parallel.
//
// Needs the scratch-only ops (testhooks: test.tables, test.age-ask,
// test.age-ask) and events.json from tools/framework.mjs.
//   node flows.mjs <app dir> <port>
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { t, done, sleep } from './harness.mjs';
import { seedMenu } from './menuseed.mjs';

const [appDir, portArg] = process.argv.slice(2);
const port = Number(portArg || 3244);
const { client, DEMO } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port, app: appDir });
const base = 'http://127.0.0.1:' + port;
const agentToken = readFileSync(join(appDir, '.agent-token'), 'utf8').trim();
const tasks = async () => {
  const r = await fetch(base + '/api/_a2app/tasks', { headers: { 'X-A2App-Token': agentToken } });
  const j = await r.json();
  return (j.tasks || (j.result && j.result.tasks) || j.items || []).concat([]);
};
const tasksFor = async (id) => (await tasks()).filter((x) => JSON.stringify(x).indexOf(id) >= 0);

/* --------------------------------------------------------------- setup */

const s = await api.setup();
const outlet = s.outlet.id;
await api.op('outlets.update', { outlet, code: 'BGS', tips: { enabled: true, presets_pct: [5, 10, 15], basis: 'pre_tax' }, service_charge: { rate_bp: 1000, applies: 'always', party_min: 6, taxable: true, label: 'Service charge' } }, { as: 'owner' });
const seed = await seedMenu(api, outlet);
const I = seed.items;
const O = seed.options;
const T = seed.tables;
t('seeded a menu and tables', I.Ribeye && T.T1, seed);

const roles = await api.op('roles.list', {}, { as: 'owner' });
const roleId = (code) => roles.filter((r) => r.code === code)[0].id;
const addStaff = async (name, role, pin) => (await api.op('staff.add', { name, display_name: name, role: roleId(role), outlets: [outlet], pin }, { as: 'owner' })).id;
const server = await addStaff('Sam', 'server', '2468');
const cashier = await addStaff('Cara', 'cashier', '1357');
const manager = await addStaff('Mia', 'manager', '9753');
const cook = await addStaff('Kai', 'cook', '8642');
const trainee = await addStaff('Tia', 'cashier', '5791');
await api.op('staff.update', { staff: trainee, training: true }, { as: 'owner' }).catch(() => null);

await api.device('register', { name: 'Register 1' });
await api.device('kitchen', { name: 'Kitchen screen' });
let r = await api.unlock('register', server, '2468');
t('server switches in on the register', r.status === 200, r.body);
const R = { as: 'device:register' };

/* ------------------------------------------------------ register.state */

const st = await api.op('register.state', {}, R);
t('register.state: outlet, rates per mode, menu grid, presets, day, limits', st.outlet.currency === 'MYR' && st.rates.dine_in.length === 3 && st.menu.items.length === 8 && st.presets.length === 3 && /^\d{4}-\d{2}-\d{2}$/.test(st.day.day) && st.me.limits.discount_pct_max === 10 && st.shift === null, { me: st.me, day: st.day });
t('register.state: tables for the picker', st.tables.length === 8 && st.tables[0].label === 'T1', st.tables.slice(0, 2));

/* ------------------------------------------------- counter sale, cash */

const noShift = await api.call('checks.open', { mode: 'counter' }, R);
let chk = noShift.body;
chk = await api.op('checks.add-lines', { check: chk.id, lines: [{ item: I['Nasi lemak'], qty: 2 }, { item: I['Iced tea'], qty: 1 }], expected_version: chk.version }, R);
// 2 x 21.90 + 6.50 = 50.30, eat in at the counter: service 10% 5.03 (no rate on the service class here), SST 6% on 50.30 = 3.02 -> 58.35
t('counter check priced on the server (service and SST)', chk.totals.items_minor === 5030 && chk.totals.service_minor === 503 && chk.totals.tax_minor === 302 && chk.totals.total_minor === 5835, chk.totals);
const noShiftPay = await api.call('checks.pay', { check: chk.id, payments: [{ tender: 'cash', tendered_minor: 10000 }] }, R);
t('cash needs an open register shift', noShiftPay.status === 409 && noShiftPay.body.code === 'no_shift', noShiftPay.body);
const cur = await api.op('shifts.current', {}, R);
t('shifts.current: MYR notes and coins, blind close', cur.denominations.length === 10 && cur.blind === true && cur.shift === null, cur);
const sh = await api.op('shifts.open', { float: { 5000: 2, 1000: 5, 100: 10, 50: 4 } }, R);
t('shift opens with a float by denomination (100 + 50 + 10 + 2)', sh.float_minor === 16200 && sh.status === 'open', sh);
const dupShift = await api.call('shifts.open', { float_minor: 0 }, R);
t('one open shift per register', dupShift.status === 409 && dupShift.body.code === 'shift_open', dupShift.body);
const changed = await api.call('checks.pay', { check: chk.id, payments: [{ tender: 'cash', tendered_minor: 10000 }], expected_total: 5800 }, R);
t('a total that moved is refused (total_changed)', changed.status === 409 && changed.body.code === 'total_changed' && changed.body.data.total_minor === 5835, changed.body);
const paid = await api.op('checks.pay', { check: chk.id, payments: [{ tender: 'cash', tendered_minor: 10000 }], expected_total: 5835, key: 'k-counter-1' }, R);
// cash rounds 58.35 to the nearest 5 sen: 58.35 (already), change 41.65
t('cash pays, change given, check closed into sale 1', paid.closed === true && paid.change_minor === 4165 && paid.sale.number === 1 && paid.sale.receipt_no === 'BGS-000001' && paid.sale.paid_minor === 5835, { closed: paid.closed, change: paid.change_minor, sale: paid.sale && paid.sale.receipt_no });
const again = await api.op('checks.pay', { check: chk.id, payments: [{ tender: 'cash', tendered_minor: 10000 }], key: 'k-counter-1' }, R);
t('idempotent: the same key again answers the same sale, nothing added', again.replayed === true && again.sale.id === paid.sale.id && again.check.payments.length === 1, again.sale && again.sale.id);
const again2 = await api.op('checks.pay', { check: chk.id }, R);
t('idempotent close: paying a paid check with nothing answers its sale', again2.sale.id === paid.sale.id, again2.sale && again2.sale.id);
const receipt = await api.op('sales.receipt', { sale: paid.sale.id }, R);
t('receipt: header, lines, taxes, payments, not a copy yet', receipt.header.outlet === 'Bangsar' && receipt.lines.length === 2 && receipt.tax.length >= 1 && receipt.payments[0].change_minor === 4165 && receipt.copy === false && receipt.token.length >= 20, receipt.tax);
const p1 = await api.op('sales.print', { sale: paid.sale.id }, R);
const p2 = await api.op('sales.print', { sale: paid.sale.id }, R);
t('first print original, reprint says COPY', p1.copy === false && p2.copy === true);
const pub = await api.op('sales.public', { token: receipt.token }, { as: 'anon' });
t('e-receipt by its QR token, no sign-in', pub.receipt_no === 'BGS-000001' && pub.lines.length === 2, pub);

// Rounding on the cash part only: a takeaway with no service, total 21.90 + 6% = 23.21 -> card 10.00, cash 13.21 -> 13.20
const tk = await api.op('checks.open', { mode: 'takeaway', name: 'Lee', lines: [{ item: I['Nasi lemak'], qty: 1 }] }, R);
t('takeaway: no service charge', tk.totals.service_minor === 0 && tk.totals.total_minor === 2321, tk.totals);
const tkPaid = await api.op('checks.pay', { check: tk.id, payments: [{ tender: 'card', amount_minor: 1000, ref: 'auth 1' }, { tender: 'cash', tendered_minor: 2000 }] }, R);
t('split tenders: card exact, cash rounded to 5 sen (13.21 to 13.20), change 6.80', tkPaid.closed && tkPaid.sale.rounding_minor === -1 && tkPaid.change_minor === 680 && tkPaid.sale.paid_minor === 2320, tkPaid.sale);

/* --------------------------------------- table, seats, courses, pacing */

const table = await api.op('checks.open', { table: T.T1, covers: 2 }, R);
t('table check: dine_in at T1 with 2 covers', table.mode === 'dine_in' && table.table_label === 'T1' && table.covers === 2, table);
const busy = await api.call('checks.open', { table: T.T1 }, R);
t('a table with a check refuses a second one unless asked', busy.status === 409 && busy.body.code === 'table_busy' && busy.body.data.check === table.id, busy.body);
const missing = await api.call('checks.add-lines', { check: table.id, lines: [{ item: I.Ribeye }] }, R);
t('a required modifier missing is refused', missing.status === 409 && missing.body.code === 'required_missing', missing.body);
let tb = await api.op('checks.add-lines', { check: table.id, seat: 1, lines: [{ item: I['Tomato soup'] }, { item: I.Ribeye, mods: [{ group: seed.groups.doneness, option: O.Medium }, { group: seed.groups.extras, option: O.Cheese }] }, { item: I['Nasi lemak'], course: 'mains' }] }, R);
tb = await api.op('checks.add-lines', { check: table.id, seat: 2, lines: [{ item: I.Satay }, { item: I.Burger, mods: [{ group: seed.groups.doneness, option: O.Rare }] }, { item: I['Iced tea'] }] }, R);
const ribeye = tb.lines.filter((l) => l.name === 'Ribeye')[0];
t('modifiers priced into the unit (68.90 + 1.50)', ribeye.unit_minor === 7040 && ribeye.mods.length === 2 && ribeye.course === 'mains' && ribeye.seat === 1, ribeye);
t('seats and courses from the menu', tb.lines.filter((l) => l.seat === 2).length === 3 && tb.lines.filter((l) => l.course === 'starters').length === 2, tb.lines.map((l) => [l.name, l.seat, l.course]));
tb = await api.op('checks.hold', { check: table.id, course: 'mains', expected_version: tb.version }, R);
t('hold the mains course', tb.lines.filter((l) => l.course === 'mains').every((l) => l.hold === true), tb.lines.map((l) => [l.name, l.hold]));
const stale = await api.call('checks.fire', { check: table.id, expected_version: tb.version - 1 }, R);
t('an older version is refused as stale, with the current check', stale.status === 409 && stale.body.code === 'stale' && stale.body.data.check.version === tb.version, stale.body.code);
tb = await api.op('checks.fire', { check: table.id, expected_version: tb.version }, R);
t('Send fires starters and drinks, mains stay held', tb.fired.length === 3 && tb.lines.filter((l) => l.course === 'mains').every((l) => l.state === 'held') && tb.first_sent_at !== '', tb.lines.map((l) => [l.name, l.state]));
tb = await api.op('checks.fire', { check: table.id, course: 'mains' }, R);
const mains = tb.lines.filter((l) => l.course === 'mains');
const ms = (iso) => Date.parse(iso.replace(' ', 'T'));
const rib = mains.filter((l) => l.name === 'Ribeye')[0];
const nasi = mains.filter((l) => l.name === 'Nasi lemak')[0];
const burger = mains.filter((l) => l.name === 'Burger')[0];
t('fire the mains course: all fired', mains.every((l) => l.state === 'fired'), mains.map((l) => l.state));
t('fire by prep time: ribeye (22 min) now, burger 8 min later, nasi lemak 14 min later', Math.abs(ms(rib.fire_at) - ms(rib.fired_at)) < 2000 && Math.abs(ms(burger.fire_at) - ms(rib.fire_at) - 8 * 60000) < 2000 && Math.abs(ms(nasi.fire_at) - ms(rib.fire_at) - 14 * 60000) < 2000, { rib: rib.fire_at, burger: burger.fire_at, nasi: nasi.fire_at });
t('course counter 2 / 2', tb.courses.fired === tb.courses.total && tb.courses.total >= 2, tb.courses);

/* ---------------------------------------- void after fire, approvals */

const v1 = await api.call('checks.void-line', { check: table.id, line: burger.id, void_reason: 'kitchen_error' }, R);
t('a server voiding a sent line needs a manager (needs_approval with approvers and reasons)', v1.status === 409 && v1.body.code === 'needs_approval' && v1.body.data.rule === 'void_fired' && v1.body.data.approvers.some((a) => a.id === manager), v1.body);
const v2 = await api.call('checks.void-line', { check: table.id, line: burger.id, approver: manager, approver_pin: '0000', reason: 'kitchen_error' }, R);
t('a wrong manager PIN is refused', v2.status === 403 && v2.body.code === 'approver_pin_wrong', v2.body);
const v3 = await api.op('checks.void-line', { check: table.id, line: burger.id, approver: manager, approver_pin: '9753', reason: 'kitchen_error' }, R);
const vb = v3.lines.filter((l) => l.id === burger.id)[0];
t('with the manager PIN the void works; the line keeps the approver and reason', vb.state === 'void' && vb.approver === 'Mia' && vb.void_reason === 'Kitchen error', vb);
const ex1 = await api.op('exceptions.list', { kind: 'void' }, { as: 'owner' });
t('the void is an exception with who, approver and why', ex1.exceptions.length === 1 && ex1.exceptions[0].staff_name === 'Sam' && ex1.exceptions[0].approver === 'Mia' && ex1.exceptions[0].amount_minor > 0, ex1.exceptions[0]);
const audit = await api.op('audit.list', { op: 'checks.void-line' }, { as: 'owner' });
const auditRows = audit.rows || audit.entries || audit.items || audit;
t('the audit row names the approver and the reason', JSON.stringify(auditRows).indexOf('Mia') >= 0 && JSON.stringify(auditRows).indexOf('Kitchen error') >= 0, JSON.stringify(auditRows).slice(0, 300));
const rmSent = await api.call('checks.remove-line', { check: table.id, line: rib.id }, R);
t('a sent line cannot be removed (void it)', rmSent.status === 409 && rmSent.body.code === 'line_sent', rmSent.body);

const d10 = await api.op('checks.discount', { check: table.id, line: tb.lines.filter((l) => l.name === 'Satay')[0].id, kind: 'pct', value: 10 }, R);
t('a 10% discount is within the server limit', d10.lines.filter((l) => l.name === 'Satay')[0].discount.bp === 1000, d10.lines.filter((l) => l.name === 'Satay')[0]);
const d25 = await api.call('checks.discount', { check: table.id, kind: 'pct', value: 25 }, R);
t('a 25% check discount needs a manager', d25.status === 409 && d25.body.code === 'needs_approval' && d25.body.data.rule === 'discount_over', d25.body);
const d25ok = await api.op('checks.discount', { check: table.id, kind: 'pct', value: 25, approver: manager, approver_pin: '9753', reason: 'service_recovery' }, R);
t('approved, the check discount applies', d25ok.discounts.length === 1 && d25ok.discounts[0].approver === 'Mia' && d25ok.totals.check_discounts_minor > 0, d25ok.discounts);
await api.op('checks.discount', { check: table.id, remove: true }, R);
const comp = await api.call('checks.comp', { check: table.id, line: tb.lines.filter((l) => l.name === 'Iced tea')[0].id, comp_reason: 'long_wait' }, R);
t('a server comp needs a manager (comp limit 0)', comp.status === 409 && comp.body.data.rule === 'comp_over', comp.body);
const compOk = await api.op('checks.comp', { check: table.id, line: tb.lines.filter((l) => l.name === 'Iced tea')[0].id, approver: manager, approver_pin: '9753', reason: 'long_wait' }, R);
t('comped line is free', compOk.totals.comps_minor === 650, compOk.totals.comps_minor);

/* --------------------------------------- split by seat, two tenders */

const split = await api.op('checks.split', { check: table.id, by: 'seat' }, R);
t('split by seat: seat 2 moves to its own check', split.checks.length === 1 && split.checks[0].lines.every((l) => l.seat === 2) && split.lines.every((l) => l.seat !== 2), { a: split.lines.map((l) => l.seat), b: split.checks[0].lines.map((l) => l.seat) });
const seat2 = split.checks[0];
const half = Math.floor(seat2.totals.total_minor / 2);
const s2pay = await api.op('checks.pay', { check: seat2.id, payments: [{ tender: 'card', amount_minor: half, tip_minor: 200 }, { tender: 'duitnow_qr', amount_minor: seat2.totals.total_minor - half }] }, R);
t('seat 2 paid by card (with a tip) and DuitNow QR', s2pay.closed && s2pay.sale.tips_minor === 200 && s2pay.sale.payments.length === 2, s2pay.sale);
const s1pay = await api.op('checks.pay', { check: table.id, payments: [{ tender: 'card' }] }, R);
t('seat 1 paid by card for the balance', s1pay.closed && s1pay.sale.rounding_minor === 0, s1pay.sale && s1pay.sale.total_minor);

/* ------------------------------------------------ merge and transfer */

const a = await api.op('checks.open', { table: T.T2, covers: 2, lines: [{ item: I.Beer, qty: 2 }] }, R);
const b = await api.op('checks.open', { table: T.T3, covers: 3, lines: [{ item: I['Iced tea'], qty: 3 }] }, R);
const merged = await api.op('checks.merge', { check: a.id, from: b.id }, R);
const bGone = await api.op('checks.get', { check: b.id }, R);
t('merge: lines and covers move, the other check closes as merged', merged.lines.length === 2 && merged.covers === 5 && bGone.status === 'merged' && bGone.merged_into === a.id, { lines: merged.lines.length, covers: merged.covers, b: bGone.status });
const moved = await api.op('checks.move', { check: a.id, table: T.T4 }, R);
t('move to T4', moved.table_label === 'T4', moved.table_label);
const tr = await api.op('checks.transfer', { check: a.id, to_staff: cashier }, R);
t('transfer to another server', tr.staff === cashier && tr.staff_name === 'Cara', tr.staff_name);
const c2 = await api.op('checks.open', { table: T.T5, covers: 1 }, R);
const tl = await api.op('checks.transfer', { check: a.id, lines: [merged.lines[0].id], to_check: c2.id }, R);
const c2v = await api.op('checks.get', { check: c2.id }, R);
t('transfer a line to another open check', tl.lines.length === 1 && c2v.lines.length === 1, { from: tl.lines.length, to: c2v.lines.length });
await api.op('checks.pay', { check: c2.id, payments: [{ tender: 'card' }] }, R);

/* ----------------------------------------------------- reopen, refund */

const rp = await api.op('checks.pay', { check: a.id, payments: [{ tender: 'card' }] }, R);
const ro1 = await api.call('checks.reopen', { check: a.id }, R);
t('reopen needs a manager for a server', ro1.status === 409 && ro1.body.data.rule === 'reopen_check', ro1.body);
const ro2 = await api.op('checks.reopen', { check: a.id, approver: manager, approver_pin: '9753', reason: 'add_items' }, R);
t('reopened: open again, payments kept, nothing left to pay yet', ro2.status === 'open' && ro2.money.balance === 0 && ro2.sale === '', ro2.money);
const ro3 = await api.op('checks.add-lines', { check: a.id, lines: [{ item: I.Cheesecake }] }, R);
const reclosed = await api.op('checks.pay', { check: a.id, payments: [{ tender: 'card', amount_minor: ro3.money.balance }] }, R);
t('closing again writes a new sale; the first is reversed', reclosed.closed && reclosed.sale.id !== rp.sale.id && reclosed.sale.payments.length === 2, reclosed.sale && reclosed.sale.receipt_no);
const first = await api.op('sales.get', { sale: rp.sale.id }, { as: 'owner' });
t('the first sale stays written, reversed by a refund of kind reopen', first.refunds.length === 1 && first.refunds[0].kind === 'reopen' && first.refundable_minor === 0, first.refunds);

const rf1 = await api.call('sales.refund', { sale: paid.sale.id, lines: [{ key: paid.sale.lines[1].key, qty: 1 }], tender: 'cash' }, R);
t('a refund needs a manager for a server', rf1.status === 409 && rf1.body.data.rule === 'refund', rf1.body);
const rf2 = await api.op('sales.refund', { sale: paid.sale.id, lines: [{ key: paid.sale.lines[1].key, qty: 1 }], tender: 'cash', approver: manager, approver_pin: '9753', reason: 'quality' }, R);
t('refunded one iced tea in cash (6.50 + 6%): its own record, numbered after the reopen reversal', rf2.refund.amount_minor === 689 && rf2.refund.number === 2 && rf2.refund.refund_no === 'RF-BGS-000002' && rf2.refunded_minor === rf2.refund.amount_minor, rf2.refund);
const rf3 = await api.call('sales.refund', { sale: paid.sale.id, lines: [{ key: paid.sale.lines[1].key, qty: 1 }], tender: 'cash', approver: manager, approver_pin: '9753', reason: 'quality' }, R);
t('a line is never refunded twice', rf3.status === 400, rf3.body);

/* ----------------------------------------------------------- the agent */

const ag = await api.op('checks.open', { mode: 'takeaway', name: 'Phone: Mr Tan', lines: [{ item: I.Burger, mods: [{ group: seed.groups.doneness, option: O['Well done'] }] }], full: true }, { as: 'agent' });
t('the agent opens a phone order as a draft marked as its own', ag.agent_draft === true && ag.source === 'agent' && ag.lines.length === 1 && ag.lines[0].state === 'held', { draft: ag.agent_draft, source: ag.source });
for (const [op, params] of [
  ['checks.fire', { check: ag.id }],
  ['checks.pay', { check: ag.id, payments: [{ tender: 'card' }] }],
  ['checks.void', { check: ag.id }],
  ['checks.discount', { check: ag.id, kind: 'pct', value: 5 }],
  ['sales.refund', { sale: paid.sale.id, full: true }],
  ['shifts.move', { kind: 'out', amount: '10.00' }],
  ['days.close', { outlet }],
]) {
  const res = await api.call(op, params, { as: 'agent' });
  t('the agent cannot ' + op, res.status === 403 && res.body.code === 'agent_not_permitted', res.body);
}
const agOther = await api.call('checks.add-lines', { check: a.id, lines: [{ item: I.Beer }] }, { as: 'agent' });
t('the agent cannot add to a check it did not draft', agOther.status === 409 || agOther.status === 403, agOther.body);
const sentByPerson = await api.op('checks.fire', { check: ag.id }, R);
t('a person sends the draft; it is no longer a draft', sentByPerson.agent_draft === false && sentByPerson.lines[0].state === 'fired', sentByPerson.agent_draft);
await api.op('checks.pay', { check: ag.id, payments: [{ tender: 'card' }] }, R);

/* --------------------------------------------------- 86 and the cook */

await api.op('eighty-six.set', { item: I.Satay, reason: 'Sold out' }, { as: 'owner' });
const c86 = await api.op('checks.open', { mode: 'counter' }, R);
const r86 = await api.call('checks.add-lines', { check: c86.id, lines: [{ item: I.Satay }] }, R);
t("an 86'd item is refused", r86.status === 409 && r86.body.code === 'unavailable', r86.body);
await api.op('checks.void', { check: c86.id }, R);
const kGet = await api.call('checks.get', { check: a.id }, { as: 'device:kitchen' });
const kPay = await api.call('checks.pay', { check: a.id, payments: [] }, { as: 'device:kitchen' });
const kRefund = await api.call('sales.refund', { sale: paid.sale.id, full: true }, { as: 'device:kitchen' });
t('a kitchen screen reads a check but cannot pay or refund', kGet.status === 200 && kPay.status === 401 && kPay.body.code === 'device_locked' && kRefund.status === 401, [kGet.status, kPay.status, kRefund.status]);
await api.unlock('kitchen', cook, '8642');
const cookRefund = await api.call('sales.refund', { sale: paid.sale.id, full: true }, { as: 'device:kitchen' });
t('a cook cannot refund', cookRefund.status === 403, cookRefund.body);

/* ------------------------------------------ exception asks, switched */

await api.op('settings.automatic', { key: 'exception_review_auto', on: true }, { as: 'owner' });
await api.op('register.settings-save', { outlet, exception_minor: 1000 }, { as: 'owner' });
const vx = await api.op('checks.open', { mode: 'counter', lines: [{ item: I.Ribeye, mods: [{ group: seed.groups.doneness, option: O.Rare }] }, { item: I['Iced tea'] }] }, R);
await api.op('checks.fire', { check: vx.id }, R);
const small = vx.lines.filter((l) => l.name === 'Iced tea')[0];
const big = vx.lines.filter((l) => l.name === 'Ribeye')[0];
await api.op('checks.void-line', { check: vx.id, line: small.id, approver: manager, approver_pin: '9753', reason: 'wrong_item' }, R);
await api.op('checks.void-line', { check: vx.id, line: big.id, approver: manager, approver_pin: '9753', reason: 'wrong_item' }, R);
const exs = (await api.op('exceptions.list', { kind: 'void' }, { as: 'owner' })).exceptions;
const exSmall = exs.filter((e) => e.label.indexOf('Iced tea') >= 0 && e.check === vx.id)[0];
const exBig = exs.filter((e) => e.label.indexOf('Ribeye') >= 0)[0];
t('over the threshold, the exception is asked about once; under it, not', exBig.over === true && exBig.ask && exSmall.over === false && exSmall.ask === null, { big: exBig.ask, small: exSmall.ask });
t('one task for the big void', (await tasksFor(exBig.id)).length === 1);
const exAgain = await api.op('exceptions.ask', { exception: exBig.id }, { as: 'owner' });
t('asking again while open does not fire twice', exAgain.already === true && (await tasksFor(exBig.id)).length === 1, exAgain);
const exNote = await api.op('exceptions.note', { exception: exBig.id, note: 'Rung as rare by mistake; the guest wanted well done. One off, approved by the manager.', full: true }, { as: 'agent' });
t('the agent explains it; the ask closes', exNote.note.length > 10 && exNote.note_by === 'Your AI agent' && exNote.ask.ended_at !== '', exNote.ask);
await api.op('settings.automatic', { key: 'exception_review_auto', on: false }, { as: 'owner' });
await api.op('checks.void', { check: vx.id, approver: manager, approver_pin: '9753', reason: 'wrong_item' }, R).catch(async () => api.op('checks.void', { check: vx.id }, R));

/* --------------------------------------------- shifts: moves, close */

const mv1 = await api.call('shifts.move', { kind: 'out', amount: '20.00', note: 'Ice' }, R);
t('cash out needs a manager for a server', mv1.status === 409 && mv1.body.data.rule === 'cash_move', mv1.body);
await api.op('shifts.move', { kind: 'out', amount: '20.00', note: 'Ice', approver: manager, approver_pin: '9753', reason: 'petty_cash' }, R);
await api.op('shifts.move', { kind: 'in', amount: '50.00', approver: manager, approver_pin: '9753', reason: 'float_top_up' }, R);
const ns = await api.call('shifts.no-sale', { note: 'change' }, R);
t('no sale needs a manager for a server', ns.status === 409 && ns.body.data.rule === 'no_sale', ns.body);
const xs = await api.call('shifts.x', {}, R);
t('a server cannot read the X report', xs.status === 403, xs.body);
const xm = await api.op('shifts.x', { shift: sh.id }, { as: 'owner' });
// cash: float 162.00 + 58.65 + 13.20 - 0.65 refund... - 20 + 50
t('X report: tenders, moves and expected cash', xm.report.cash.float_minor === 16200 && xm.report.cash.out_minor === 2000 && xm.report.cash.in_minor === 5000 && xm.report.tenders.some((x) => x.kind === 'card'), xm.report.cash);
const expected = xm.report.expected_minor;
const close = await api.op('shifts.close', { counted_minor: expected - 500 }, R);
t('blind close by a server: closed with a Z number, no expected or difference shown', close.status === 'closed' && close.z_number === 1 && close.expected_minor === undefined && close.diff_minor === undefined, close);
const closedSh = await api.op('shifts.get', { shift: sh.id }, { as: 'owner' });
t('the manager sees expected, counted and the 5.00 short', closedSh.diff_minor === -500 && closedSh.expected_minor === expected, closedSh);
const cd = (await api.op('exceptions.list', { kind: 'cash_diff' }, { as: 'owner' })).exceptions;
t('the difference is an exception', cd.length === 1 && cd[0].amount_minor === 500, cd);

/* ------------------------------------------------------- day close */

const blk = await api.op('checks.open', { table: T.T6, covers: 2, lines: [{ item: I.Beer }] }, R);
const blocked = await api.call('days.close', { outlet }, { as: 'owner' });
t('day close blocked by an open check', blocked.status === 409 && blocked.body.code === 'day_blocked' && blocked.body.data.blockers.some((x) => x.kind === 'check'), blocked.body);
const openNow = await api.op('checks.list', { outlet }, { as: 'owner' });
for (const c of openNow.checks) {
  const v = await api.call('checks.void', { check: c.id }, { as: 'owner' });
  if (v.status !== 200) await api.op('checks.void', { check: c.id, approver: manager, approver_pin: '9753', reason: 'other' }, { as: 'owner' });
}
const dcur = await api.op('days.current', { outlet }, { as: 'owner' });
t('days.current: figures so far and no blockers left', dcur.blockers.length === 0 && dcur.summary.sales >= 6, { blockers: dcur.blockers, sales: dcur.summary.sales });
const closedDay = await api.op('days.close', { outlet }, { as: 'owner' });
t('the day closes with its figures', closedDay.status === 'closed' && closedDay.summary.sales >= 6 && closedDay.summary.voids.count >= 1 && closedDay.summary.cash_diff_minor === -500, closedDay.summary);
t('switch off: no briefing asked', closedDay.ask === null && (await tasksFor(closedDay.id)).length === 0, closedDay.ask);
const twice = await api.call('days.close', { outlet, day: closedDay.day }, { as: 'owner' });
t('a closed day does not close twice', twice.status === 409 && twice.body.code === 'day_closed', twice.body);
const after = await api.op('checks.open', { mode: 'counter' }, { as: 'owner' });
t('after an early close, new checks land on the next trading day', after.day > closedDay.day, { after: after.day, closed: closedDay.day });
await api.op('checks.void', { check: after.id }, { as: 'owner' });

// A second outlet with the switch on: exactly one briefing ask per day.
const sg = await api.op('outlets.add', { name: 'Damansara', country: 'MY', region: '14', city: 'Kuala Lumpur', code: 'DMS' }, { as: 'owner' });
await api.op('menus.add', { outlet: sg.id, name: 'All day' }, { as: 'owner' });
await api.op('settings.automatic', { key: 'briefing_on_day_close', on: true }, { as: 'owner' });
const sgc = await api.op('checks.open', { outlet: sg.id, mode: 'counter', lines: [{ item: I['Iced tea'] }] }, { as: 'owner' });
await api.op('checks.pay', { check: sgc.id, payments: [{ tender: 'card' }] }, { as: 'owner' });
const sgClosed = await api.op('days.close', { outlet: sg.id }, { as: 'owner' });
t('switch on: the closed day asks for a briefing', sgClosed.ask !== null && sgClosed.ask.open === true, sgClosed.ask);
t('exactly one briefing task for that day', (await tasksFor(sgClosed.id)).length === 1);
const askAgain = await api.op('days.ask-briefing', { outlet: sg.id, day: sgClosed.id }, { as: 'owner' });
t('Write briefing while one is open does not fire again', askAgain.already === true && (await tasksFor(sgClosed.id)).length === 1, askAgain);
const brief = await api.op('days.briefing-save', { day: sgClosed.id, text: 'A quiet first day at Damansara: one check of one iced tea, paid by card. Nothing was voided or comped. Add the menu and pair a register before the weekend.', full: true }, { as: 'agent' });
t('the agent saves the briefing; the ask closes', brief.briefing.length > 40 && brief.ask.ended_at !== '', brief.ask);
await api.op('settings.automatic', { key: 'briefing_on_day_close', on: false }, { as: 'owner' });

/* --------------------------------------- 200 sales and the hash chain */

const t0 = Date.now();
for (let i = 0; i < 200; i++) {
  const c = await api.op('checks.open', { mode: i % 3 === 0 ? 'takeaway' : 'counter', lines: [{ item: I['Iced tea'], qty: 1 + (i % 3) }, { item: I['Nasi lemak'] }] }, { as: 'owner' });
  await api.op('checks.pay', { check: c.id, payments: [{ tender: i % 2 === 0 ? 'card' : 'duitnow_qr' }] }, { as: 'owner' });
}
const ver = await api.op('sales.verify', { outlet }, { as: 'owner' });
t('after 200 more sales: numbers gapless and every hash matches (' + (Date.now() - t0) + ' ms)', ver.ok === true && ver.sales >= 208 && ver.problems.length === 0, ver);

/* ------------------------------------- the rush: 40 checks, 6 devices */

const devKeys = [];
for (let i = 0; i < 6; i++) {
  const key = 'rush' + i;
  await api.device('register', { key, name: 'Rush ' + i, fresh: true });
  const who = [server, cashier, manager][i % 3];
  const pin = { [server]: '2468', [cashier]: '1357', [manager]: '9753' }[who];
  const u = await api.unlock(key, who, pin);
  if (u.status !== 200) console.log('unlock failed', u.body);
  await api.op('shifts.open', { float_minor: 0, float: { 1000: 5 } }, { as: 'device:' + key });
  devKeys.push(key);
}
const before = (await api.op('sales.list', { outlet, limit: 1 }, { as: 'owner' })).total;
const results = await Promise.all(
  Array.from({ length: 40 }, (_, i) => (async () => {
    const as = { as: 'device:' + devKeys[i % 6] };
    const c = await api.op('checks.open', { mode: 'counter', lines: [{ item: I['Iced tea'], qty: 1 + (i % 4) }] }, as);
    const c2 = await api.op('checks.add-lines', { check: c.id, lines: [{ item: I.Cheesecake }], expected_version: c.version }, as);
    await api.op('checks.fire', { check: c.id, expected_version: c2.version }, as);
    const pay = i % 4 === 0 ? [{ tender: 'cash', tendered_minor: 10000 }] : [{ tender: 'card' }];
    const out = await api.op('checks.pay', { check: c.id, payments: pay, key: 'rush-' + i }, as);
    const replay = await api.op('checks.pay', { check: c.id, payments: pay, key: 'rush-' + i }, as);
    return { check: c.id, number: c.number, sale: out.sale.id, saleNo: out.sale.number, replay: replay.sale.id };
  })()),
);
const afterRush = await api.op('sales.list', { outlet, limit: 500 }, { as: 'owner' });
const saleNos = results.map((x) => x.saleNo);
const orderNos = results.map((x) => x.number);
t('rush: 40 sales, none lost', afterRush.total - before === 40 && results.every((x) => x.sale), afterRush.total - before);
t('rush: no duplicate sale or order numbers', new Set(saleNos).size === 40 && new Set(orderNos).size === 40, { sales: saleNos.length, orders: new Set(orderNos).size });
t('rush: repeats answered the same sale', results.every((x) => x.replay === x.sale));
const ver2 = await api.op('sales.verify', { outlet }, { as: 'owner' });
t('rush: chain and numbers still verify', ver2.ok === true, ver2.problems);

/* ------------------------------------------------- training mode */

await api.device('register', { key: 'train', name: 'Training till', fresh: true });
await api.unlock('train', trainee, '5791');
await api.op('shifts.open', { float_minor: 0 }, { as: 'device:train' });
const tc = await api.op('checks.open', { mode: 'counter', lines: [{ item: I.Beer }] }, { as: 'device:train' });
const tp = await api.op('checks.pay', { check: tc.id, payments: [{ tender: 'card' }] }, { as: 'device:train' });
t('training mode: the sale has its own series and is marked', tc.training === true && tp.sale.training === true && tp.sale.receipt_no.indexOf('TR-') === 0 && tp.sale.number === 1, tp.sale && tp.sale.receipt_no);

done('register flows');
