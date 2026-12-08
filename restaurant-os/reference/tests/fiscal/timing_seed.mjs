// SCRATCH ONLY: a fresh outlet with one dish, for timing.mjs (before/after comparisons).
//   node timing_seed.mjs <app dir> <port>
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const [appDir, portArg] = process.argv.slice(2);
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port: Number(portArg), app: appDir });
const O = { as: 'owner' };
const s = await api.setup();
const cat = await api.op('categories.add', { name: 'Mains' }, O);
await api.op('items.add', { name: 'Nasi lemak', category: cat.id, price: '21.90', tax_class: 'food' }, O);
await api.op('menus.add', { outlet: s.outlet.id, name: 'All day' }, O);
console.log('seeded');
