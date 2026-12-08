/**
 * menu.grid with a big menu (BUILD_SPEC 12): 300 live items in 20
 * categories, 40 modifier groups of 5 options, 3 groups on each item, a few
 * 86s and a price window. Measures the in-process time of lib_menu.grid
 * (median of 20) and the op's Server-Timing over HTTP, and lineSnapshot.
 * Run after flows.mjs or on a fresh set-up database.
 */
import { api, t, done } from './harness.mjs';

const status0 = await api.op('app.status', {}, { as: 'anon' });
if (status0.setup_needed) await api.setup();
const groups = [];
for (let g = 0; g < 40; g++) {
  const opts = [];
  for (let o = 0; o < 5; o++) opts.push({ name: `Opt ${g}.${o}`, price: (o * 0.5).toFixed(2) });
  const r = await api.op('modifiers.add-group', { name: `Perf group ${g}`, min: g % 4 === 0 ? 1 : 0, max: 2, options: opts }, { as: 'owner' });
  groups.push(r);
}
const rows = ['category,name,price,price_takeaway,modifier_groups,allergens,status'];
for (let i = 0; i < 300; i++) {
  const gs = [groups[i % 40].name, groups[(i + 7) % 40].name, groups[(i + 19) % 40].name].join('|');
  rows.push(`Perf cat ${i % 20},Perf item ${i},${(5 + (i % 30)).toFixed(2)},${(4 + (i % 30)).toFixed(2)},${gs},${i % 3 === 0 ? 'milk' : ''},live`);
}
const imp = await api.op('menu.import-csv', { csv: rows.join('\r\n') + '\r\n' }, { as: 'owner' });
t('300 items imported', imp.counts.add === 300, imp.counts);
const list = await api.op('items.list', { q: 'Perf item', limit: 1000 }, { as: 'owner' });
for (const it of list.items.slice(0, 5)) await api.op('eighty-six.set', { item: it.id, back: 'in_4h' }, { as: 'owner' });
await api.op('price-windows.add', { name: 'All day 10', pct: 10 }, { as: 'owner' });

const inproc = await api.op('menutest.timing', { runs: 20 }, { as: 'owner' });
console.log('lib_menu.grid in process:', JSON.stringify({ items: inproc.items, median_ms: inproc.median, max_ms: inproc.max }));
t('grid has every live item', inproc.items >= 300, inproc.items);
t('lib_menu.grid median under 100 ms with 300 items and 40 groups', inproc.median < 100, inproc);

const http = [];
let bytes = 0;
for (let i = 0; i < 15; i++) {
  const r = await api.raw('menu.grid', {}, { authorization: api.tokens.get('owner@restaurant.test'), Origin: api.base });
  const st = r.headers.get('server-timing') || '';
  http.push(Number((/dur=([\d.]+)/.exec(st) || [0, 0])[1]));
  bytes = JSON.stringify(r.body).length;
}
http.sort((a, b) => a - b);
console.log('menu.grid op Server-Timing ms:', JSON.stringify({ median: http[7], max: http[14], json_kb: Math.round(bytes / 1024) }));
t('menu.grid op median under 150 ms', http[7] < 150, http);

const it = list.items[10];
const lt = [];
for (let i = 0; i < 15; i++) {
  const r = await api.raw('menu.line', { item: it.id, mods: '[]' }, { authorization: api.tokens.get('owner@restaurant.test'), Origin: api.base });
  lt.push(Number((/dur=([\d.]+)/.exec(r.headers.get('server-timing') || '') || [0, 0])[1]));
}
lt.sort((a, b) => a - b);
console.log('menu.line op Server-Timing ms:', JSON.stringify({ median: lt[7], max: lt[14] }));
t('menu.line median under 50 ms', lt[7] < 50, lt);
done('perf');
