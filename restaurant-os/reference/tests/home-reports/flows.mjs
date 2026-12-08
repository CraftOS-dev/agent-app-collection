// Home and reports (BUILD_SPEC 14.3) on a freshly reset scratch database:
//   1. every read op before setup (anon, agent) and on an empty outlet as the
//      owner, a manager member, the agent, a server on a register and a
//      kitchen screen: no 5xx, the right refusals, clean zeros;
//   2. register flows through the register's own ops (cash, split tenders,
//      comp, discount, a void after fire, a training sale, a refund, a reopen
//      and re-close) checked against home.today, reports.day and the reports;
//   3. hand-computed fixtures on a New York outlet across the end of
//      daylight saving (trading cutoff, refunds, training, a reversed sale,
//      voids, comps and discounts in exceptions, tax, Z, kitchen times);
//   4. Home against last week at the same moment and the typical day;
//   5. the briefing (ask once, the agent's save, its proposals as actions)
//      and the CSV export.
// Needs the scratch-only ops (testhooks: test.rrows, test.rseed) and events.json from tools/framework.mjs.
//   node flows.mjs <app dir> <port>
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { t, done } from './harness.mjs';
import { seedMenu } from './menuseed.mjs';

const [appDir, portArg] = process.argv.slice(2);
const port = Number(portArg || 3246);
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port, app: appDir });

const READ_OPS = ['home.today', 'reports.day', 'reports.sales', 'reports.exceptions', 'reports.tax', 'reports.z-history', 'reports.kitchen'];
const PLAUSIBLE = { 'reports.sales': [{}, { by: 'item', period: 'this_week', compare: true }, { by: 'day', period: 'this_month' }, { by: 'tender' }, { by: 'hour', hour: 12, mode: 'dine_in' }], 'reports.exceptions': [{}, { kind: 'void', compare: true }], 'reports.tax': [{}, { period: 'last_month' }], 'reports.z-history': [{}, { period: 'last_week' }], 'reports.kitchen': [{}, { compare: true }], 'reports.day': [{}, { day: '2026-01-01' }], 'home.today': [{}] };
const sweep = async (as, label, expect) => {
  const bad = [];
  for (const name of READ_OPS.concat(['reports.export'])) {
    for (const p of name === 'reports.export' ? [{ report: 'sales' }, { report: 'kitchen' }] : PLAUSIBLE[name]) {
      const r = await api.call(name, p, { as });
      const want = expect(name);
      if (r.status >= 500 || (want === 200 && r.status !== 200) || (want !== 200 && r.status === 200) || (typeof want === 'number' && want !== 200 && r.status !== want)) bad.push(name + ' ' + JSON.stringify(p) + ' -> ' + r.status + ' ' + (r.body && r.body.code));
    }
  }
  t(label, bad.length === 0, bad);
};

/* --------------------------------------------------------- 1. sweeps */

await sweep('anon', 'before setup, anonymous: refused, no 5xx', () => 'refused');
await sweep('agent', 'before setup, the agent: no outlet yet (409), export refused, no 5xx', (n) => (n === 'reports.export' ? 'refused' : 409));

const s = await api.setup();
const outlet = s.outlet.id;
await api.op('outlets.update', { outlet, code: 'BGS', service_charge: { rate_bp: 1000, applies: 'always', party_min: 6, taxable: true, label: 'Service charge' } }, { as: 'owner' });
const roles = await api.op('roles.list', {}, { as: 'owner' });
const roleId = (code) => roles.filter((r) => r.code === code)[0].id;
await api.op('auth.signup', { name: 'Mo Manager', email: 'mo@restaurant.test', password: 'demo-pass-1' }, { as: 'anon' });
await api.op('members.update', { member: 'mo@restaurant.test', role: roleId('manager') }, { as: 'owner', pin: true });
await api.op('auth.signup', { name: 'Kit Cook', email: 'kit@restaurant.test', password: 'demo-pass-1' }, { as: 'anon' });

const seed = await seedMenu(api, outlet);
const I = seed.items;
const server = (await api.op('staff.add', { name: 'Sam Lee', display_name: 'Sam', role: roleId('server'), outlets: [outlet], pin: '2468' }, { as: 'owner' })).id;
const manager = (await api.op('staff.add', { name: 'Mia Tan', display_name: 'Mia', role: roleId('manager'), outlets: [outlet], pin: '9753' }, { as: 'owner' })).id;
const trainee = (await api.op('staff.add', { name: 'Tia Ong', display_name: 'Tia', role: roleId('cashier'), outlets: [outlet], pin: '5791' }, { as: 'owner' })).id;
await api.op('staff.update', { staff: trainee, training: true }, { as: 'owner' });
await api.device('register', { name: 'Register 1' });
await api.device('kitchen', { name: 'Kitchen screen', station: seed.stations.kitchen });
await api.unlock('register', server, '2468');
const R = { as: 'device:register' };

const empty = await api.op('home.today', {}, { as: 'owner' });
t('empty outlet: Home answers clean zeros', empty.sold_ever === false && empty.now.net_minor === 0 && empty.now.covers === 0 && empty.now.open_checks === 0 && empty.now.ticket_secs === 0 && empty.channels.length === 0 && empty.top_items.length === 0 && empty.tenders.length === 0 && empty.hours.rows.length >= 8 && empty.hours.rows.every((h) => h.net_minor === 0 && h.typical_minor === 0) && empty.outlets.length === 0, empty.now);
t('empty outlet: the briefing would be for today, nothing asked', empty.briefing.latest === null && empty.briefing.ask === null && empty.briefing.target.status === 'open' && empty.briefing.actions.length === 0, empty.briefing);
await sweep('owner', 'empty outlet, the owner: every read and the export answer', () => 200);
await sweep('mo@restaurant.test', 'empty outlet, a manager member: every read and the export answer', () => 200);
await sweep('agent', 'empty outlet, the agent: every read answers, the export (a data export) is refused', (n) => (n === 'reports.export' ? 403 : 200));
await sweep('device:register', 'a server on a register: refused (back office only), no 5xx', () => 403);
await sweep('device:kitchen', 'a kitchen screen: refused, no 5xx', () => 403);
await sweep('kit@restaurant.test', 'a member with the lowest role (cook): refused, no 5xx', () => 403);
const sd = await api.op('reports.sales', { by: 'day', period: 'this_week' }, { as: 'owner' });
t('empty sales by day: every day of the period with zeros', sd.rows.length === sd.period.days && sd.rows.every((r) => r.net_minor === 0) && sd.totals.net_minor === 0, sd.period);

/* ------------------------------------------ 2. through the register */

await api.op('shifts.open', { float: { 5000: 2, 1000: 5 } }, R);
const open1 = await api.op('checks.open', { mode: 'counter', lines: [{ item: I['Nasi lemak'], qty: 2 }, { item: I['Iced tea'] }] }, R);
const s1 = (await api.op('checks.pay', { check: open1.id, payments: [{ tender: 'cash', tendered_minor: 10000 }] }, R)).sale;
const open2 = await api.op('checks.open', { mode: 'takeaway', name: 'Lee', lines: [{ item: I['Nasi lemak'] }] }, R);
const s2 = (await api.op('checks.pay', { check: open2.id, payments: [{ tender: 'card', amount_minor: 1000, ref: 'auth 1' }, { tender: 'cash', tendered_minor: 2000 }] }, R)).sale;
let c3 = await api.op('checks.open', { mode: 'counter', lines: [{ item: I.Satay }, { item: I.Cheesecake }, { item: I.Beer }] }, R);
c3 = (await api.op('checks.fire', { check: c3.id }, R)).check ?? (await api.op('checks.get', { check: c3.id }, R));
await api.op('checks.comp', { check: c3.id, line: c3.lines.filter((l) => l.name === 'Cheesecake')[0].id, approver: manager, approver_pin: '9753', reason: 'long_wait' }, R);
await api.op('checks.discount', { check: c3.id, line: c3.lines.filter((l) => l.name === 'Beer')[0].id, kind: 'pct', value: 10 }, R);
const s3 = (await api.op('checks.pay', { check: c3.id, payments: [{ tender: 'card' }] }, R)).sale;
let c4 = await api.op('checks.open', { mode: 'counter', lines: [{ item: I.Satay }, { item: I['Iced tea'] }] }, R);
c4 = await api.op('checks.get', { check: c4.id }, R);
await api.op('checks.fire', { check: c4.id }, R);
c4 = await api.op('checks.get', { check: c4.id }, R);
await api.op('checks.void-line', { check: c4.id, line: c4.lines.filter((l) => l.name === 'Satay')[0].id, approver: manager, approver_pin: '9753', reason: 'kitchen_error' }, R);
const s4 = (await api.op('checks.pay', { check: c4.id, payments: [{ tender: 'card' }] }, R)).sale;
// A training sale on another register.
await api.device('register', { key: 'train', name: 'Training till' });
await api.unlock('train', trainee, '5791');
await api.op('shifts.open', { float_minor: 0 }, { as: 'device:train' });
const tc = await api.op('checks.open', { mode: 'counter', lines: [{ item: I.Ribeye, mods: [{ group: seed.groups.doneness, option: seed.options.Medium }], qty: 3 }] }, { as: 'device:train' });
const tsale = (await api.op('checks.pay', { check: tc.id, payments: [{ tender: 'card' }] }, { as: 'device:train' })).sale;
t('a training sale was made', tsale.training === true, tsale.receipt_no);
// A refund of one Iced tea from sale 1, and a reopen with a re-close of sale 2 (one more Satay).
const rf = await api.op('sales.refund', { sale: s1.id, lines: [{ key: s1.lines.filter((l) => l.name === 'Iced tea')[0].key, qty: 1 }], tender: 'cash', approver: manager, approver_pin: '9753', reason: 'quality' }, R);
const refund = rf.refund ?? rf;
await api.op('checks.reopen', { check: open2.id, approver: manager, approver_pin: '9753', reason: 'add_items' }, R);
const ro = await api.op('checks.add-lines', { check: open2.id, lines: [{ item: I.Satay }] }, R);
const s2b = (await api.op('checks.pay', { check: open2.id, payments: [{ tender: 'card', amount_minor: ro.money.balance }] }, R)).sale;
t('sale 2 was reversed and closed again as a new sale', s2b.id !== s2.id, { s2: s2.receipt_no, s2b: s2b.receipt_no });

const live = [s1, s3, s4, s2b];
const refundNet = refund.amount_minor - refund.tax_minor;
const expNet = live.reduce((a, x) => a + x.net_minor, 0) - refundNet;
const expGross = live.reduce((a, x) => a + x.total_minor, 0);
const today = (await api.op('home.today', {}, { as: 'owner' }));
const day = today.day;
t('Home: net sales = the four live sales less the refund before tax (training and the reversed sale left out)', today.now.net_minor === expNet && today.now.checks === 4, { got: today.now.net_minor, want: expNet, checks: today.now.checks });
t('Home: sold_ever, channels, items and tenders follow the sales', today.sold_ever === true && today.channels.reduce((a, c) => a + c.net_minor, 0) === live.reduce((a, x) => a + x.net_minor, 0) && today.channels.find((c) => c.mode === 'counter') !== undefined && today.channels.find((c) => c.mode === 'takeaway') !== undefined, today.channels);
const nasi = today.top_items.find((i) => i.name === 'Nasi lemak');
t('Home: top items count what was sold (3 Nasi lemak over sales 1 and 2b; the training Ribeye left out)', nasi !== undefined && nasi.qty === 3 && today.top_items.every((i) => i.name !== 'Ribeye'), today.top_items);
const paidTotal = live.reduce((a, x) => a + x.payments.reduce((b, p) => b + p.amount_minor, 0), 0);
t('Home: tenders add up to what the live sales took', today.tenders.reduce((a, x) => a + x.amount_minor, 0) === paidTotal && today.tenders.find((x) => x.tender === 'cash') !== undefined && today.tenders.find((x) => x.tender === 'card') !== undefined, { got: today.tenders, want: paidTotal });
t('Home: sales by hour add up to the live sales (refunds count on the day, not the hour)', today.hours.rows.reduce((a, h) => a + h.net_minor, 0) === live.reduce((a, x) => a + x.net_minor, 0), today.hours.rows.filter((h) => h.net_minor > 0));
const rday = await api.op('reports.day', { day }, { as: 'agent' });
t('reports.day (BUILD_SPEC 3.5 fields) agrees with Home', rday.net_minor === expNet && rday.gross_minor === expGross && rday.checks === 4 && rday.avg_check_minor === Math.round(expNet / 4) && Array.isArray(rday.by_hour) && Array.isArray(rday.by_channel) && Array.isArray(rday.top_items) && rday.labour_minor === 0, rday);
t('reports.day: voids, comps and discounts from the register', rday.voids === 1 && rday.comps_minor === s3.comp_minor && rday.discounts_minor === s3.discount_minor && rday.comps_minor > 0 && rday.discounts_minor > 0 && rday.voids_minor > 0, { voids: rday.voids, comps: rday.comps_minor, disc: rday.discounts_minor });
const reg = await api.op('days.current', {}, { as: 'owner' });
t('the register\'s own day figures agree on gross and covers (net differs only by the reversed sale\'s rounding)', reg.summary.gross_minor === expGross + s2.total_minor && Math.abs(reg.summary.net_minor - expNet) <= Math.abs(s2.rounding_minor) + 1, { reg: reg.summary.net_minor, mine: expNet, regGross: reg.summary.gross_minor });
const rs = await api.op('reports.sales', { by: 'item', day }, { as: 'owner' });
t('reports.sales by item: item nets before tax, quantities', rs.rows.find((r) => r.label === 'Nasi lemak').qty === 3 && rs.rows.every((r) => r.label !== 'Ribeye') && rs.totals.net_minor === expNet, rs.rows.map((r) => [r.label, r.qty, r.net_minor]));
const ex = await api.op('reports.exceptions', { day }, { as: 'owner' });
t('reports.exceptions: the void, the comp, the discount, the refund and the reopen with who and why', ex.totals.kinds.void.count === 1 && ex.totals.kinds.comp.count === 1 && ex.totals.kinds.discount.count === 1 && ex.totals.kinds.refund.count === 1 && ex.totals.kinds.reopen.count === 1 && ex.rows.find((r) => r.kind === 'void').approver !== '' && ex.rows.find((r) => r.kind === 'void').reason !== '', ex.totals);
const tx = await api.op('reports.tax', { day }, { as: 'owner' });
t('reports.tax: sales tax by rate equals the live sales\' tax, less the refund\'s tax', tx.totals.sales_tax_minor === live.reduce((a, x) => a + x.tax_minor, 0) && tx.totals.net_tax_minor === tx.totals.sales_tax_minor - refund.tax_minor && tx.rates.length >= 1, tx.totals);

/* ------------------------------- 3. hand-computed fixtures (New York) */

const ny = await api.op('outlets.add', { name: 'Hudson', code: 'NYC', country: 'US', currency: 'USD', timezone: 'America/New_York', locale: 'en-US', tax_mode: 'exclusive', taxes: [{ class: 'food', name: 'Sales tax', label: 'Tax', rate_bp: 887.5, mode: 'all', stack_order: 1 }] }, { as: 'owner' });
const nst = await api.op('stations.list', { outlet: ny.id }, { as: 'owner' });
const kst = (nst.stations ?? nst).find((x) => x.kind === 'prep').id;
const bst = (nst.stations ?? nst).find((x) => x.kind === 'bar').id;
const D1 = '2026-10-31';
const D2 = '2026-11-02';
const line = (name, qty, net, extra = {}) => Object.assign({ key: name + qty + net, item: 'fx_' + name.toLowerCase(), name, qty, unit_minor: net / qty, gross: net, comp: 0, line_discount: 0, check_discount: 0, net, tax_included: 0, tax_added: Math.round(net * 0.08875) }, extra);
const tax = (base, tx2) => [{ key: 'st', name: 'Sales tax', label: 'Tax', rate_bp: 887.5, inclusive: false, compound: false, stack_order: 1, base_minor: base, tax_minor: tx2 }];
const pay = (tender, amount, tip = 0) => [{ id: 'p' + amount, tender, tender_name: tender === 'card' ? 'Card' : 'Cash', kind: tender, amount_minor: amount, tip_minor: tip }];
const sale = (o) => Object.assign({ currency: 'USD', covers: 1, discount_minor: 0, comp_minor: 0, service_minor: 0, tips_minor: 0, rounding_minor: 0, staff_name: 'Ana', created: o.closed_at, updated: o.closed_at }, o, { paid_minor: o.total_minor });
const fx = {
  checks: [{ ref: 'tc', day: D1, number: 1, training: true, status: 'void' }],
  sales: [
    sale({ ref: 's1', number: 1, day: D1, closed_at: '2026-10-31 23:15:00.000Z', mode: 'dine_in', covers: 2, net_minor: 10000, tax_minor: 888, total_minor: 10888, tips_minor: 1500, lines: [line('Burger', 2, 8000), line('Soda', 2, 2000)], payments: pay('card', 10888, 1500), tax: tax(10000, 888) }),
    sale({ ref: 's2', number: 2, day: D1, closed_at: '2026-11-01 04:45:00.000Z', mode: 'takeaway', covers: 1, net_minor: 5000, tax_minor: 444, total_minor: 5444, lines: [line('Burger', 1, 4000), line('Soda', 1, 1000)], payments: pay('cash', 5444), tax: tax(5000, 444) }),
    sale({ ref: 's3', number: 1, day: D1, closed_at: '2026-10-31 22:00:00.000Z', mode: 'dine_in', training: true, net_minor: 99900, tax_minor: 0, total_minor: 99900, lines: [line('Steak', 9, 99900)], payments: pay('card', 99900), tax: [] }),
    sale({ ref: 's4', number: 3, day: D1, closed_at: '2026-10-31 20:00:00.000Z', mode: 'dine_in', net_minor: 3000, tax_minor: 266, total_minor: 3266, lines: [line('Soda', 3, 3000)], payments: pay('card', 3266), tax: tax(3000, 266) }),
    sale({ ref: 's5', number: 4, day: D1, closed_at: '2026-10-31 20:30:00.000Z', mode: 'dine_in', net_minor: 3000, tax_minor: 266, total_minor: 3266, lines: [line('Soda', 3, 3000)], payments: pay('card', 3266), tax: tax(3000, 266) }),
    sale({ ref: 's6', number: 5, day: D2, closed_at: '2026-11-03 00:15:00.000Z', mode: 'dine_in', covers: 2, net_minor: 8000, tax_minor: 710, total_minor: 8710, lines: [line('Burger', 2, 8000)], payments: pay('card', 8710), tax: tax(8000, 710) }),
  ],
  refunds: [
    { sale_ref: 's1', number: 1, day: D2, kind: 'lines', amount_minor: 4355, tax_minor: 355, at: '2026-11-02 23:30:00.000Z', reason: 'Cold food' },
    { sale_ref: 's4', number: 2, day: D1, kind: 'reopen', amount_minor: 3266, tax_minor: 266, at: '2026-10-31 20:10:00.000Z', reason: 'Reopened' },
  ],
  exceptions: [
    { day: D1, kind: 'void', label: '1 x Burger', amount_minor: 1200, staff_name: 'Ana', approver: 'Mia', reason: 'Wrong item' },
    { day: D1, kind: 'comp', label: '1 x Soda', amount_minor: 800, staff_name: 'Ana', approver: 'Mia', reason: 'Long wait' },
    { day: D1, kind: 'discount', label: '10% off: check 3', amount_minor: 500, staff_name: 'Ben', reason: 'Regular' },
    { day: D1, kind: 'void', label: '9 x Steak', amount_minor: 9999, staff_name: 'Tia', check_ref: 'tc', reason: 'Training' },
    { day: D2, kind: 'refund', label: 'Receipt FX-1', amount_minor: 4355, staff_name: 'Ana', approver: 'Mia', reason: 'Cold food' },
  ],
  tickets: [
    { day: D1, station: kst, number: 1, fired_at: '2026-10-31 23:00:00.000Z', done_at: '2026-10-31 23:05:00.000Z', secs: 300 },
    { day: D1, station: kst, number: 2, fired_at: '2026-10-31 23:05:00.000Z', done_at: '2026-10-31 23:15:00.000Z', secs: 600 },
    { day: D1, station: kst, number: 3, fired_at: '2026-11-01 04:20:00.000Z', done_at: '2026-11-01 04:40:00.000Z', secs: 1200 },
    { day: D1, station: bst, number: 4, fired_at: '2026-10-31 23:10:00.000Z', done_at: '2026-10-31 23:12:00.000Z', secs: 120 },
    { day: D2, station: kst, number: 5, fired_at: '2026-11-03 00:00:00.000Z', done_at: '2026-11-03 00:08:20.000Z', secs: 500 },
    { day: D1, station: kst, number: 6, fired_at: '2026-10-31 23:50:00.000Z', status: 'open' },
  ],
  shifts: [
    { day: D1, z_number: 1, expected_minor: 50000, counted_minor: 50200, diff_minor: 200, float_minor: 20000, opened_by_name: 'Ana', closed_by_name: 'Mia', closed_at: '2026-11-01 05:00:00.000Z' },
    { day: D2, z_number: 2, expected_minor: 30000, counted_minor: 29500, diff_minor: -500, float_minor: 20000, opened_by_name: 'Ana', closed_by_name: 'Mia', closed_at: '2026-11-03 05:00:00.000Z' },
  ],
};
await api.op('test.rrows', { outlet: ny.id, data: JSON.stringify(fx) }, { as: 'owner' });
const O = { as: 'owner' };
const d1 = await api.op('reports.day', { outlet: ny.id, day: D1 }, O);
t('fixture D1: net 180.00 from sales 1, 2 and 5 (training and the reversed sale 4 left out)', d1.net_minor === 18000 && d1.checks === 3 && d1.covers === 4 && d1.gross_minor === 19598 && d1.tax_minor === 1598 && d1.avg_check_minor === 6000, d1);
t('fixture D1: trading cutoff, the 00:45 sale of 1 Nov counts on 31 Oct, at the end of the hours', d1.by_hour.map((h) => h.hour + ':' + h.net_minor).join(' ') === '16:3000 19:10000 0:5000', d1.by_hour);
const cal = await api.op('reports.day', { outlet: ny.id, day: '2026-11-01' }, O);
t('fixture: nothing on the calendar day 1 Nov (its 00:45 sale belongs to the 31st)', cal.net_minor === 0 && cal.checks === 0, cal);
t('fixture D1: top items and order types', JSON.stringify(d1.top_items.map((i) => [i.name, i.qty, i.net_minor])) === JSON.stringify([['Burger', 3, 12000], ['Soda', 6, 6000]]) && JSON.stringify(d1.by_channel.map((c) => [c.mode, c.net_minor])) === JSON.stringify([['dine_in', 13000], ['takeaway', 5000]]), { items: d1.top_items, ch: d1.by_channel });
t('fixture D1: voids, comps and discounts (the training check\'s void left out)', d1.voids === 1 && d1.voids_minor === 1200 && d1.comps === 1 && d1.discounts === 1, d1);
const d2 = await api.op('reports.day', { outlet: ny.id, day: D2 }, O);
t('fixture D2: the refund of sale 1 counts on its own day (80.00 less 40.00)', d2.net_minor === 4000 && d2.gross_minor === 8710 && d2.tax_minor === 355 && d2.refunds_minor === 4355, d2);
const hr = await api.op('reports.sales', { outlet: ny.id, from: D1, to: D2, by: 'hour' }, O);
const h19 = hr.rows.find((r) => r.key === 19);
t('fixture D1 to D2 by hour: 19:00 holds both evenings (EDT on the 31st, EST on the 2nd: daylight saving honoured)', h19 && h19.net_minor === 18000 && h19.checks === 2 && !hr.rows.some((r) => (r.key === 18 || r.key === 20) && r.net_minor > 0), hr.rows.filter((r) => r.net_minor > 0));
t('fixture D1 to D2: totals', hr.totals.net_minor === 22000 && hr.totals.checks === 4 && hr.totals.refunds_minor === 4355 && hr.totals.tips_minor === 1500, hr.totals);
const tn = await api.op('reports.sales', { outlet: ny.id, day: D1, by: 'tender' }, O);
t('fixture D1 by tender: card 141.54 (2 payments, 15.00 tips), cash 54.44', JSON.stringify(tn.rows.map((r) => [r.key, r.amount_minor, r.count, r.tips_minor])) === JSON.stringify([['card', 14154, 2, 1500], ['cash', 5444, 1, 0]]), tn.rows);
const fi = await api.op('reports.sales', { outlet: ny.id, day: D1, by: 'hour', item: 'fx_soda' }, O);
t('fixture drill-down: Soda by hour (its lines only)', fi.filtered.qty === 6 && fi.filtered.net_minor === 6000 && fi.rows.find((r) => r.key === 16).net_minor === 3000 && fi.rows.find((r) => r.key === 19).net_minor === 2000 && fi.rows.find((r) => r.key === 0).net_minor === 1000, fi.rows.filter((r) => r.net_minor > 0));
const fm = await api.op('reports.sales', { outlet: ny.id, from: D1, to: D2, by: 'item', mode: 'takeaway' }, O);
t('fixture drill-down: takeaway items', JSON.stringify(fm.rows.map((r) => [r.label, r.qty])) === JSON.stringify([['Burger', 1], ['Soda', 1]]) && fm.filtered.net_minor === 5000, fm.rows);
const fd = await api.op('reports.sales', { outlet: ny.id, from: D1, to: D2, by: 'day', compare: true }, O);
t('fixture by day: every day with zeros, stacked by order type, compare a week before', fd.rows.length === 3 && fd.rows[0].net_minor === 18000 && fd.rows[1].net_minor === 0 && fd.rows[2].net_minor === 8000 && fd.stack.keys.join() === 'dine_in,takeaway' && fd.period.compare.from === '2026-10-24' && fd.compare_totals.net_minor === 0, { rows: fd.rows.map((r) => r.net_minor), stack: fd.stack, cmp: fd.period.compare });
const ne = await api.op('reports.exceptions', { outlet: ny.id, from: D1, to: D2 }, O);
t('fixture exceptions: kinds, the training void left out, by person and reason', ne.totals.kinds.void.count === 1 && ne.totals.kinds.void.amount_minor === 1200 && ne.totals.kinds.refund.amount_minor === 4355 && ne.rows.length === 4 && ne.rows.every((r) => r.label !== '9 x Steak') && ne.by_staff[0].name === 'Ana' && ne.by_staff[0].amount_minor === 1200 + 800 + 4355 && ne.days[0].void === 1200 && ne.days[2].refund === 4355, { tot: ne.totals, staff: ne.by_staff });
const nv = await api.op('reports.exceptions', { outlet: ny.id, from: D1, to: D2, kind: 'void' }, O);
t('fixture exceptions filtered by kind', nv.rows.length === 1 && nv.totals.count === 1, nv.rows);
const nt = await api.op('reports.tax', { outlet: ny.id, from: D1, to: D2 }, O);
t('fixture tax: 8.875% on a base of 260.00 is 23.08, less 3.55 refunded', nt.rates.length === 1 && nt.rates[0].rate_bp === 887.5 && nt.rates[0].base_minor === 26000 && nt.rates[0].tax_minor === 2308 && nt.totals.refunds_tax_minor === 355 && nt.totals.net_tax_minor === 1953 && nt.days[0].values[0] === 1598, nt);
const nz = await api.op('reports.z-history', { outlet: ny.id, from: D1, to: D2 }, O);
t('fixture Z history: two Zs, over 2.00, short 5.00', nz.totals.shifts === 2 && nz.totals.over_minor === 200 && nz.totals.short_minor === 500 && nz.totals.diff_minor === -300 && nz.shifts[0].z_number === 2, nz.totals);
const nk = await api.op('reports.kitchen', { outlet: ny.id, day: D1 }, O);
const kitchen = nk.stations.find((x) => x.station === kst);
t('fixture kitchen D1: 4 bumped tickets (the open one left out), average 9:15', nk.totals.tickets === 4 && nk.totals.avg_secs === 555 && nk.totals.red === 1 && nk.totals.amber === 1, nk.totals);
t('fixture kitchen D1 by station: Kitchen 300, 600, 1200 (average 700, median 600, 90th 1200)', kitchen.tickets === 3 && kitchen.avg_secs === 700 && kitchen.median_secs === 600 && kitchen.p90_secs === 1200 && kitchen.max_secs === 1200 && kitchen.red === 1 && kitchen.amber === 1, kitchen);
t('fixture kitchen D1 by local hour: 19:00 three tickets (340 s), 00:00 one (1200 s)', nk.hours.find((h) => h.hour === 19).tickets === 3 && nk.hours.find((h) => h.hour === 19).avg_secs === 340 && nk.hours.find((h) => h.hour === 0).avg_secs === 1200, nk.hours.filter((h) => h.tickets > 0));
const nks = await api.op('reports.kitchen', { outlet: ny.id, day: D1, station: bst }, O);
t('fixture kitchen filtered by station', nks.totals.tickets === 1 && nks.totals.avg_secs === 120 && nks.stations.length === 1, nks.totals);
const cmpm = await api.op('reports.sales', { outlet: ny.id, from: '2026-11-01', to: '2026-11-19', compare: true }, O);
t('compare of part of a month from its first day: the month before, the same days', cmpm.period.compare.from === '2026-10-01' && cmpm.period.compare.to === '2026-10-19' && cmpm.compare_totals.net_minor === 0, cmpm.period.compare);
const cmpf = await api.op('reports.sales', { outlet: ny.id, from: '2026-11-01', to: '2026-11-30', compare: true }, O);
t('compare of a whole month: the whole month before (31 Oct holds 180.00)', cmpf.period.compare.from === '2026-10-01' && cmpf.period.compare.to === '2026-10-31' && cmpf.compare_totals.net_minor === 18000 && cmpf.totals.net_minor === 4000, { cmp: cmpf.period.compare, net: cmpf.compare_totals.net_minor });
const big = await api.call('reports.sales', { outlet: ny.id, from: '2025-01-01', to: '2026-11-01' }, O);
const back = await api.call('reports.sales', { outlet: ny.id, from: D2, to: D1 }, O);
t('periods longer than 400 days and backwards periods are refused (400)', big.status === 400 && back.status === 400, [big.status, back.status]);

// The same figures once the two days are closed: read from the facts cache instead of the sales.
const strip = (r) => JSON.stringify(Object.assign({}, r, { period: undefined, outlet: undefined }));
const before3 = { d1: JSON.stringify(d1), d2: JSON.stringify(d2), hr: strip(hr), tn: strip(tn), fi: strip(fi), fm: strip(fm), fd: strip(fd), nt: strip(nt) };
await api.op('test.rrows', { outlet: ny.id, data: JSON.stringify({ days: [{ day: D1, status: 'closed' }, { day: D2, status: 'closed' }, { day: '2026-11-01', status: 'closed' }] }) }, O);
const after3 = {
  d1: JSON.stringify(await api.op('reports.day', { outlet: ny.id, day: D1 }, O)),
  d2: JSON.stringify(await api.op('reports.day', { outlet: ny.id, day: D2 }, O)),
  hr: strip(await api.op('reports.sales', { outlet: ny.id, from: D1, to: D2, by: 'hour' }, O)),
  tn: strip(await api.op('reports.sales', { outlet: ny.id, day: D1, by: 'tender' }, O)),
  fi: strip(await api.op('reports.sales', { outlet: ny.id, day: D1, by: 'hour', item: 'fx_soda' }, O)),
  fm: strip(await api.op('reports.sales', { outlet: ny.id, from: D1, to: D2, by: 'item', mode: 'takeaway' }, O)),
  fd: strip(await api.op('reports.sales', { outlet: ny.id, from: D1, to: D2, by: 'day', compare: true }, O)),
  nt: strip(await api.op('reports.tax', { outlet: ny.id, from: D1, to: D2 }, O)),
};
const cachedFacts = await api.op('test.sql', { sql: "SELECT id FROM report_facts WHERE outlet = '" + ny.id + "'", n: 1 }, O);
const cachedDays = await api.op('test.sql', { sql: "SELECT id FROM report_days WHERE outlet = '" + ny.id + "'", n: 1 }, O);
t('closed days are cached once (facts of the 31st, 1st and 2nd)', Number(cachedDays.rows) === 3 && Number(cachedFacts.rows) === 3 + 5 + 3 + 3 + 4, { days: cachedDays.rows, facts: cachedFacts.rows });
for (const k of Object.keys(before3)) t('the same answer from the cache: ' + k, before3[k] === after3[k], { before: before3[k].slice(0, 400), after: after3[k].slice(0, 400) });
const mixed = await api.op('reports.sales', { outlet: ny.id, from: D1, to: '2026-11-03', by: 'mode' }, O);
t('a period of cached and open days adds both', mixed.totals.net_minor === 22000 && mixed.rows.find((r) => r.key === 'dine_in').net_minor === 21000, mixed.rows);

/* ------------------------------- 4. Home against last week and typical */

const nh = await api.op('home.today', { outlet: ny.id }, O);
const ms = Date.now();
const iso = (x) => new Date(x).toISOString().replace('T', ' ');
const W = 7 * 86400000;
const typ = [1000, 3000, 2000, 9000];
const tdays = [7, 14, 21, 28].map((k) => {
  const d = new Date(nh.day + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() - k);
  return d.toISOString().slice(0, 10);
});
// The typical day: one sale at 12:00 New York time on each of the last four same weekdays.
const noonUtc = (dayText) => {
  for (const off of [4, 5]) {
    const x = Date.parse(dayText + 'T' + String(12 + off).padStart(2, '0') + ':10:00Z');
    if (new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hour12: false }).format(new Date(x)) === '12') return x;
  }
  return Date.parse(dayText + 'T17:10:00Z');
};
const home = {
  sales: tdays
    .map((dd, i) => sale({ ref: 'ty' + i, number: 100 + i, day: dd, closed_at: iso(noonUtc(dd)), mode: 'dine_in', net_minor: typ[i], tax_minor: 0, total_minor: typ[i], lines: [line('Soda', 1, typ[i])], payments: pay('card', typ[i]), tax: [] }))
    .concat([
      sale({ ref: 'lw1', number: 110, day: nh.compare_day, closed_at: iso(ms - W - 2 * 3600000), mode: 'dine_in', covers: 3, net_minor: 4400, tax_minor: 0, total_minor: 4400, lines: [line('Soda', 1, 4400)], payments: pay('card', 4400), tax: [] }),
      sale({ ref: 'lw2', number: 111, day: nh.compare_day, closed_at: iso(ms - W + 2 * 3600000), mode: 'dine_in', covers: 5, net_minor: 7700, tax_minor: 0, total_minor: 7700, lines: [line('Soda', 1, 7700)], payments: pay('card', 7700), tax: [] }),
      sale({ ref: 'td1', number: 112, day: nh.day, closed_at: iso(ms - 60000), mode: 'dine_in', covers: 2, net_minor: 6600, tax_minor: 0, total_minor: 6600, lines: [line('Soda', 1, 6600)], payments: pay('card', 6600), tax: [] }),
    ]),
  checks: [
    { day: nh.compare_day, number: 51, status: 'paid', opened_at: iso(ms - W - 3600000), closed_at: iso(ms - W + 3600000) },
    { day: nh.compare_day, number: 52, status: 'paid', opened_at: iso(ms - W - 7200000), closed_at: iso(ms - W - 3600000) },
    { day: nh.day, number: 53, status: 'open', opened_at: iso(ms - 1800000), totals: { total_minor: 2500 } },
    { day: nh.day, number: 54, status: 'open', opened_at: iso(ms - 1800000), training: true, totals: { total_minor: 9900 } },
  ],
  tickets: [
    { day: nh.compare_day, station: kst, number: 61, fired_at: iso(ms - W - 3600000), done_at: iso(ms - W - 3000000), secs: 600 },
    { day: nh.compare_day, station: kst, number: 62, fired_at: iso(ms - W + 600000), done_at: iso(ms - W + 660000), secs: 60 },
    { day: nh.day, station: kst, number: 63, fired_at: iso(ms - 900000), done_at: iso(ms - 420000), secs: 480 },
  ],
};
await api.op('test.rrows', { outlet: ny.id, data: JSON.stringify(home) }, O);
const h2 = await api.op('home.today', { outlet: ny.id }, O);
// Last week up to now: the 44.00 sale two hours ago and, once this moment is past noon in New York, the 10.00 noon
// sale (typical day); the 77.00 sale two hours later not yet. (The noon sale is before now only after 12:10 New York
// time, so the figures follow the clock the suite runs at.)
const noonIn = noonUtc(tdays[0]) <= ms - W;
const prevNet = 4400 + (noonIn ? 1000 : 0);
t(`Home against last week up to now: 66.00 today against ${(prevNet / 100).toFixed(2)} (the later 77.00 sale not yet${noonIn ? '' : ', nor the noon sale'})`, h2.now.net_minor === 6600 && h2.now.net_prev_minor === prevNet && h2.now.covers === 2 && h2.now.covers_prev === (noonIn ? 4 : 3) && h2.now.checks_prev === (noonIn ? 2 : 1), { noonIn, now: h2.now });
t('Home open checks: one now (training left out), one open at this moment last week', h2.now.open_checks === 1 && h2.now.open_total_minor === 2500 && h2.now.open_checks_prev === 1, h2.now);
t('Home ticket time: 8:00 today against 10:00 at this moment last week', h2.now.ticket_secs === 480 && h2.now.ticket_secs_prev === 600, h2.now);
const noon = h2.hours.rows.find((r) => r.hour === 12);
// Last week's 44.00 and 77.00 sales (two hours either side of this moment) fall in that day's noon hour when the
// suite runs at 14:xx or 10:xx New York time, so the noon median counts them then.
const nyHour = (x) => Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }).format(new Date(x)));
const noonLw = 1000 + (nyHour(ms - W - 2 * 3600000) === 12 ? 4400 : 0) + (nyHour(ms - W + 2 * 3600000) === 12 ? 7700 : 0);
const noonSorted = [noonLw, 3000, 2000, 9000].sort((a, b) => a - b);
const typNoon = Math.round((noonSorted[1] + noonSorted[2]) / 2);
t(`Home typical day: per hour, the median of the last four same weekdays (${noonLw}, 3000, 2000, 9000 -> ${typNoon})`, h2.hours.typical_days === 4 && noon !== undefined && noon.typical_minor === typNoon, { noon, days: h2.hours.typical_days });
t('Home with two outlets: one row per outlet, each in its own currency, with seven days', h2.outlets.length === 2 && h2.outlets.find((o) => o.id === ny.id).currency === 'USD' && h2.outlets.find((o) => o.id === outlet).currency === 'MYR' && h2.outlets.every((o) => o.week.length === 7) && h2.outlets.find((o) => o.id === ny.id).net_prev_minor === prevNet, h2.outlets);

/* --------------------------------------------- 5. briefing and export */

const before = await api.op('home.today', {}, O);
const ask1 = await api.op('days.ask-briefing', { outlet }, O);
const ask2 = await api.call('days.ask-briefing', { outlet }, O);
const after = await api.op('home.today', {}, O);
t('Write briefing asks your AI agent once for the day Home names; a second ask while open changes nothing', ask1.asked === true && after.briefing.ask !== null && after.briefing.ask.open === true && after.briefing.target.day === before.briefing.target.day && (ask2.status !== 200 || ask2.body.already === true || ask2.body.asked === false), { ask1, ask2: ask2.body, ask: after.briefing.ask });
const agentAsk = await api.call('days.ask-briefing', { outlet }, { as: 'agent' });
t('your AI agent cannot ask itself (people only)', agentAsk.status === 403, agentAsk.status);
await api.op('days.briefing-save', { day: after.briefing.target.id, text: 'Net sales reached the target by mid afternoon. Counter sales led. One void after fire needs a look. Restock Nasi lemak before dinner.' }, { as: 'agent' });
await api.op('eighty-six.set', { outlet, item: I.Satay, back: 'in_4h', reason: 'Sold out' }, { as: 'agent' });
const b2 = await api.op('home.today', {}, O);
t('the agent\'s briefing shows on Home with its open proposals as suggested actions', b2.briefing.latest !== null && b2.briefing.latest.text.indexOf('Counter sales led') >= 0 && b2.briefing.latest.day === after.briefing.target.day && b2.briefing.actions.length === 1 && b2.briefing.actions[0].to.indexOf('#/inbox/proposals/') === 0 && b2.briefing.ask.open === false, b2.briefing);
const csv = await api.op('reports.export', { report: 'sales', outlet: ny.id, from: D1, to: D2, by: 'item' }, O);
const lines2 = csv.csv.trim().split(/\r\n/);
t('CSV export: header, one row per item, money in major units', lines2[0].indexOf('Item,Net sales USD') === 0 && lines2.length === 3 && lines2[1].indexOf('Burger,200,3,0,5,') === 0 && csv.filename === 'sales-by-item-nyc-2026-10-31_2026-11-02.csv', { head: lines2[0], row: lines2[1], name: csv.filename });
for (const r of ['exceptions', 'tax', 'z-history', 'kitchen']) {
  const c = await api.op('reports.export', { report: r, outlet: ny.id, from: D1, to: D2 }, O);
  t('CSV export of ' + r, c.rows > 0 && c.csv.split(/\r\n/)[0].length > 10, c.csv.slice(0, 160));
}
const agentCsv = await api.call('reports.export', { report: 'tax', outlet: ny.id }, { as: 'agent' });
t('the CSV export is refused to the agent', agentCsv.status === 403, agentCsv.body);
const guide = await api.op('app.guide', { topic: 'reports' }, { as: 'agent' });
t('app.guide has the reports section', JSON.stringify(guide).indexOf('home.today') >= 0, String(guide.text).slice(0, 200));

/* ------------------------------------------- 6. closing the day caches it */

const beforeClose = JSON.stringify(await api.op('reports.day', { outlet, day }, O));
const shifts = await api.op('shifts.list', { outlet }, O);
for (const sh of (shifts.shifts ?? shifts).filter((x) => x.status === 'open')) {
  const xr = await api.op('shifts.x', { shift: sh.id }, O);
  await api.op('shifts.close', { shift: sh.id, counted_minor: xr.report.expected_minor }, O);
}
const closedDay = await api.op('days.close', { outlet }, O);
const cachedNow = await api.op('test.sql', { sql: "SELECT id FROM report_days WHERE outlet = '" + outlet + "' AND day = '" + day + "'", n: 1 }, O);
t('closing the trading day works out its facts at once (day.closed)', closedDay.status === 'closed' && Number(cachedNow.rows) === 1, { status: closedDay.status, cached: cachedNow.rows });
t('the closed day reads the same from the cache', JSON.stringify(await api.op('reports.day', { outlet, day }, O)) === beforeClose);

done('home and reports flows');
