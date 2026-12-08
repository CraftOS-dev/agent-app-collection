// A busy evening for screenshots and live tests: two areas, 26 tables and
// bar seats, four sections with their servers, and checks in every state.
//   node seed.mjs <app dir> <port>   (on a freshly reset database)
//   import { seed } from './seed.mjs'
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export async function seed(appDir, port) {
  const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
  const api = client({ port, app: appDir });
  // With the register's real operations (no scratch stub) lines need real menu items, and nothing is backdated.
  const ops = new Set(JSON.parse(readFileSync(join(appDir, 'tools', 'operations.catalog.json'), 'utf8')).operations.map((o) => o.name));
  const stub = ops.has('checks.stub-ready');
  const s = await api.setup();
  const outlet = s.outlet.id;
  const roles = await api.op('roles.list', {}, { as: 'owner' });
  const role = (code) => roles.find((r) => r.code === code).id;
  const staff = {};
  for (const [name, short, code, colour, pin] of [
    ['Ben Tan', 'Ben', 'server', 3, '4321'],
    ['Cara Lim', 'Cara', 'server', 9, '4322'],
    ['Dana Wong', 'Dana', 'server', 5, '4323'],
    ['Eli Musa', 'Eli', 'bartender', 8, '4324'],
    ['Hana Ali', 'Hana', 'host', 11, '4325'],
  ])
    staff[short] = await api.op('staff.add', { name, display_name: short, role: role(code), colour, pin }, { as: 'owner' });
  await api.op('outlets.update', { outlet, address: '12 Jalan Telawi, Bangsar' }, { as: 'owner' });

  const main = (await api.op('areas.list', {}, { as: 'owner' }))[0];
  const L = [];
  const add = (o) => L.push(Object.assign({ op: 'add' }, o));
  add({ kind: 'zone', label: 'Window', x: 60, y: 50, w: 800, h: 210 });
  add({ kind: 'wall', x: 1300, y: 0, w: 14, h: 600 });
  add({ kind: 'door', x: 1314, y: 600, w: 90, h: 90 });
  add({ kind: 'label', label: 'Kitchen', x: 1360, y: 250, w: 200, h: 50 });
  add({ kind: 'wall', x: 640, y: 860, w: 600, h: 50 });
  add({ kind: 'label', label: 'Bar', x: 860, y: 920, w: 160, h: 50 });
  add({ kind: 'door', x: 1500, y: 910, w: 90, h: 90, rotation: 270 });
  [100, 290, 480, 670].forEach((x, i) => add({ kind: 'table', label: 'T' + (i + 1), shape: 'round', seats: 2, x, y: 110, w: 80, h: 80, availability: 'walk_in' }));
  [0, 1].forEach((r) => [120, 360, 600].forEach((x, i) => add({ kind: 'table', label: 'T' + (5 + r * 3 + i), shape: 'square', seats: 4, x, y: 360 + r * 200, w: 100, h: 100 })));
  add({ kind: 'table', label: 'T11', shape: 'rect', seats: 6, x: 860, y: 360, w: 190, h: 100, combinable: true });
  add({ kind: 'table', label: 'T12', shape: 'rect', seats: 6, x: 860, y: 560, w: 190, h: 100, combinable: true });
  add({ kind: 'table', label: 'T13', shape: 'booth', seats: 4, x: 1110, y: 360, w: 140, h: 130 });
  add({ kind: 'table', label: 'T14', shape: 'booth', seats: 4, x: 1110, y: 540, w: 140, h: 130 });
  add({ kind: 'table', label: 'T15', shape: 'round', seats: 8, x: 120, y: 780, w: 160, h: 160 });
  [0, 1, 2, 3, 4, 5].forEach((i) => add({ kind: 'bar_seat', label: 'B' + (i + 1), shape: 'round', seats: 1, x: 670 + i * 95, y: 790, w: 54, h: 54 }));
  await api.op('floor.save', { area: main.id, expected_version: 0, edits: L }, { as: 'owner' });
  const patio = await api.op('areas.add', { name: 'Patio', width: 1200, height: 800 }, { as: 'owner' });
  const P = [{ op: 'add', kind: 'zone', label: 'Garden', x: 40, y: 40, w: 1120, h: 720 }];
  [0, 1].forEach((r) => [0, 1, 2].forEach((c) => P.push({ op: 'add', kind: 'table', label: 'P' + (r * 3 + c + 1), shape: c === 1 ? 'square' : 'round', seats: 4, x: 160 + c * 340, y: 160 + r * 320, w: 100, h: 100 })));
  await api.op('floor.save', { area: patio.id, expected_version: 0, edits: P }, { as: 'owner' });

  const live = await api.op('floor.live', {}, { as: 'owner' });
  const T = (label) => live.items.find((x) => x.label === label).id;
  await api.op('sections.add', { name: 'Window', tables: ['T1', 'T2', 'T3', 'T4'], staff: staff.Ben.id }, { as: 'owner' });
  await api.op('sections.add', { name: 'Centre', tables: ['T5', 'T6', 'T7', 'T8', 'T9', 'T10'], staff: staff.Cara.id }, { as: 'owner' });
  await api.op('sections.add', { name: 'Back', tables: ['T11', 'T12', 'T13', 'T14', 'T15'], staff: staff.Dana.id }, { as: 'owner' });
  await api.op('sections.add', { name: 'Bar', tables: ['B1', 'B2', 'B3', 'B4', 'B5', 'B6'], staff: staff.Eli.id }, { as: 'owner' });

  const menu = {};
  if (!stub) {
    for (const [cat, course, name, price] of [
      ['Drinks', 'drinks', 'Teh tarik', '6.50'],
      ['Starters', 'starters', 'Satay', '18.00'],
      ['Mains', 'mains', 'Nasi lemak', '22.00'],
      ['Desserts', 'desserts', 'Cendol', '9.00'],
    ]) {
      await api.op('categories.add', { name: cat, course }, { as: 'owner' });
      menu[course] = (await api.op('items.add', { name, category: cat, prices: { default: price }, course, status: 'live' }, { as: 'owner' })).id;
    }
  }
  const open = async (label, covers, ago, who, lines, fire, extra = {}) => {
    const c = await api.op('checks.open', { table: T(label), covers, ...(stub ? { opened_ago: ago } : {}), ...extra }, { as: 'owner' });
    await api.op('checks.transfer', { check: c.id, to_staff: staff[who].id }, { as: 'owner' });
    if (lines.length > 0) await api.op('checks.add-lines', { check: c.id, lines: stub ? lines : lines.map((l) => ({ item: menu[l.course], qty: l.qty })) }, { as: 'owner' });
    for (const course of fire) await api.op('checks.fire', { check: c.id, course }, { as: 'owner' });
    return c;
  };
  const drinks = (n) => ({ name: 'Teh tarik', qty: n, unit_minor: 650, course: 'drinks' });
  const starters = (n) => ({ name: 'Satay', qty: n, unit_minor: 1800, course: 'starters' });
  const mains = (n) => ({ name: 'Nasi lemak', qty: n, unit_minor: 2200, course: 'mains' });
  const desserts = (n) => ({ name: 'Cendol', qty: n, unit_minor: 900, course: 'desserts' });
  await open('T1', 2, 6, 'Ben', [], []);
  await open('T2', 2, 38, 'Ben', [drinks(2), mains(2)], ['drinks']);
  const t3 = await open('T3', 2, 71, 'Ben', [drinks(2), starters(1), mains(2)], ['drinks', 'starters', 'mains']);
  await api.op('checks.print', { check: t3.id }, { as: 'owner' });
  await api.op('tables.status', { table: 'T5', status: 'dirty' }, { as: 'owner' });
  const t6 = await open('T6', 4, 24, 'Cara', [drinks(4), starters(2), mains(4)], ['drinks', 'starters']);
  if (stub) await api.op('checks.stub-ready', { check: t6.id }, { as: 'owner' });
  await api.op('tables.status', { table: 'T7', status: 'blocked', note: 'Birthday set-up at 8' }, { as: 'owner' });
  await open('T8', 3, 15, 'Cara', [drinks(3)], []);
  await open('T11', 6, 52, 'Dana', [drinks(6), starters(3), mains(6), desserts(6)], ['drinks', 'starters']);
  await open('T12', 4, 33, 'Dana', [drinks(4), mains(4)], ['drinks']);
  await open('T12', 2, 9, 'Dana', [drinks(2)], [], { another: true });
  await open('T15', 8, 64, 'Dana', [drinks(8), starters(4), mains(8), desserts(8)], ['drinks', 'starters', 'mains']);
  await open('B2', 1, 22, 'Eli', [drinks(2)], ['drinks']);
  await open('B3', 1, 47, 'Eli', [drinks(3)], ['drinks']);
  await open('P1', 4, 29, 'Cara', [drinks(4), mains(4)], ['drinks', 'mains']);
  return { api, outlet, staff, token: s.token, patio: patio.id, main: main.id, menu, stub };
}

if (process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('/seed.mjs')) {
  const [appDir, port] = process.argv.slice(2);
  const r = await seed(appDir, Number(port || 3259));
  console.log('seeded outlet ' + r.outlet);
}
