// A small restaurant for looking at screens: MY outlet (both styles), a server, a manager, a cook,
// six tables, two categories and six items (one with a required choice), a register, a kitchen
// screen and an order board, a few open checks. Writes the device tokens to <out>/devices.json.
//   node seed_ui.mjs <app dir> <port> <out dir>
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export async function seedUi(appDir, port, out) {
  const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
  const api = client({ port: Number(port), app: appDir });
  const O = { as: 'owner' };
  const s = await api.setup();
  const outlet = s.outlet.id;
  await api.op('outlets.update', { outlet, address: '12 Jalan Telawi' }, O);
  const roles = await api.op('roles.list', {}, O);
  const role = (code) => roles.find((r) => r.code === code).id;
  const ben = await api.op('staff.add', { name: 'Ben Tan', display_name: 'Ben', role: role('server'), pin: '4321', colour: 3 }, O);
  const maya = await api.op('staff.add', { name: 'Maya Ong', display_name: 'Maya', role: role('manager'), pin: '2468', colour: 9 }, O);
  await api.op('staff.add', { name: 'Kai Lee', display_name: 'Kai', role: role('cook'), pin: '1357', colour: 5 }, O);
  const main = (await api.op('areas.list', {}, O))[0];
  await api.op('floor.save', { area: main.id, expected_version: 0, edits: [1, 2, 3, 4, 5, 6].map((i) => ({ op: 'add', kind: 'table', label: 'T' + i, shape: i % 2 ? 'square' : 'round', seats: 4, x: 80 + ((i - 1) % 3) * 260, y: 80 + Math.floor((i - 1) / 3) * 240, w: 110, h: 110 })) }, O);
  const live = await api.op('floor.live', {}, O);
  const T = (label) => live.items.find((x) => x.label === label).id;
  const st = (await api.op('stations.list', { outlet }, O)).stations;
  const kitchen = st.find((x) => x.kind === 'prep');
  const bar = st.find((x) => x.kind === 'bar');
  await api.op('categories.add', { name: 'Mains', station: kitchen.id, course: 'mains' }, O);
  await api.op('categories.add', { name: 'Drinks', station: bar.id, course: 'drinks' }, O);
  const done = await api.op('modifiers.add-group', { name: 'Doneness', min: 1, max: 1, options: [{ name: 'Medium', price: '0' }, { name: 'Well done', price: '0' }] }, O);
  const item = {};
  for (const [name, cat, price, extra] of [
    ['Burger', 'Mains', '32.90', { allergens: ['gluten', 'milk', 'sesame'], prep_min: 12, modifier_groups: [done.group.id] }],
    ['Satay', 'Mains', '18.00', { allergens: ['peanuts'], prep_min: 10 }],
    ['Nasi lemak', 'Mains', '21.90', { allergens: ['eggs', 'fish', 'peanuts'], prep_min: 8 }],
    ['Iced tea', 'Drinks', '6.50', { prep_min: 1 }],
    ['Teh tarik', 'Drinks', '5.50', { allergens: ['milk'], prep_min: 2 }],
    ['Lime juice', 'Drinks', '7.00', { prep_min: 1 }],
  ])
    item[name] = (await api.op('items.add', { name, category: cat, price, ...extra }, O)).id;
  const reg = await api.device('register', { name: 'Front register' });
  const kit = await api.device('kitchen', { name: 'Kitchen screen', station: kitchen.id });
  const brd = await api.device('board', { name: 'Order board' });
  await api.unlock('register', ben.id, '4321');
  const R = { as: 'device:register' };
  await api.op('shifts.open', { float: { 5000: 2, 1000: 10 } }, R);
  const c1 = await api.op('checks.open', { table: T('T2'), covers: 2, lines: [{ item: item.Satay, seat: 1, course: 'mains' }, { item: item['Iced tea'], seat: 2 }] }, R);
  await api.op('checks.fire', { check: c1.id }, R);
  await api.op('checks.open', { table: T('T5'), covers: 4 }, R);
  const out1 = { outlet, staff: { ben: ben.id, maya: maya.id }, item, tables: Object.fromEntries(['T1', 'T2', 'T3', 'T4', 'T5', 'T6'].map((l) => [l, T(l)])), devices: { register: reg.token, kitchen: kit.token, board: brd.token }, token: s.token };
  if (out) {
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, 'devices.json'), JSON.stringify(out1, null, 2));
  }
  return { api, ...out1 };
}

if (process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('/seed_ui.mjs')) {
  const [appDir, port, out] = process.argv.slice(2);
  await seedUi(appDir, port, out);
  console.log('seeded');
}
