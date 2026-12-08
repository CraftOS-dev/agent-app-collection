// Timing (BUILD_SPEC 14.3, home-reports): 90 days of about 400 sales a day at
// one outlet (and 150 a day at a second, London) seeded with the scratch-only
// test.rseed in the register's shapes, then home.today and every report
// measured over HTTP (round trip and the server's own op time).
//   node perf.mjs <app dir> <port> [--fresh]   (fresh: runs setup and seeds first)
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { t, done } from './harness.mjs';
import { seedMenu } from './menuseed.mjs';

const [appDir, portArg] = process.argv.slice(2);
const port = Number(portArg || 3246);
const fresh = process.argv.includes('--fresh');
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port, app: appDir });
const O = { as: 'owner' };

let outletA;
let outletB;
if (fresh) {
  const s = await api.setup();
  outletA = s.outlet.id;
  await api.op('outlets.update', { outlet: outletA, code: 'BGS' }, O);
  await seedMenu(api, outletA);
  const roles = await api.op('roles.list', {}, O);
  const roleId = (code) => roles.filter((r) => r.code === code)[0].id;
  for (const [n, d, role, pin] of [['Sam Lee', 'Sam', 'server', '2468'], ['Nur Aziz', 'Nur', 'server', '1357'], ['Raj Kumar', 'Raj', 'server', '8642'], ['Mia Tan', 'Mia', 'manager', '9753']]) await api.op('staff.add', { name: n, display_name: d, role: roleId(role), pin }, O);
  await api.device('register', { name: 'Register 1' });
  const b = await api.op('outlets.add', { name: 'Soho', code: 'SOHO', country: 'GB' }, O);
  outletB = b.id;
  const t0 = Date.now();
  let n = 0;
  for (let from = 90; from >= 0; from -= 15) {
    const to = Math.max(0, from - 14);
    const r = await api.op('test.rseed', { outlet: outletA, from_ago: from, to_ago: to, per_day: 400, seed: 11 }, O);
    n += r.sales;
  }
  for (let from = 90; from >= 0; from -= 30) {
    const to = Math.max(0, from - 29);
    n += (await api.op('test.rseed', { outlet: outletB, from_ago: from, to_ago: to, per_day: 150, seed: 5 }, O)).sales;
  }
  console.log('seeded ' + n + ' sales in ' + Math.round((Date.now() - t0) / 1000) + ' s');
} else {
  const list = await api.op('outlets.list', {}, O);
  outletA = list[0].id;
  outletB = list[1] ? list[1].id : '';
}

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};
const p95 = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * 0.95))];
};
async function time(name, params, n = 15) {
  const rt = [];
  const sv = [];
  const hdr = { 'X-A2App-Token': (await import('node:fs')).readFileSync(join(appDir, '.agent-token'), 'utf8').trim(), 'X-A2App-Agent': 'perf' };
  await api.raw(name, params, hdr); // warm (and caches closed days the first time)
  for (let i = 0; i < n; i++) {
    const a = performance.now();
    const r = await api.raw(name, params, hdr);
    rt.push(performance.now() - a);
    const st = r.headers.get('server-timing') || '';
    const m = /dur=([\d.]+)/.exec(st);
    if (m) sv.push(Number(m[1]));
    if (r.status !== 200) throw new Error(name + ' ' + r.status + ' ' + JSON.stringify(r.body).slice(0, 200));
  }
  return { rt: Math.round(median(rt)), rt95: Math.round(p95(rt)), sv: sv.length ? Math.round(median(sv)) : null };
}

// The first read of closed days works out their facts once (lib_reports.cacheDay); time it, then the steady state.
const dayA = (await api.op('outlets.get', { outlet: outletA }, O)).today;
const from90a = new Date(Date.parse(dayA + 'T12:00:00Z') - 90 * 86400000).toISOString().slice(0, 10);
let c0 = performance.now();
await api.op('home.today', { outlet: outletA }, O);
console.log('first home.today (caches the last 28 days): ' + Math.round(performance.now() - c0) + ' ms');
c0 = performance.now();
await api.op('reports.sales', { outlet: outletA, from: from90a, to: dayA, by: 'mode' }, O);
console.log('first 90-day report (caches the rest): ' + Math.round(performance.now() - c0) + ' ms');
const count = await api.op('reports.sales', { outlet: outletA, period: 'this_month', by: 'mode' }, O);
const h = await time('home.today', { outlet: outletA }, 25);
console.log('home.today (A, 400 a day):', h);
t('home.today under 150 ms with 90 days of about 400 sales a day (median round trip ' + h.rt + ' ms, server ' + h.sv + ' ms, p95 ' + h.rt95 + ' ms)', h.rt < 150, h);
const hb = await time('home.today', { outlet: outletB }, 15);
console.log('home.today (B):', hb);
const day0 = (await api.op('home.today', { outlet: outletA }, O)).day;
const from90 = new Date(Date.parse(day0 + 'T12:00:00Z') - 90 * 86400000).toISOString().slice(0, 10);
console.log('sales this month at A: ' + count.totals.checks);
const rows = [];
for (const by of ['hour', 'day', 'category', 'item', 'staff', 'mode', 'tender']) {
  rows.push(['reports.sales month by ' + by, await time('reports.sales', { outlet: outletA, period: 'this_month', by, compare: true }, 7)]);
  rows.push(['reports.sales 90 days by ' + by, await time('reports.sales', { outlet: outletA, from: from90, to: day0, by }, 5)]);
}
for (const name of ['reports.exceptions', 'reports.tax', 'reports.z-history', 'reports.kitchen']) {
  rows.push([name + ' month', await time(name, { outlet: outletA, period: 'this_month', compare: true }, 7)]);
  rows.push([name + ' 90 days', await time(name, { outlet: outletA, from: from90, to: day0 }, 5)]);
}
rows.push(['reports.day', await time('reports.day', { outlet: outletA }, 15)]);
for (const [n, r] of rows) console.log(n.padEnd(40) + ' median ' + String(r.rt).padStart(4) + ' ms  p95 ' + String(r.rt95).padStart(4) + ' ms  server ' + r.sv + ' ms');
t('every report over a month answers under 400 ms', rows.filter(([n]) => n.indexOf('month') >= 0 || n === 'reports.day').every(([, r]) => r.rt < 400), rows.filter(([, r]) => r.rt >= 400));
t('every report over 90 days answers under 1.5 s', rows.every(([, r]) => r.rt < 1500), rows.filter(([, r]) => r.rt >= 1500));
done('home and reports timing');
