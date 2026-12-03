// Safety builder: a realistic Malaysian kitchen for screenshots (node shotprep.mjs <app dir> <port>), on a fresh database.
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const app = process.argv[2];
const port = Number(process.argv[3]);
const { client } = await import(pathToFileURL(join(app, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port, app });
const O = { as: 'owner' };
const A = { as: 'agent' };
const H = 3600000;
const iso = (ms) => new Date(ms).toISOString().replace('T', ' ');
const set = (collection, id, fields) => api.op('test.safety-set', { collection, id, fields: JSON.stringify(fields) }, O);

await api.setup();
const kumar = await api.op('staff.add', { name: 'Kumar Raj', display_name: 'Kumar', role: 'cook', pin: '7310' }, O);
const mei = await api.op('staff.add', { name: 'Mei Ling Tan', display_name: 'Mei', role: 'cook', pin: '7311' }, O);
const ali = await api.op('staff.add', { name: 'Ali Hassan', display_name: 'Ali', role: 'server', pin: '7312' }, O);
await api.op('auth.signup', { name: 'Siti Aminah', email: 'siti@restaurant.test', password: 'siti-pass-1' }, { as: 'anon' });
const COOK = { as: { email: 'siti@restaurant.test', password: 'siti-pass-1' } };

const pt = async (p) => api.op('temps.point-save', p, O);
const walkin = await pt({ name: 'Walk-in fridge', kind: 'fridge', max: 5 });
const reach = await pt({ name: 'Reach-in fridge, line', kind: 'fridge', max: 5 });
const freezer = await pt({ name: 'Chest freezer', kind: 'freezer', max: -18 });
const bain = await pt({ name: 'Bain marie', kind: 'hot_hold', min: 63 });
await pt({ name: 'Deliveries', kind: 'delivery', max: 5, every_min: 0 });

// Seven days of readings (backdated), a few out of range with their actions.
const today = (await api.op('safety.today', {}, O)).day;
const now = Date.now();
const plan = [
  [walkin, [3.1, 3.4, 2.9, 4.1, 3.6, 6.8, 3.2, 3.0, 2.8, 3.3, 3.9, 3.5, 3.1, 3.4, 3.0, 2.7, 3.2, 3.6]],
  [reach, [4.2, 4.6, 4.8, 5.4, 4.1, 3.9, 4.4, 4.0, 4.3, 4.7, 3.8, 4.2, 4.5, 4.1, 3.9, 4.4, 4.0, 4.6]],
  [freezer, [-19, -20, -21, -19.5, -20, -18.5, -16, -19, -20, -21, -20.5, -19, -20, -19.5, -20, -21, -19, -20]],
  [bain, [68, 71, 66, 65, 70, 72, 61, 67, 69, 70, 66, 68, 71, 69, 67, 66, 70, 68]],
];
for (const [point, values] of plan) {
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    const r = await api.op('temps.log', Object.assign({ point: point.id, value: v }, (point.kind === 'hot_hold' ? v < 63 : v > point.max) ? { action_code: point.kind === 'hot_hold' ? 'reheated' : i % 2 === 0 ? 'moved' : 'adjusted' } : {}), COOK);
    const back = Math.floor((values.length - 1 - i) / 3) + 1;
    const at = now - back * 24 * H + ((i % 3) * 4 - 6) * H;
    const d = new Date(at + 8 * H).toISOString().slice(0, 10);
    await set('temp_logs', r.id, { at: iso(at), day: d < today ? d : today });
  }
}
await api.op('temps.log', { point: walkin.id, value: 3.4 }, COOK);
await api.op('temps.log', { point: reach.id, value: 6.2, action_code: 'door' }, COOK);
await api.op('temps.log', { point: bain.id, value: 69 }, COOK);

// Checklists: the starters, one live custom, an agent draft.
const st = (await api.op('checklists.starters', {}, O)).starters;
const lists = {};
for (const s of st) lists[s.key] = await api.op('checklists.save', { name: s.name, kind: s.kind, due: s.due, days: s.days, items: s.items, status: 'active' }, O);
const brief = await api.op('checklists.save', { name: 'Allergen briefing', kind: 'custom', due: '11:30', items: [{ text: "Today's specials checked against the allergen matrix", kind: 'check' }, { text: 'Team briefed on allergy orders', kind: 'check' }] , status: 'active' }, O);
await api.op('checklists.save', { name: 'Fryer oil check', kind: 'custom', due: '16:00', items: [{ text: 'Oil colour and smell', kind: 'check' }, { text: 'Polar compounds', kind: 'number', max: 24, unit: '%' }, { text: 'Oil changed', kind: 'check', required: false }] }, A);
for (const c of [lists.opening, lists.closing, lists.cleaning, brief]) await set('checklists', c.id, { active_from: '2026-11-01' });

// Past runs: done on most days, one missed with a note.
async function doRun(cl, day, who, opts = {}) {
  const run = await api.op('runs.start', { checklist: cl.id }, who);
  for (const it of run.items) {
    if (it.kind === 'photo') continue;
    const p = { run: run.id, item: it.id };
    if (it.kind === 'check') p.value = 'yes';
    else if (it.kind === 'temp') p.value = it.point === freezer.id ? -19 : 3.5;
    else if (it.kind === 'number') p.value = 12;
    else p.value = 'All fine';
    await api.op('runs.answer', p, who);
  }
  if (opts.sign !== false) await api.op('runs.sign', { run: run.id }, who);
  if (day !== today) await set('checklist_runs', run.id, { day, done_at: iso(Date.parse(day + 'T03:10:00Z')), due_at: iso(Date.parse(day + 'T03:00:00Z')) });
  return run;
}
const dayAdd = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
for (let back = 6; back >= 1; back--) {
  const d = dayAdd(today, -back);
  await doRun(lists.opening, d, COOK);
  if (back !== 3) await doRun(lists.closing, d, COOK);
  else {
    const r = await api.op('runs.start', { checklist: lists.closing.id }, COOK);
    await set('checklist_runs', r.id, { day: d, status: 'missed', due_at: iso(Date.parse(d + 'T15:00:00Z')) });
    await api.op('runs.annotate', { run: r.id, text: 'Closing team short of one cook; checks done verbally, recorded next morning.' }, O);
  }
}
// Today: the briefing done, cleaning started, opening late (its due time passed), closing to do.
await doRun(brief, today, COOK);
const cleaning = await api.op('runs.start', { checklist: lists.cleaning.id }, COOK);
await api.op('runs.answer', { run: cleaning.id, item: cleaning.items[0].id, value: 'yes' }, COOK);
await api.op('runs.answer', { run: cleaning.id, item: cleaning.items[1].id, value: 'no', action_code: 'fixed' }, COOK);
await set('checklists', lists.opening.id, { schedule: { days: [], due: '07:00' } });

// Certificates.
const dayStr = (ms) => new Date(ms).toISOString().slice(0, 10);
const D = 86400000;
await api.op('certificates.save', { kind: 'typhoid', staff: kumar.id, number: 'TY-0412', issued: dayStr(now - 1075 * D), expires: dayStr(now + 20 * D) }, O);
await api.op('certificates.save', { kind: 'typhoid', staff: mei.id, number: 'TY-0388', issued: dayStr(now - 1100 * D), expires: dayStr(now - 5 * D) }, O);
await api.op('certificates.save', { kind: 'food_handler', staff: kumar.id, number: 'LPM-22-9921', issued: dayStr(now - 400 * D) }, O);
await api.op('certificates.save', { kind: 'food_handler', staff: mei.id, number: 'LPM-23-1180', issued: dayStr(now - 300 * D) }, O);
await api.op('certificates.save', { kind: 'premises_licence', number: 'DBKL/PL/2026/0571', issuer: 'DBKL', issued: dayStr(now - 160 * D), expires: dayStr(now + 205 * D) }, O);
await api.op('certificates.save', { kind: 'halal', number: 'JAKIM-1201-0047', issuer: 'JAKIM', issued: dayStr(now - 715 * D), expires: dayStr(now + 15 * D) }, O);
await api.op('certificates.save', { kind: 'fire', number: 'BOMBA-88213', issuer: 'BOMBA', issued: dayStr(now - 90 * D), expires: dayStr(now + 275 * D) }, A);

// Stock, recipes, menu: labels and the allergen matrix.
const add = (name, kind, allergens, storage) => api.op('stock-edit.add', { name, count_unit: 'kg', kind, allergens: JSON.stringify(allergens), storage }, O);
const flour = await add('Wheat flour', 'ingredient', ['gluten', 'wheat'], 'Dry store');
const ghee = await add('Ghee', 'ingredient', ['milk'], 'Dry store');
const eggs = await add('Eggs', 'ingredient', ['eggs'], 'Walk-in fridge');
const prawns = await add('Tiger prawns', 'ingredient', ['crustaceans', 'shrimp'], 'Chest freezer');
const peanuts = await add('Roasted peanuts', 'ingredient', ['peanuts'], 'Dry store');
const anchovy = await add('Dried anchovies', 'ingredient', ['fish'], 'Dry store');
const soy = await add('Soy sauce', 'ingredient', ['soy', 'wheat', 'gluten'], 'Dry store');
const chicken = await add('Chicken thigh', 'ingredient', [], 'Walk-in fridge');
const rice = await add('Coconut rice', 'prep', [], 'Walk-in fridge');
const sambal = await add('Sambal', 'prep', ['fish'], 'Walk-in fridge');
const L = (id, qty) => ({ stock_item: id, qty, unit: 'kg' });
await api.op('recipes.save', { stock_item: sambal.id, yield_qty: 1, yield_unit: 'kg', lines: JSON.stringify([L(anchovy.id, 0.2)]) }, O);
const satay = await api.op('recipes.save', { name: 'Satay sauce', yield_qty: 1, yield_unit: 'kg', lines: JSON.stringify([L(peanuts.id, 0.4), L(soy.id, 0.05)]) }, O);
await api.op('labels.shelf-life-save', { stock_item: rice.id, hours: 24, storage: 'Walk-in fridge' }, O);
await api.op('labels.shelf-life-save', { stock_item: sambal.id, days: 5, storage: 'Walk-in fridge' }, O);
await api.op('labels.shelf-life-save', { stock_item: sambal.id, days: 60, storage: 'Chest freezer' }, O);
await api.op('labels.shelf-life-save', { recipe: satay.recipe ?? satay.id, days: 3, storage: 'Walk-in fridge' }, O);
await api.op('labels.shelf-life-save', { stock_item: chicken.id, days: 2, storage: 'Walk-in fridge' }, O);
await api.op('labels.shelf-life-save', { stock_item: rice.id, hours: 4, storage: 'Hot hold' }, A);
const tg = (await api.op('labels.shelf-lives', {}, O)).targets;
for (const name of ['Coconut rice', 'Sambal', 'Satay sauce']) {
  const x = tg.find((y) => y.name === name);
  await api.op('labels.print', { [x.kind]: x.id, shelf_life: x.lives[0].id, qty: name === 'Sambal' ? '2 kg' : '', copies: name === 'Sambal' ? 2 : 1 }, COOK);
}
const grp = await api.op('modifiers.add-group', { name: 'Add-ons', min: 0, max: 3, options: JSON.stringify([{ name: 'Fried egg', price: '2.00', allergens: ['eggs'] }, { name: 'Extra sambal', price: '1.00', allergens: ['fish'] }]) }, O);
const item = (name, category, price, allergens = [], groups = []) => api.op('items.add', { name, category, price, allergens: JSON.stringify(allergens), modifier_groups: groups.length > 0 ? JSON.stringify(groups) : undefined }, O);
const nasi = await item('Nasi lemak ayam', 'Mains', '16.90', [], grp ? [grp.id] : []);
const mee = await item('Prawn mee', 'Mains', '18.50');
const roti = await item('Roti canai', 'Breakfast', '3.50', [], grp ? [grp.id] : []);
const sat = await item('Chicken satay (10)', 'Starters', '15.00');
await item('Teh tarik', 'Drinks', '4.50', ['milk']);
await item('Sirap bandung', 'Drinks', '4.00', ['milk']);
await item('Cendol', 'Desserts', '7.50', []);
await api.op('recipes.save', { item: nasi.id, lines: JSON.stringify([L(rice.id, 0.2), L(sambal.id, 0.04), L(chicken.id, 0.18), L(eggs.id, 0.06), L(peanuts.id, 0.02)]) }, O);
await api.op('recipes.save', { item: mee.id, lines: JSON.stringify([L(prawns.id, 0.12), L(flour.id, 0.1), L(eggs.id, 0.05), L(soy.id, 0.01)]) }, O);
await api.op('recipes.save', { item: roti.id, lines: JSON.stringify([L(flour.id, 0.12), L(ghee.id, 0.02)]) }, O);
await api.op('recipes.save', { item: sat.id, lines: JSON.stringify([L(chicken.id, 0.25), { recipe: satay.recipe ?? satay.id, qty: 0.08, unit: 'kg' }]) }, O);
for (const it of [nasi, roti, mee]) await api.op('allergens.check', { item: it.id, may_contain: it === nasi ? JSON.stringify(['tree_nuts']) : '[]' }, O);
await api.op('items.update', { item: mee.id, allergens: JSON.stringify(['molluscs']) }, O);

// HACCP: an active plan (standard, limits filled by the manager) and the agent's draft v2.
const std = (await api.op('haccp.context', {}, O)).standard;
const limits = { receiving: 'Chilled at or below 5 °C, frozen at or below -18 °C', cold_storage: 'At or below 5 °C', frozen_storage: 'At or below -18 °C', cooking: 'Core at least 75 °C', cooling: 'Below 5 °C within 90 minutes', hot_holding: 'At or above 63 °C', reheating: 'Core at least 75 °C' };
await api.op('haccp.save', { points: JSON.stringify(std.map((s) => (s.ccp && s.limit === '' ? Object.assign({}, s, { limit: limits[s.id] ?? 'Our limit' }) : s))) }, O);
await api.op('haccp.activate', {}, { as: 'owner', pin: true });
const v2 = std.slice(0, 9).concat([{ step: 'Satay grilling', ccp: true, hazards: [{ kind: 'biological', text: 'Undercooked chicken on skewers' }], limit: '', monitoring: 'Probe the thickest skewer of each batch', corrective: 'Grill on until the limit is reached', verification: 'Manager checks the probe log weekly', records: 'Cooking checks' }]);
await api.op('haccp.save', { points: JSON.stringify(v2), note: 'Cold storage, cooking and cooling limits are not in the rules for Malaysia: I left the critical limits for the satay grill empty for you to set.' }, A);
console.log('prepared', today);
