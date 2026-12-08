// Round-trip timings of the register's hot operations (median of 20) on a
// scratch database that already has a menu (run after flows.mjs or shots.mjs).
//   node timing.mjs <app dir> <port>
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [appDir, portArg] = process.argv.slice(2);
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port: Number(portArg || 3244), app: appDir });
const med = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
const outlet = (await api.op('outlets.list', {}, { as: 'owner' }))[0].id;
const st = await api.op('register.state', { outlet }, { as: 'owner' });
const item = st.menu.items.find((x) => !x.required);
const durs = { open: [], add: [], fire: [], pay: [], state: [] };
const lap = async (k, fn) => {
  const s0 = Date.now();
  const out = await fn();
  durs[k].push(Date.now() - s0);
  return out;
};
for (let i = 0; i < 20; i++) {
  const c = await lap('open', () => api.op('checks.open', { outlet, mode: 'counter' }, { as: 'owner' }));
  const c2 = await lap('add', () => api.op('checks.add-lines', { check: c.id, lines: [{ item: item.id, qty: 2 }], expected_version: c.version }, { as: 'owner' }));
  await lap('fire', () => api.op('checks.fire', { check: c.id, expected_version: c2.version }, { as: 'owner' }));
  await lap('pay', () => api.op('checks.pay', { check: c.id, payments: [{ tender: 'card' }] }, { as: 'owner' }));
  await lap('state', () => api.op('register.state', { outlet }, { as: 'owner' }));
}
console.log(Object.fromEntries(Object.entries(durs).map(([k, v]) => [k, med(v) + ' ms'])));
