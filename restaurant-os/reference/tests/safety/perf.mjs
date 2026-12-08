// Safety builder: read times with a big menu (node perf.mjs <app dir> <port>, after sweep or setup).
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const app = process.argv[2];
const port = Number(process.argv[3]);
const { client } = await import(pathToFileURL(join(app, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port, app });
const O = { as: 'owner' };
const codes = ['celery', 'gluten', 'eggs', 'fish', 'milk', 'mustard', 'peanuts', 'sesame', 'soy', 'sulphites'];
const items = [];
for (let i = 0; i < 40; i++) items.push(await api.op('stock-edit.add', { name: 'Ingredient ' + i, count_unit: 'kg', allergens: JSON.stringify([codes[i % codes.length]]) }, O));
for (let i = 0; i < 6; i++) await api.op('temps.point-save', { name: 'Fridge ' + i, kind: 'fridge', max: 5 }, O);
const pts = (await api.op('temps.points', {}, O)).points;
for (let i = 0; i < 200; i++) {
  const it = await api.op('items.add', { name: 'Dish ' + i, category: 'Cat ' + (i % 12), price: '10.00' }, O);
  const lines = [0, 1, 2, 3, 4].map((k) => ({ stock_item: items[(i + k * 7) % 40].id, qty: 0.05, unit: 'kg' }));
  await api.op('recipes.save', { item: it.id, lines: JSON.stringify(lines) }, O);
}
for (let i = 0; i < 300; i++) await api.op('temps.log', { point: pts[i % pts.length].id, value: 3 }, O);
const time = async (name, p) => {
  const ms = [];
  for (let i = 0; i < 7; i++) {
    const r = await api.raw(name, p, { authorization: api.tokens.get('owner@restaurant.test'), Origin: api.base });
    ms.push(Number(/dur=(\d+)/.exec(r.headers.get('server-timing') || '')?.[1] ?? -1));
  }
  ms.sort((a, b) => a - b);
  console.log(name.padEnd(20), 'median', ms[3], 'ms', 'max', ms[6]);
};
await time('allergens.matrix', {});
await time('safety.today', {});
await time('temps.points', {});
await time('temps.logs', {});
await time('safety.records', {});
await time('labels.shelf-lives', {});
