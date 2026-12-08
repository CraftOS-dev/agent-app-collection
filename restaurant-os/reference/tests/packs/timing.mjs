// Round trips of the register paths the packs touch (register.state and a
// re-priced check with an automatic service charge): medians on a local server.
//   node timing.mjs <app dir> <port>
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const [appDir, portArg] = process.argv.slice(2);
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port: Number(portArg || 3253), app: appDir });
const O = { as: 'owner' };
const s = await api.setup();
const outlet = s.outlet.id;
const mx = (await api.op('outlets.add', { name: 'Polanco', country: 'MX', taxes: [{ class: 'food', name: 'IVA', label: 'IVA 16%', rate_bp: 1600, mode: 'all' }] }, O)).id;
for (const o of [outlet, mx]) await api.op('outlets.update', { outlet: o, service_charge: { rate_bp: 1000, applies: 'always', party_min: 6, taxable: false, label: 'Service charge' } }, O);
const cat = await api.op('categories.add', { name: 'Mains' }, O);
const item = await api.op('items.add', { name: 'Nasi lemak', category: cat.id, price: '21.90', outlet_prices: JSON.stringify({ [mx]: { default: '120.00' } }), tax_class: 'food' }, O);
await api.op('menus.add', { outlet, name: 'All day' }, O);
await api.op('menus.add', { outlet: mx, name: 'Todo el dia' }, O);
const med = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
async function time(label, f, n = 25) {
  const xs = [];
  for (let i = 0; i < n; i++) {
    const t0 = performance.now();
    await f();
    xs.push(performance.now() - t0);
  }
  console.log(label.padEnd(52) + ' median ' + med(xs).toFixed(1) + ' ms');
}
for (const [name, o] of [['Malaysia (service allowed)', outlet], ['Mexico (service refused)', mx]]) {
  await time('register.state, ' + name, () => api.op('register.state', { outlet: o }, O));
  let chk = await api.op('checks.open', { outlet: o, mode: 'counter', lines: [{ item: item.id, qty: 1 }] }, O);
  await time('checks.add-lines, ' + name, async () => {
    chk = await api.op('checks.add-lines', { check: chk.id, lines: [{ item: item.id, qty: 1 }], expected_version: chk.version }, O);
  });
}
