// The hours between the outlet's midnight and its trading cutoff (midnight builder), on a fresh
// database with the scratch clock (testhooks/, put in a scratch copy by install.mjs, never in APP).
// A Kuala Lumpur outlet (UTC+8 all year, cutoff 04:00) sells through the register and punches on
// the time clock through a Thursday night last week and this week, the clock moved to each moment;
// Home, reports.day (daySummary), reports.sales, labour.today, labour.cost and days.current are
// read at 22:30, 00:30, 03:50 and 04:10 local. Until the cutoff "today" is Thursday's trading day:
// its net, checks and labour (a clock-in after midnight belongs to it), sales by hour in trading
// order with at least eight hours (the now hour and every hour that sold among them, the typical
// Thursday beside them), and the comparison with last Thursday up to the same local time. At 04:10
// Friday has begun: its own sale, its own clock-in, the window from 04:00, yesterday = Thursday.
//   node install.mjs <scratch app>; node tools/gen.mjs (in the copy); reset; serve
//   node flows.mjs <scratch app> <port>
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { t, done } from '../home-reports/harness.mjs';
import { seedMenu } from '../home-reports/menuseed.mjs';

const [appDir, portArg] = process.argv.slice(2);
const port = Number(portArg || 3255);
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port, app: appDir });
const O = { as: 'owner' };
const R = { as: 'device:register' };
const K = { as: 'device:kiosk' };

const dayAdd = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const at = (day, hm) => day + 'T' + hm + ':00+08:00';
const ms = (day, hm) => Date.parse(at(day, hm));
const WEEK = 7 * 86400000;
const tradingIndex = (h) => (h - 4 + 24) % 24;
// D is a Thursday at least two weeks after today here, L the Thursday before it.
let D = dayAdd(new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10), 14);
while (new Date(D + 'T12:00:00Z').getUTCDay() !== 4) D = dayAdd(D, 1);
const L = dayAdd(D, -7);
const D1 = dayAdd(D, 1);
const L1 = dayAdd(L, 1);

const clock = async (iso) => {
  const r = await api.call('test.clock-set', { at: iso }, { as: 'anon' });
  if (r.status !== 200 || r.body.installed !== true) {
    console.log('FAIL the simulated clock is not installed: node install.mjs <scratch app>, node tools/gen.mjs, then serve. ' + JSON.stringify(r.body).slice(0, 200));
    process.exit(1);
  }
  return r.body;
};

/* ------------------------------------------------- last Thursday, 19:00 */
await clock(at(L, '19:00'));
const s = await api.setup();
const outlet = s.outlet.id;
const ol = await api.op('outlets.get', { outlet }, O);
t('the outlet keeps Kuala Lumpur time with the 04:00 trading cutoff', ol.timezone === 'Asia/Kuala_Lumpur' && ol.trading_cutoff === '04:00', { zone: ol.timezone, cutoff: ol.trading_cutoff });
const seed = await seedMenu(api, outlet);
const I = seed.items;
const roles = await api.op('roles.list', {}, O);
const roleId = (code) => roles.find((r) => r.code === code).id;
const P = {};
for (const [key, name, role, pin, rate] of [
  ['sam', 'Sam Lee', 'server', '2468', 2000],
  ['mia', 'Mia Tan', 'cook', '3579', 1800],
  ['tia', 'Tia Ong', 'cashier', '4680', 1600],
]) {
  const id = (await api.op('staff.add', { name, display_name: name.split(' ')[0], role: roleId(role), outlets: [outlet], pin }, O)).id;
  await api.op('staff.update', { staff: id, pay: { type: 'hourly', rate_minor: rate, currency: 'MYR' } }, O);
  P[key] = { id, pin, rate };
}
await api.device('register', { name: 'Register 1' });
await api.device('kiosk', { name: 'Time clock' });
await api.unlock('register', P.sam.id, P.sam.pin);
await api.op('shifts.open', { float_minor: 0 }, R);

const sales = [];
const sell = async (day, hm, item, qty) => {
  await clock(at(day, hm));
  await api.unlock('register', P.sam.id, P.sam.pin);
  const c = await api.op('checks.open', { mode: 'counter', lines: [{ item: I[item], qty }] }, R);
  const sale = (await api.op('checks.pay', { check: c.id, payments: [{ tender: 'cash', tendered_minor: 100000 }] }, R)).sale;
  const row = { label: day.slice(5) + ' ' + hm, ms: ms(day, hm), hour: Number(hm.slice(0, 2)), day: sale.day, net: sale.net_minor };
  sales.push(row);
  return row;
};
const punches = [];
const punch = async (day, hm, who, kind) => {
  await clock(at(day, hm));
  const un = await api.unlock('kiosk', P[who].id, P[who].pin);
  if (un.status !== 200) throw new Error('kiosk unlock ' + who + ': ' + JSON.stringify(un.body));
  const r = await api.op('clock.punch', { kind }, K);
  punches.push({ who, kind, ms: ms(day, hm), day: r.punch.day });
  return r.punch;
};

// Last week: a Thursday night past midnight, and Friday's first sale after the cutoff.
const lw = [];
lw.push(await sell(L, '21:00', 'Nasi lemak', 2));
lw.push(await sell(L, '23:50', 'Tomato soup', 1));
lw.push(await sell(L1, '00:20', 'Beer', 2));
lw.push(await sell(L1, '01:00', 'Satay', 3));
lw.push(await sell(L1, '03:55', 'Iced tea', 4));
lw.push(await sell(L1, '04:05', 'Cheesecake', 1));
t('last week: sales up to 03:55 belong to Thursday, the 04:05 sale to Friday', lw.slice(0, 5).every((x) => x.day === L) && lw[5].day === L1, lw.map((x) => x.label + ' ' + x.day));
// Close the drawer and last Thursday (its facts are then read from the cache; Friday stays open).
await clock(at(L1, '04:07'));
const drawers = await api.op('shifts.list', { outlet }, O);
for (const sh of (drawers.shifts ?? drawers).filter((x) => x.status === 'open')) {
  const xr = await api.op('shifts.x', { shift: sh.id }, O);
  await api.op('shifts.close', { shift: sh.id, counted_minor: xr.report.expected_minor }, O);
}
const closedL = await api.op('days.close', { outlet, day: L }, O);
t('last Thursday is closed (cached facts) after its cutoff', closedL.status === 'closed' && closedL.day === L, { status: closedL.status, day: closedL.day });

/* ------------------------------------------------- this Thursday night */
await clock(at(D, '18:00'));
await api.unlock('register', P.sam.id, P.sam.pin);
await api.op('shifts.open', { float_minor: 0 }, R);
const pIn = await punch(D, '20:00', 'sam', 'in');
t('Sam clocks in at 20:00 on Thursday', pIn.day === D, pIn);
await sell(D, '21:00', 'Nasi lemak', 3);

const sum = (list) => list.reduce((a, x) => a + x.net, 0);
const workedMin = (day, nowMs) => {
  let total = 0;
  for (const who of Object.keys(P)) {
    const mine = punches.filter((p) => p.who === who && p.day === day).sort((a, b) => a.ms - b.ms);
    let since = null;
    for (const p of mine) {
      if (p.kind === 'in') since = p.ms;
      else if (p.kind === 'out' && since !== null) {
        total += (p.ms - since) / 60000;
        since = null;
      }
    }
    if (since !== null) total += (nowMs - since) / 60000;
  }
  return Math.round(total);
};

/** Everything that reads "today", at one local moment. */
async function readAt(calDay, hm, trading, when) {
  const now = ms(calDay, hm);
  const nowHour = Number(hm.slice(0, 2));
  const tag = hm + ' (' + when + ')';
  const wd = new Date(trading + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });
  await clock(at(calDay, hm));
  const today = sales.filter((x) => x.day === trading && x.ms <= now);
  const last = sales.filter((x) => x.day === dayAdd(trading, -7) && x.ms <= now - WEEK);
  const lastAll = sales.filter((x) => x.day === dayAdd(trading, -7));
  const net = sum(today);
  const h = await api.op('home.today', { outlet }, O);
  t(tag + ': Home is on trading day ' + trading + ' at ' + hm + ', compared with ' + dayAdd(trading, -7), h.day === trading && h.now_local === hm && h.compare_day === dayAdd(trading, -7), { day: h.day, now: h.now_local, compare: h.compare_day });
  t(tag + ': Home net and checks are the trading day\'s so far', h.now.net_minor === net && h.now.checks === today.length, { got: [h.now.net_minor, h.now.checks], want: [net, today.length] });
  t(tag + ': last week is read up to the same local time (' + last.length + ' of its ' + lastAll.length + ' sales)', h.now.net_prev_minor === sum(last) && h.now.checks_prev === last.length, { got: [h.now.net_prev_minor, h.now.checks_prev], want: [sum(last), last.length] });
  const rows = h.hours.rows;
  const by = {};
  for (const x of today) by[x.hour] = (by[x.hour] || 0) + x.net;
  const typ = {};
  for (const x of lastAll) typ[x.hour] = (typ[x.hour] || 0) + x.net;
  const ordered = rows.every((r, i) => i === 0 || tradingIndex(r.hour) === tradingIndex(rows[i - 1].hour) + 1);
  t(tag + ': sales by hour show at least eight hours in trading order with now among them', rows.length >= 8 && ordered && rows.some((r) => r.hour === nowHour), rows.map((r) => r.hour));
  t(tag + ': every hour that sold today is there with its net, and they add up', Object.keys(by).every((k) => (rows.find((r) => r.hour === Number(k)) || {}).net_minor === by[k]) && rows.reduce((a, r) => a + r.net_minor, 0) === net, { rows: rows.filter((r) => r.net_minor > 0).map((r) => [r.hour, r.net_minor]), want: by });
  t(tag + ': the typical ' + wd + ' beside them is last ' + wd + ' hour by hour', h.hours.typical_days === (lastAll.length > 0 ? 1 : 0) && rows.every((r) => r.typical_minor === (typ[r.hour] || 0)), rows.map((r) => [r.hour, r.typical_minor]));
  const mins = workedMin(trading, now);
  t(tag + ': labour is the trading day\'s punches (' + mins + ' min) and its share of net sales', h.labour !== null && Math.round(h.labour.hours * 60) === mins && (mins === 0 ? h.labour.minor === 0 : h.labour.minor > 0) && h.labour.pct_bp === (net > 0 ? Math.round((h.labour.minor * 10000) / net) : null), { labour: h.labour, mins, net });
  const rd = await api.op('reports.day', { outlet }, O);
  t(tag + ': reports.day (the day summary) is the same trading day with the same net and labour', rd.day === trading && rd.net_minor === net && rd.checks === today.length && rd.labour_minor === h.labour.minor && rd.by_hour.filter((x) => x.net_minor !== 0).length === Object.keys(by).length, { day: rd.day, net: rd.net_minor, labour: rd.labour_minor, hours: rd.by_hour });
  const rs = await api.op('reports.sales', { outlet, by: 'hour' }, O);
  const ry = await api.op('reports.sales', { outlet, period: 'yesterday' }, O);
  t(tag + ': reports "today" is the trading day and "yesterday" the one before', rs.period.from === trading && rs.period.to === trading && rs.totals.net_minor === net && ry.period.from === dayAdd(trading, -1) && ry.period.to === dayAdd(trading, -1), { today: rs.period, yesterday: ry.period, net: rs.totals.net_minor });
  const lt = await api.op('labour.today', { outlet }, O);
  t(tag + ': labour.today is the trading day: worked minutes, sales and cost agree with Home', lt.day === trading && lt.actual_min === mins && lt.sales_minor === net && lt.actual_cost_minor === h.labour.minor, { day: lt.day, min: lt.actual_min, sales: lt.sales_minor, cost: lt.actual_cost_minor });
  const dc = await api.op('days.current', { outlet }, O);
  t(tag + ': days.current says today is ' + trading, dc.today === trading && dc.day === trading, { today: dc.today, day: dc.day });
  return { h, rd, lt };
}

/* 22:30 on Thursday */
await readAt(D, '22:30', D, 'Thursday evening');
await sell(D, '23:50', 'Tomato soup', 2);
const mIn = await punch(D1, '00:10', 'mia', 'in');
t('Mia clocks in at 00:10 on Friday\'s date: her punch belongs to Thursday\'s trading day', mIn.day === D, mIn);
await sell(D1, '00:20', 'Beer', 3);

/* 00:30: after midnight, still Thursday */
const r0030 = await readAt(D1, '00:30', D, 'after midnight, before the cutoff');
t('00:30: the hour after midnight (00:00) is on Home with the 00:20 sale, the now marker\'s hour', (r0030.h.hours.rows.find((r) => r.hour === 0) || {}).net_minor === sales.find((x) => x.label === D1.slice(5) + ' 00:20').net && r0030.h.now_hour === 0.5, { rows: r0030.h.hours.rows, now_hour: r0030.h.now_hour });
await sell(D1, '01:00', 'Satay', 2);
await punch(D1, '03:30', 'mia', 'out');
await punch(D1, '03:40', 'sam', 'out');
await sell(D1, '03:45', 'Iced tea', 2);

/* 03:50: ten minutes before the cutoff */
const r0350 = await readAt(D1, '03:50', D, 'ten minutes before the cutoff');
t('03:50: the window ends at the trading day\'s last hour (03:00), and every hour of the night is in it', r0350.h.hours.rows[r0350.h.hours.rows.length - 1].hour === 3 && [21, 23, 0, 1, 3].every((x) => r0350.h.hours.rows.some((r) => r.hour === x)), r0350.h.hours.rows.map((r) => r.hour));
const tIn = await punch(D1, '04:02', 'tia', 'in');
t('Tia clocks in at 04:02: her punch belongs to Friday', tIn.day === D1, tIn);
await sell(D1, '04:05', 'Cheesecake', 2);

/* 04:10: Friday has begun */
const r0410 = await readAt(D1, '04:10', D1, 'Friday, after the cutoff');
t('04:10: the window starts at the cutoff hour (04:00)', r0410.h.hours.rows[0].hour === 4 && r0410.h.hours.rows.length >= 8, r0410.h.hours.rows.map((r) => r.hour));
const night = sales.filter((x) => x.day === D);
const rdD = await api.op('reports.day', { outlet, day: D }, O);
const lcD = await api.op('labour.cost', { outlet, from: D, to: D }, O);
const nightMin = workedMin(D, ms(D1, '04:10'));
t('04:10: Thursday keeps the whole night: all five sales and both people\'s hours to their clock-outs', rdD.net_minor === sum(night) && rdD.checks === 5 && lcD.minutes_actual === nightMin && nightMin === 460 + 200 && rdD.labour_minor === lcD.actual_minor, { net: rdD.net_minor, want: sum(night), min: lcD.minutes_actual, nightMin, labour: rdD.labour_minor, cost: lcD.actual_minor });

await clock('');
done('midnight flows');
