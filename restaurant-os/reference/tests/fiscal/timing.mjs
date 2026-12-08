// Medians of register round trips with the fiscal gate (Server-Timing op;dur): checks.open, checks.pay,
// register.state at the setup outlet, and at a German outlet signing on the mock TSE when given.
//   node timing.mjs <app dir> <port> [outlet]
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const [appDir, portArg, outletArg] = process.argv.slice(2);
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port: Number(portArg), app: appDir });
const O = { as: 'owner' };
const outs = await api.op('outlets.list', {}, O);
const outlet = outletArg || outs[0].id;
const grid = await api.op('menu.grid', { outlet }, O);
const item = (grid.items || grid.categories.flatMap((c) => c.items))[0].id;
const base = 'http://127.0.0.1:' + portArg;
const token = (await api.op('app.shell', {}, O)) && api.tokens.get('owner@restaurant.test');
const time = async (name, params, method) => {
  const res = await fetch(base + '/api/ops/' + name.replace('.', '/') + (method === 'GET' ? '?' + new URLSearchParams(params) : ''), { method, headers: { Authorization: token, 'content-type': 'application/json', Origin: base }, body: method === 'GET' ? undefined : JSON.stringify(params) });
  const st = res.headers.get('server-timing') || '';
  const body = await res.json();
  return { ms: Number((/dur=([\d.]+)/.exec(st) || [])[1] || NaN), body };
};
const med = (a) => a.sort((x, y) => x - y)[Math.floor(a.length / 2)];
const o = [], p = [], s = [];
for (let i = 0; i < 15; i++) {
  const a = await time('checks.open', { outlet, mode: 'counter', lines: [{ item, qty: 1 }] }, 'POST');
  o.push(a.ms);
  const b = await time('checks.pay', { check: a.body.id, payments: [{ tender: 'card', amount_minor: a.body.totals.total_minor, ref: 't' }], expected_version: a.body.version }, 'POST');
  p.push(b.ms);
  s.push((await time('register.state', { outlet }, 'GET')).ms);
}
console.log('checks.open ' + med(o) + ' ms, checks.pay ' + med(p) + ' ms, register.state ' + med(s) + ' ms (medians of 15)');
