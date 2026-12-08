// Auto-86 (a per-item switch, off by default): a stocked item that runs out 86s the live dishes using it at that outlet.
//   node auto86.mjs <app dir> <port>   (after flows.mjs or on any set-up database)
import { t, done } from '../register/harness.mjs';
import { open, sell } from './common.mjs';

const [appDir, portArg] = process.argv.slice(2);
const { api } = await open(appDir, Number(portArg || 3249));
const O = { as: 'owner' };
await api.login('owner@restaurant.test', 'demo-pass-1');
const outlet = (await api.op('outlets.list', {}, O))[0].id;
const cat = (await api.op('categories.add', { name: 'Sides ' + Date.now().toString(36) }, O)).id;
const fries = (await api.op('items.add', { category: cat, name: 'Truffle fries', price: '14.00', status: 'live' }, O)).id;
const chips = (await api.op('items.add', { category: cat, name: 'Plain fries', price: '8.00', status: 'live' }, O)).id;
const truffle = await api.op('stock-edit.add', { name: 'Truffle paste ' + Date.now().toString(36), count_unit: 'each', cost: '3.00', outlet }, O);
const potato = await api.op('stock-edit.add', { name: 'Potato ' + Date.now().toString(36), count_unit: 'kg', cost: '2.00', outlet }, O);
await api.op('recipes.save', { item: fries, lines: JSON.stringify([{ stock_item: truffle.id, qty: 1, unit: 'each' }, { stock_item: potato.id, qty: 200, unit: 'g' }]), outlet }, O);
await api.op('recipes.save', { item: chips, lines: JSON.stringify([{ stock_item: potato.id, qty: 200, unit: 'g' }]), outlet }, O);
await api.op('stock-edit.adjust', { item: truffle.id, outlet, qty: 3, reason: 'Opening stock' }, O);
await api.op('stock-edit.adjust', { item: potato.id, outlet, qty: 10, reason: 'Opening stock' }, O);
await sell(api, [{ item: fries, qty: 3 }]);
let six = await api.op('eighty-six.list', { outlet }, O);
t('switch off (default): running out 86s nothing', !six.active.some((r) => r.item === fries), six.active);
await api.op('stock-edit.adjust', { item: truffle.id, outlet, qty: 2, reason: 'Found two' }, O);
await api.op('stock-edit.update', { item: truffle.id, auto86: true }, O);
await sell(api, [{ item: fries, qty: 2 }]);
six = await api.op('eighty-six.list', { outlet }, O);
t('switch on: running out 86s the dish that uses it', six.active.some((r) => r.item === fries), six.active.map((r) => r.name));
t('a dish that does not use it stays on sale', !six.active.some((r) => r.item === chips));
done('auto86');
