// Kitchen tests: the shared setup. A Malaysian outlet, a menu with four
// stations (Kitchen, Grill, Fry, Bar), prep times, allergens and a set meal
// whose parts route to their own stations; tables; a register with the
// owner switched in; kitchen, expo and board screens.
//
//   node <test>.mjs <app dir> <port>
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const APP_DIR = process.argv[2] ?? 'C:/Users/zfoong/AppData/Local/Temp/claude/c--Users-zfoong-Desktop-agent-code-git-living-ui-marketplace/0785e98b-ce8d-485e-8078-009e8b26417f/scratchpad/ros/kitchen/app';
export const PORT = Number(process.argv[3] ?? 3245);

export async function api() {
  const { client } = await import(pathToFileURL(join(APP_DIR, 'tools', 'dev', 'api.mjs')).href);
  return client({ port: PORT, app: APP_DIR });
}

/** First run: setup, and the owner's 4-digit device PIN. */
export async function setup(a) {
  const st = await a.op('setup.status', {}, { as: 'anon' });
  if (!st.needed) throw new Error('the scratch database is not empty: reset it first');
  const r = await a.setup();
  return { outlet: r.outlet.id, ownerStaff: r.staff.id, ownerPin: r.staff.pin_once };
}

/** The test menu through the menu module's own operations. Answers ids by name. */
export async function seedMenu(a, outlet) {
  const o = { as: 'owner' };
  const st = await a.op('stations.list', { outlet }, o);
  const list = st.stations;
  const kitchen = list.find((s) => s.kind === 'prep');
  const bar = list.find((s) => s.kind === 'bar');
  const grill = await a.op('stations.add', { outlet, name: 'Grill', kind: 'prep' }, o);
  const fry = await a.op('stations.add', { outlet, name: 'Fry', kind: 'prep' }, o);
  const S = { kitchen: kitchen.id, bar: bar.id, grill: grill.id ?? grill.station?.id, fry: fry.id ?? fry.station?.id };
  const cat = {};
  for (const [name, station, course] of [
    ['Starters', S.kitchen, 'starters'],
    ['Mains', S.grill, 'mains'],
    ['Sides', S.fry, 'mains'],
    ['Desserts', S.kitchen, 'desserts'],
    ['Drinks', S.bar, 'drinks'],
  ]) cat[name] = (await a.op('categories.add', { name, station, course }, o)).id;
  const doneness = await a.op('modifiers.add-group', { name: 'Doneness', min: 1, max: 1, options: [{ name: 'Rare', price: '0' }, { name: 'Medium rare', price: '0', kitchen_label: 'MED RARE' }, { name: 'Well done', price: '0', kitchen_label: 'WELL' }] }, o);
  const extras = await a.op('modifiers.add-group', { name: 'Extras', min: 0, max: 3, options: [{ name: 'Cheese', price: '1.50', kitchen_label: '+ CHEESE' }, { name: 'Bacon', price: '2.50', kitchen_label: '+ BACON' }, { name: 'No onion', price: '0', kitchen_label: 'NO ONION' }] }, o);
  const options = {};
  for (const g of [doneness, extras]) for (const x of g.group.options) options[x.name] = x.id;
  const items = {};
  const add = async (name, category, price, extra = {}) => {
    items[name] = (await a.op('items.add', { name, category, price, status: 'live', ...extra }, o)).id;
  };
  await add('Tomato soup', cat.Starters, '12.90', { prep_min: 6, allergens: ['celery', 'milk'] });
  await add('Chicken satay', cat.Starters, '15.90', { prep_min: 10, allergens: ['peanuts', 'soy'], kitchen_name: 'SATAY' });
  await add('Ribeye', cat.Mains, '68.90', { prep_min: 22, modifier_groups: [doneness.id, extras.id] });
  await add('Burger', cat.Mains, '32.90', { prep_min: 14, modifier_groups: [doneness.id, extras.id], allergens: ['gluten', 'milk', 'sesame'] });
  await add('Grilled fish', cat.Mains, '38.90', { prep_min: 12, allergens: ['fish'] });
  await add('Fries', cat.Sides, '9.90', { prep_min: 5, kitchen_name: 'FRIES' });
  await add('Onion rings', cat.Sides, '11.90', { prep_min: 6, allergens: ['gluten'] });
  await add('Side salad', cat.Starters, '8.90', { prep_min: 3, allergens: ['mustard'] });
  await add('Cheesecake', cat.Desserts, '16.90', { prep_min: 2, allergens: ['milk', 'eggs', 'gluten'] });
  await add('Iced tea', cat.Drinks, '6.50', { prep_min: 1 });
  await add('Beer', cat.Drinks, '18.00', { prep_min: 1, allergens: ['gluten'] });
  // A set meal: the burger at the grill, its side at the fryer or the kitchen, its drink at the bar.
  const side = await a.op('modifiers.add-group', { name: 'Set side', min: 1, max: 1, options: [{ name: 'Fries', price: '0', item: items.Fries }, { name: 'Side salad', price: '0', item: items['Side salad'] }] }, o);
  const drink = await a.op('modifiers.add-group', { name: 'Set drink', min: 1, max: 1, options: [{ name: 'Iced tea', price: '0', item: items['Iced tea'] }, { name: 'Beer', price: '4.00', item: items.Beer }] }, o);
  for (const g of [side, drink]) for (const x of g.group.options) options['set:' + x.name] = x.id;
  await add('Burger set', cat.Mains, '39.90', { prep_min: 14, modifier_groups: [doneness.id, side.id, drink.id], allergens: ['gluten', 'milk'] });
  const groups = { doneness: doneness.id, extras: extras.id, side: side.id, drink: drink.id };
  const tb = await a.op('test.kitchen-tables', { outlet }, o);
  return { items, options, groups, tables: tb.tables, stations: S };
}

/** A register with a person in (the owner by PIN), and the kitchen screens. */
export async function devices(a, base, seed) {
  await a.device('register');
  const u = await a.unlock('register', base.ownerStaff, base.ownerPin);
  if (u.status !== 200) throw new Error('unlock failed ' + JSON.stringify(u.body));
  await a.device('kitchen', { key: 'grill', station: seed.stations.grill });
  await a.device('kitchen', { key: 'fry', station: seed.stations.fry });
  await a.device('expo');
  await a.device('board');
}

/** Open a check on the register and send it: answers the check view. */
export async function order(a, o) {
  const as = o.as ?? 'device:register';
  const c = await a.op('checks.open', { mode: o.mode ?? 'dine_in', table: o.table, covers: o.covers ?? (o.table ? 2 : undefined), name: o.name, note: o.note, lines: o.lines }, { as });
  if (o.fire === false) return c;
  const f = await a.op('checks.fire', { check: c.id, expected_version: c.version }, { as });
  return f;
}

export const line = (item, extra = {}) => ({ item, qty: 1, ...extra });
