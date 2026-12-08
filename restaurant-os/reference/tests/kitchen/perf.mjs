// Server time of the kitchen's one reads on a busy service: 40 open orders
// (about 120 tickets) plus 13 from the busy seed; median of 20 calls each.
//   node perf.mjs <app dir> <port>   (on a reset database)
import { api as mkApi, setup, seedMenu, devices, line } from './common.mjs';
import { seedBusy } from './busy.mjs';
import { t, done } from './harness.mjs';

const a = await mkApi();
const base = await setup(a);
const seed = await seedMenu(a, base.outlet);
await devices(a, base, seed);
await seedBusy(a, seed);
const I = seed.items;
const O = seed.options;
const G = seed.groups;
for (let i = 0; i < 40; i++) {
  const c = await a.op('checks.open', { mode: i % 3 ? 'takeaway' : 'counter', lines: [line(I.Burger, { mods: [{ group: G.doneness, option: O.Rare }] }), line(I.Fries), line(I['Iced tea']), line(I['Burger set'], { mods: [{ group: G.doneness, option: O.Rare }, { group: G.side, option: O['set:Fries'] }, { group: G.drink, option: O['set:Beer'] }] })] }, { as: 'device:register' });
  await a.op('checks.fire', { check: c.id, expected_version: c.version }, { as: 'device:register' });
}
const timing = async (name, params, as) => {
  const xs = [];
  for (let i = 0; i < 20; i++) {
    const r = await a.raw(name, params, { 'X-RO-Device': a.devices.get(as).token, Origin: a.base });
    xs.push(Number(/dur=(\d+)/.exec(r.headers.get('server-timing') || '')?.[1] ?? 0));
  }
  xs.sort((x, y) => x - y);
  return xs[10];
};
const S = seed.stations;
const res = {
  'kitchen.board grill': await timing('kitchen.board', { station: S.grill }, 'grill'),
  'kitchen.board expo': await timing('kitchen.board', { view: 'expo' }, 'expo'),
  'board.orders': await timing('board.orders', {}, 'board'),
  'kitchen.overview': await timing('kitchen.overview', {}, 'expo'),
};
console.log(res);
for (const [k, v] of Object.entries(res)) t(k + ' under 150 ms', v < 150, v);
done('kitchen perf');
