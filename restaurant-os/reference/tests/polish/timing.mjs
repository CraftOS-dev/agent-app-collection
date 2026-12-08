// Busy-day timings (fix 2) on a seeded demo database (tools/dev/seed_demo.mjs --state <file>):
// server time (Server-Timing) and round trip of the register's hot path on the first outlet, a
// cashier switched in on the front register: a table check (open with lines, fire, pay by card
// with a tip) and a counter check (open, pay: it goes to the kitchen on pay); then tip runs.
// Targets: checks.pay under 80 ms (server median) on a busy day; a week's tip run under 1 s and
// 60 days of weekly runs under 3 s.
//   node timing.mjs <app dir> <port> <seed state file> [n=20]
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [appDir, portArg, stateFile, nArg] = process.argv.slice(2);
const N = Number(nArg || 20);
const st = JSON.parse(readFileSync(stateFile, 'utf8'));
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port: Number(portArg), app: appDir, owner: st.owner.email, password: st.owner.password });
const O = st.outlets[0];
const R1 = { device: O.devices.R1.token };
const [, cashier] = Object.entries(st.staff).find(([, s]) => s.role === 'cashier' && s.outlet === 'A');
const un = await api.call('devices.unlock', { staff: cashier.id, pin: cashier.pin }, { as: R1 });
if (un.status !== 200) throw new Error('unlock: ' + JSON.stringify(un.body));
R1.session = un.body.session_token;
const rs = await api.op('register.state', { outlet: O.id }, { as: R1 });
const items = rs.menu.items.filter((x) => !x.required && x.available !== false).slice(0, 12);
const tables = (rs.tables || []).filter((x) => !x.check);
const med = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
const p90 = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length * 0.9)];
const T = {};
async function timed(k, name, params) {
  const s0 = Date.now();
  const r = await api.call(name, params, { as: R1 });
  const rt = Date.now() - s0;
  const sv = Number(((r.headers.get('server-timing') || '').match(/dur=(\d+)/) || [])[1] || NaN);
  (T[k] = T[k] || { rt: [], sv: [] }).rt.push(rt);
  T[k].sv.push(sv);
  if (r.status >= 400) throw new Error(name + ' ' + r.status + ' ' + JSON.stringify(r.body).slice(0, 300));
  return r.body;
}
// A drawer for the cash payments of the run.
if (!(await api.op('shifts.current', { outlet: O.id }, { as: R1 })).shift) await api.op('shifts.open', { outlet: O.id, float_minor: 50000 }, { as: R1 });
for (let i = 0; i < N; i++) {
  const lines = [0, 1, 2].map((j) => ({ item: items[(i * 3 + j) % items.length].id, qty: 1 + (j % 2) }));
  const tb = tables[i % Math.max(1, tables.length)];
  const c = await timed('checks.open', 'checks.open', { outlet: O.id, mode: 'dine_in', table: tb ? tb.id : undefined, covers: 2, lines, another: true });
  await timed('checks.fire', 'checks.fire', { check: c.id });
  await timed('checks.pay (table, card and tip)', 'checks.pay', { check: c.id, payments: [{ tender: 'card', tip_minor: 500, ref: 'AUTH 1' }] });
  const k = await timed('checks.open', 'checks.open', { outlet: O.id, mode: 'counter', lines });
  await timed('checks.pay (counter: sends on pay)', 'checks.pay', { check: k.id, payments: [{ tender: i % 3 === 0 ? 'cash' : 'card', tendered_minor: i % 3 === 0 ? 100000 : undefined }] });
}
for (const [k, v] of Object.entries(T)) console.log(k.padEnd(36), 'server median', String(med(v.sv)).padStart(4), 'ms  p90', String(p90(v.sv)).padStart(4), 'ms  round trip median', String(med(v.rt)).padStart(4), 'ms');

// Tip runs: a week, 31 days, and every week of the history.
const OW = { as: 'owner' };
const pools = await api.op('tips.pools', { outlet: O.id }, OW);
const pool = (pools.pools || pools)[0];
if (pool) {
  const today = (await api.op('days.current', { outlet: O.id }, OW)).day;
  const day = (n) => new Date(Date.parse(today + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
  const time = async (label, name, params) => {
    const s0 = Date.now();
    const r = await api.call(name, params, OW);
    console.log(label.padEnd(36), String(Date.now() - s0).padStart(6), 'ms', r.status >= 400 ? r.status + ' ' + JSON.stringify(r.body).slice(0, 160) : 'total ' + r.body.total_minor);
  };
  await time('tips.preview a week', 'tips.preview', { pool: pool.id, from: day(-7), to: day(-1) });
  await time('tips.run a week', 'tips.run', { pool: pool.id, from: day(-14), to: day(-8) });
  await time('tips.preview 31 days', 'tips.preview', { pool: pool.id, from: day(-31), to: day(-1) });
  const days = (await api.op('days.list', { outlet: O.id, limit: 100 }, OW)).days || [];
  const first = days.map((d) => d.day).sort()[0] || day(-7);
  const weeks = Math.max(1, Math.floor((Date.parse(day(-1)) - Date.parse(first)) / (7 * 86400000)));
  const s0 = Date.now();
  for (let w = 0; w < weeks; w++) await api.call('tips.preview', { pool: pool.id, from: day(-7 * (w + 1)), to: day(-7 * w - 1) }, OW);
  console.log(('tips.preview every week (' + weeks + ')').padEnd(36), String(Date.now() - s0).padStart(6), 'ms');
}
