/**
 * A realistic menu for screenshots (a Malaysian outlet): categories routed
 * to the kitchen, bar and grill, items with prices by order type, modifier
 * groups (required size and sugar, add-ons, spice, a set drink), two menus
 * with hours, a happy hour, an 86, and a menu file your AI agent read into
 * drafts. Run on a set-up database: node tests/seed.mjs.
 */
import { api, upload } from './harness.mjs';

const status0 = await api.op('app.status', {}, { as: 'anon' });
if (status0.setup_needed) await api.setup();
const o = { as: 'owner' };
const st = await api.op('stations.list', {}, o);
const bar = st.stations.find((s) => s.name === 'Bar');
const grill = await api.op('stations.add', { name: 'Grill', kind: 'prep', print: true }, o);

const cat = {};
for (const [name, icon, station, course] of [
  ['Drinks', 'coffee', bar.id, 'drinks'],
  ['Starters', 'salad', '', 'starters'],
  ['Rice', 'utensils', '', 'mains'],
  ['Noodles', 'soup', '', 'mains'],
  ['Desserts', 'ice-cream-bowl', '', 'desserts'],
]) {
  const r = await api.op('categories.add', { name, icon, station, course }, o);
  cat[name] = r.id;
}

const size = await api.op('modifiers.add-group', { name: 'Size', min: 1, max: 1, options: [{ name: 'Regular', price: '0' }, { name: 'Large', price: '1.50', kitchen_label: 'LG' }] }, o);
const sugar = await api.op('modifiers.add-group', { name: 'Sugar', min: 1, max: 1, options: [{ name: 'Normal', price: '0' }, { name: 'Less sweet', price: '0' }, { name: 'No sugar', price: '0', kitchen_label: 'KOSONG' }] }, o);
const addons = await api.op('modifiers.add-group', { name: 'Add-ons', min: 0, max: 3, free: 0, options: [{ name: 'Fried egg', price: '2.00', allergens: ['eggs'] }, { name: 'Extra sambal', price: '1.00' }, { name: 'Fried chicken', price: '6.00' }, { name: 'Anchovies', price: '1.50', allergens: ['fish'] }] }, o);
const spice = await api.op('modifiers.add-group', { name: 'Spice level', min: 1, max: 1, options: [{ name: 'Mild', price: '0' }, { name: 'Medium', price: '0' }, { name: 'Hot', price: '0' }] }, o);

const item = {};
const add = async (name, category, price, extra = {}) => {
  const r = await api.op('items.add', { name, category, price, ...extra }, o);
  item[name] = r.id;
  return r;
};
await add('Teh tarik', cat.Drinks, '4.50', { modifier_groups: [size.id, sugar.id], kitchen_name: 'TEH TARIK', prices: { takeaway: '4.00' }, plu: '101', favourite: true, allergens: ['milk'] });
await add('Kopi O', cat.Drinks, '3.50', { modifier_groups: [size.id, sugar.id], plu: '102', favourite: true });
await add('Iced lemon tea', cat.Drinks, '5.00', { modifier_groups: [size.id], plu: '103' });
await add('Fresh lime juice', cat.Drinks, '6.00', { prices: { takeaway: '5.50' }, plu: '104' });
await add('Roti canai', cat.Starters, '3.00', { allergens: ['gluten'], prep_min: 6, plu: '201', favourite: true });
await add('Chicken satay, 6 sticks', cat.Starters, '12.00', { station: grill.id, allergens: ['peanuts'], prep_min: 12, plu: '202' });
await add('Spring rolls', cat.Starters, '9.00', { allergens: ['gluten'], diets: ['vegetarian'], plu: '203' });
await add('Nasi lemak', cat.Rice, '14.00', { modifier_groups: [spice.id, addons.id], allergens: ['peanuts', 'fish', 'eggs'], prep_min: 8, plu: '301', favourite: true, description: 'Coconut rice with sambal, anchovies, peanuts, cucumber and a boiled egg.' });
await add('Hainanese chicken rice', cat.Rice, '13.50', { modifier_groups: [addons.id], plu: '302' });
await add('Beef rendang with rice', cat.Rice, '22.00', { allergens: ['celery'], prep_min: 5, plu: '303' });
await add('Char kway teow', cat.Noodles, '15.00', { modifier_groups: [spice.id, addons.id], allergens: ['crustaceans', 'eggs', 'soy'], prep_min: 10, plu: '401' });
await add('Mee goreng mamak', cat.Noodles, '13.00', { modifier_groups: [spice.id], allergens: ['gluten', 'eggs'], plu: '402' });
await add('Curry laksa', cat.Noodles, '16.00', { modifier_groups: [spice.id], allergens: ['crustaceans', 'fish'], prep_min: 9, plu: '403' });
await add('Cendol', cat.Desserts, '7.00', { diets: ['vegetarian'], plu: '501' });
await add('Pisang goreng', cat.Desserts, '6.50', { allergens: ['gluten'], diets: ['vegan'], plu: '502' });
const setDrink = await api.op('modifiers.add-group', { name: 'Set drink', min: 1, max: 1, options: [{ name: 'Teh tarik', item: item['Teh tarik'], price: '0' }, { name: 'Iced lemon tea', item: item['Iced lemon tea'], price: '0' }, { name: 'Fresh lime juice', item: item['Fresh lime juice'], price: '1.00' }] }, o);
await add('Lunch set', cat.Rice, '19.90', { modifier_groups: [setDrink.id, spice.id], kitchen_name: 'LUNCH SET', plu: '310' });

await api.op('menus.add', { name: 'Breakfast', windows: [{ days: [], from: '07:00', to: '11:00' }], categories: [cat.Drinks, cat.Starters, cat.Noodles] }, o);
await api.op('menus.add', { name: 'All day', windows: [{ days: [], from: '11:00', to: '23:30' }] }, o);
await api.op('menus.add', { name: 'Delivery', channels: ['delivery', 'online'], windows: [{ days: [1, 2, 3, 4, 5], from: '11:00', to: '22:00' }], categories: [cat.Rice, cat.Noodles, cat.Drinks] }, o);
await api.op('price-windows.add', { name: 'Happy hour', pct: 20, days: [1, 2, 3, 4, 5], from: '17:00', to: '19:00', categories: [cat.Drinks] }, o);
await api.op('price-windows.add', { name: 'Late supper', amount: '2.00', from: '22:00', to: '02:00', categories: [cat.Noodles] }, o);
await api.op('eighty-six.set', { item: item['Beef rendang with rice'], reason: 'Sold out' }, o);
await api.op('eighty-six.set', { option: addons.group.options.find((x) => x.name === 'Fried chicken').id, back: 'in_1h' }, o);

// A menu file your AI agent read into drafts.
const png = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
const mi = await upload('menu-imports.add', { note: 'Weekend specials board' }, { field: 'file', name: 'weekend-specials.jpg', type: 'image/jpeg', content: png });
await api.op('menu-imports.start', { import: mi.body.id }, { as: 'agent' });
await api.op('items.add', { import: mi.body.id, category: 'Rice', name: 'Nasi kerabu', price: '15.50', description: 'Blue rice with herbs, fish crackers and salted egg.', allergens: ['fish', 'eggs'] }, { as: 'agent' });
await api.op('items.add', { import: mi.body.id, category: 'Noodles', name: 'Mee rebus', price: '12.00', allergens: ['gluten', 'eggs'] }, { as: 'agent' });
await api.op('items.add', { import: mi.body.id, category: 'Desserts', name: 'Ais kacang', price: '8.00', diets: ['vegetarian'] }, { as: 'agent' });
await api.op('menu-imports.finish', { import: mi.body.id, summary: '3 items in 3 categories; the drinks on the board had no prices, so I skipped them.' }, { as: 'agent' });
await api.op('items.change', { item: item['Teh tarik'], price: '4.80', why: 'Milk and tea leaf costs went up 8% this month.' }, { as: 'agent' });
console.log('seeded', Object.keys(item).length, 'items; import', mi.body.id, '; Nasi lemak', item['Nasi lemak'], '; Rendang', item['Beef rendang with rice']);
