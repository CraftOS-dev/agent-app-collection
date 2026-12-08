// The test menu, made through the menu module's own operations (stations,
// categories, modifier groups, items, an all-day menu), and the tables
// (a scratch op until the floor builder lands). Answers ids by name.
export async function seedMenu(api, outlet) {
  const o = { as: 'owner' };
  const st = await api.op('stations.list', { outlet }, o);
  const list = st.stations ?? st;
  const kitchen = list.find((s) => s.kind === 'prep') ?? (await api.op('stations.add', { outlet, name: 'Kitchen', kind: 'prep' }, o));
  const bar = list.find((s) => s.kind === 'bar') ?? (await api.op('stations.add', { outlet, name: 'Bar', kind: 'bar' }, o));
  const cat = {};
  for (const [name, station, course] of [
    ['Starters', kitchen.id, 'starters'],
    ['Mains', kitchen.id, 'mains'],
    ['Desserts', kitchen.id, 'desserts'],
    ['Drinks', bar.id, 'drinks'],
  ]) cat[name] = (await api.op('categories.add', { name, station, course }, o)).id;
  const doneness = await api.op('modifiers.add-group', { name: 'Doneness', min: 1, max: 1, options: [{ name: 'Rare', price: '0' }, { name: 'Medium', price: '0' }, { name: 'Well done', price: '0' }] }, o);
  const extras = await api.op('modifiers.add-group', { name: 'Extras', min: 0, max: 3, options: [{ name: 'Cheese', price: '1.50' }, { name: 'Bacon', price: '2.50' }] }, o);
  const options = {};
  for (const g of [doneness, extras]) for (const x of g.group.options) options[x.name] = x.id;
  const cls = (code) => code;
  const items = {};
  const add = async (name, category, price, extra = {}) => {
    items[name] = (await api.op('items.add', { name, category, price, ...extra }, o)).id;
  };
  await add('Tomato soup', cat.Starters, '12.90', { prep_min: 6, tax_class: cls('food') });
  await add('Satay', cat.Starters, '15.90', { prep_min: 10, allergens: ['peanuts'], tax_class: cls('food') });
  await add('Ribeye', cat.Mains, '68.90', { prep_min: 22, modifier_groups: [doneness.id, extras.id], tax_class: cls('food') });
  await add('Burger', cat.Mains, '32.90', { prep_min: 14, modifier_groups: [doneness.id, extras.id], tax_class: cls('food') });
  await add('Nasi lemak', cat.Mains, '21.90', { prep_min: 8, tax_class: cls('food') });
  await add('Cheesecake', cat.Desserts, '16.90', { prep_min: 2, tax_class: cls('food') });
  await add('Iced tea', cat.Drinks, '6.50', { prep_min: 1, tax_class: cls('drink') });
  await add('Beer', cat.Drinks, '18.00', { prep_min: 1, tax_class: cls('alcohol') });
  await api.op('menus.add', { outlet, name: 'All day' }, o);
  const tb = await api.op('test.tables', { outlet }, o);
  return { items, options, groups: { doneness: doneness.id, extras: extras.id }, tables: tb.tables, stations: { kitchen: kitchen.id, bar: bar.id } };
}
