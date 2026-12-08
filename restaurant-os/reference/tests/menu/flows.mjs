/**
 * Menu flows end to end (BUILD_SPEC 14.3) on a fresh database: categories,
 * items, modifiers, a set meal routed to another station, lineSnapshot
 * problems, price levels and price windows by time, menus by time and
 * channel, 86 from devices and the return by the minute job, CSV round
 * trip, the menu_import trigger (one fire per import, refused while open,
 * Retry after 24 hours), your AI agent's drafts, proposals, guards and
 * undo, Activity revert, permission refusals and the setup step.
 * Needs the scratch test hooks (testhooks/) and events.json with menu_import.
 */
import { api, t, done, upload } from './harness.mjs';

const status0 = await api.op('app.status', {}, { as: 'anon' });
if (status0.setup_needed) await api.setup();
const shell0 = await api.op('app.shell', {}, { as: 'owner' });
const outlet = shell0.outlet;
t('menu step not done on an empty menu', shell0.business.setup.steps.some((s) => s.key === 'menu' && s.done === false), shell0.business.setup);

/* ------------------------------------------------------------ structure */
const st0 = await api.op('menu.state', {}, { as: 'owner' });
const kitchen = st0.stations.find((s) => s.name === 'Kitchen');
const bar = st0.stations.find((s) => s.name === 'Bar');
t('a new outlet starts with Kitchen and Bar', kitchen && bar && kitchen.kind === 'prep' && bar.kind === 'bar', st0.stations);
t('courses are seeded in serving order', st0.courses.map((c) => c.code).join() === 'drinks,starters,mains,desserts', st0.courses);

const drinks = await api.op('categories.add', { name: 'Drinks', icon: 'coffee', station: bar.id, course: 'drinks' }, { as: 'owner' });
const mains = await api.op('categories.add', { name: 'Mains', icon: 'utensils', course: 'mains' }, { as: 'owner' });
t('categories.add answers the category with undo', drinks.id && drinks.category.station_here === bar.id && drinks.undo.created === true, drinks);
const dupCat = await api.call('categories.add', { name: 'drinks' }, { as: 'owner' });
t('a duplicate category name is refused', dupCat.status === 409, dupCat.body);
const badIcon = await api.call('categories.add', { name: 'X', icon: 'rocket' }, { as: 'owner' });
t('an unknown icon is refused', badIcon.status === 400, badIcon.body);

const size = await api.op('modifiers.add-group', { name: 'Size', min: 1, max: 1, options: [{ name: 'Regular', price: '0' }, { name: 'Large', price: '2.00', kitchen_label: 'LG' }] }, { as: 'owner' });
const addons = await api.op('modifiers.add-group', { name: 'Add-ons', min: 0, max: 2, free: 1, options: [{ name: 'Cheese', price: '1.50', allergens: ['milk'] }, { name: 'Bacon', price: '2.00' }, { name: 'Egg', price: '1.00', allergens: ['eggs'] }] }, { as: 'owner' });
t('modifier groups with options', size.group.options.length === 2 && addons.group.options.length === 3 && size.group.min === 1, size);
const badMin = await api.call('modifiers.add-group', { name: 'Bad', min: 3, max: 1 }, { as: 'owner' });
t('min above max is refused', badMin.status === 400, badMin.body);

const tea = await api.op('items.add', { name: 'Iced tea', category: drinks.id, price: '4.50', prices: { takeaway: '4.00' }, allergens: [] }, { as: 'owner' });
const burger = await api.op('items.add', { name: 'Burger', category: 'Mains', price: '18.00', kitchen_name: 'BRG', modifier_groups: [size.id, 'Add-ons'], allergens: ['gluten'], prep_min: 12 }, { as: 'owner' });
t('people add items on sale', tea.status === 'live' && burger.status === 'live', [tea, burger]);
const noPrice = await api.call('items.add', { name: 'Mystery', category: mains.id }, { as: 'owner' });
t('an item on sale needs a price', noPrice.status === 400 && noPrice.body.code === 'missing_param', noPrice.body);
const plu1 = await api.op('items.update', { item: tea.id, plu: '101' }, { as: 'owner' });
const plu2 = await api.call('items.update', { item: burger.id, plu: '101' }, { as: 'owner' });
t('PLU codes are unique', plu1.changed.includes('plu') && plu2.status === 409, plu2.body);
const badAllergen = await api.call('items.update', { item: burger.id, allergens: ['unicorn'] }, { as: 'owner' });
t('an allergen outside the outlet list is refused', badAllergen.status === 400, badAllergen.body);

const shell1 = await api.op('app.shell', {}, { as: 'owner' });
t('menu step done with a live item', shell1.business.setup.steps.some((s) => s.key === 'menu' && s.done === true), shell1.business.setup);

// Set meal: an option names an item routed to another station.
const setDrink = await api.op('modifiers.add-group', { name: 'Set drink', min: 1, max: 1, options: [{ name: 'Iced tea', item: tea.id, price: '0' }] }, { as: 'owner' });
const lunch = await api.op('items.add', { name: 'Lunch set', category: mains.id, price: '22.00', modifier_groups: [setDrink.id] }, { as: 'owner' });
const teaOpt = setDrink.group.options[0].id;
const snapSet = await api.op('menu.line', { item: lunch.id, mods: [{ option: teaOpt }] }, { as: 'owner' });
t('set meal part routed to the bar', snapSet.parts.length === 1 && snapSet.parts[0].item === tea.id && snapSet.parts[0].station === bar.id && snapSet.parts[0].course === 'drinks', snapSet);
t('set meal main routed to the kitchen default', snapSet.station === kitchen.id && snapSet.course === 'mains' && snapSet.problems.length === 0, snapSet);

/* ------------------------------------------------------ line snapshot */
const large = size.group.options.find((o) => o.name === 'Large').id;
const regular = size.group.options.find((o) => o.name === 'Regular').id;
const [cheese, bacon, egg] = ['Cheese', 'Bacon', 'Egg'].map((n) => addons.group.options.find((o) => o.name === n).id);
const ok = await api.op('menu.line', { item: burger.id, mods: [{ option: large }, { option: cheese }, { option: bacon }] }, { as: 'owner' });
t('price with modifiers, first add-on free', ok.unit_minor === 1800 + 200 + 0 + 200 && ok.problems.length === 0, ok);
t('allergens of options join the line', ok.allergens.includes('gluten') && ok.allergens.includes('milk'), ok.allergens);
t('kitchen name and prep minutes', ok.kitchen_name === 'BRG' && ok.prep_min === 12 && ok.mods.find((m) => m.option === large).kitchen_label === 'LG', ok);
const missing = await api.op('menu.line', { item: burger.id, mods: [] }, { as: 'owner' });
t('required group missing is a problem', missing.problems.some((p) => p.code === 'required_missing' && p.group === size.id), missing.problems);
const many = await api.op('menu.line', { item: burger.id, mods: [{ option: regular }, { option: cheese }, { option: bacon }, { option: egg }] }, { as: 'owner' });
t('too many choices is a problem', many.problems.some((p) => p.code === 'too_many' && p.group === addons.id), many.problems);
const qty = await api.op('menu.line', { item: burger.id, mods: [{ option: regular }, { option: cheese, qty: 2 }] }, { as: 'owner' });
t('qty counts toward free and max', qty.unit_minor === 1800 + 150 && qty.problems.length === 0, qty);
const foreign = await api.call('menu.line', { item: tea.id, mods: [{ option: large }] }, { as: 'owner' });
t('an option the item does not offer is a 400', foreign.status === 400, foreign.body);
await api.op('items.update', { item: tea.id, channels: ['dine_in', 'takeaway'] }, { as: 'owner' });
const notCh = await api.op('menu.line', { item: tea.id, mode: 'delivery' }, { as: 'owner' });
t('not on the channel is a problem', notCh.problems.some((p) => p.code === 'not_on_channel'), notCh.problems);
const tw = await api.op('menu.line', { item: tea.id, mode: 'takeaway' }, { as: 'owner' });
t('takeaway price level', tw.unit_minor === 400 && tw.price_level === 'takeaway', tw);

/* ------------------------------------------------------------- 86 */
const server = await api.op('staff.add', { name: 'Sam Server', role: 'server', pin: '2468' }, { as: 'owner' });
const cook = await api.op('staff.add', { name: 'Kai Cook', role: 'cook', pin: '1357' }, { as: 'owner' });
await api.device('register');
await api.unlock('register', server.id, '2468');
await api.device('kitchen', { station: kitchen.id });
const s86 = await api.op('eighty-six.set', { item: burger.id, reason: 'sold out' }, { as: 'device:register' });
t('a server 86es from the register (end of day by default)', s86.back_kind === 'end_of_day' && s86.until !== '', s86);
const l86 = await api.op('menu.line', { item: burger.id, mods: [{ option: regular }] }, { as: 'owner' });
t('86 is a problem on the line', l86.problems.some((p) => p.code === 'unavailable'), l86.problems);
const av = await api.op('menu.grid', {}, { as: 'device:register' });
const gb = av.items.find((i) => i.id === burger.id);
t('the grid shows the 86 with its time', gb && gb.eighty_six && gb.eighty_six.reason === 'sold out', gb);
const eod = new Date(s86.until);
const local = new Date(eod.getTime() + 8 * 3600000);
t('end of day is the outlet cutoff 04:00 local', local.getUTCHours() === 4 && local.getUTCMinutes() === 0, s86.until);
const k86 = await api.op('eighty-six.set', { option: bacon, back: 'in_1h' }, { as: 'device:kitchen' });
t('a personless kitchen screen 86es an option for an hour', Math.abs(new Date(k86.until).getTime() - Date.now() - 3600000) < 60000, k86);
const lb = await api.op('menu.line', { item: burger.id, mods: [{ option: regular }, { option: bacon }] }, { as: 'owner' });
t('an 86 option is a problem', lb.problems.some((p) => p.code === 'unavailable' && p.group === addons.id), lb.problems);
await api.unlock('kitchen', cook.id, '1357');
const c86 = await api.op('eighty-six.clear', { option: bacon }, { as: 'device:kitchen' });
t('a cook puts it back', c86.option === bacon, c86);
const at86 = await api.op('eighty-six.set', { item: tea.id, back: 'at', at: '23:59' }, { as: 'owner' });
t('86 until a time', at86.back_kind === 'at' && at86.until !== '', at86);
const cookAdd = await api.call('items.add', { name: 'Nope', category: mains.id, price: '1' }, { as: 'device:kitchen' });
t('a cook cannot add items (not on a device)', cookAdd.status === 403, cookAdd.body);
const list86 = await api.op('eighty-six.list', { with_items: true }, { as: 'device:kitchen' });
t('the board lists what is off and what can be 86', list86.active.length === 2 && list86.back_today.length === 1 && list86.items.length >= 3 && list86.options.length >= 5, { a: list86.active.length, b: list86.back_today.length });

// Return by the minute job: an 86 a few seconds ahead comes back through the real cron.
const soon = new Date(Date.now() + 4000).toISOString();
const quick = await api.op('eighty-six.set', { item: lunch.id, back: 'at', at: soon }, { as: 'owner' });
let back = null;
for (let i = 0; i < 30 && back === null; i++) {
  await new Promise((r) => setTimeout(r, 5000));
  const l = await api.op('eighty-six.list', {}, { as: 'owner' });
  back = l.back_today.find((r) => r.id === quick.id && r.ended_kind === 'time') || null;
}
t('the minute job puts an 86 back at its time', back !== null, back);
const lunchLine = await api.op('menu.line', { item: lunch.id, mods: [{ option: teaOpt }] }, { as: 'owner' });
t('back on sale after its time (tea is 86 so the set part is not)', lunchLine.problems.every((p) => p.message.indexOf('Lunch set') < 0), lunchLine.problems);
// Day close returns the end-of-day 86s.
const dc = await api.op('menutest.emit', { event: 'day.closed', payload: JSON.stringify({ outlet, day: shell0.today }) }, { as: 'owner' });
const after = await api.op('eighty-six.list', {}, { as: 'owner' });
t('closing the day puts the end-of-day 86s back', !after.active.some((r) => r.item === burger.id) && after.active.some((r) => r.item === tea.id), { dc, active: after.active });
await api.op('eighty-six.clear', { item: tea.id }, { as: 'owner' });

/* ------------------------------------------------ price windows, menus */
const hh = await api.op('price-windows.add', { name: 'Happy hour', pct: 20, from: '17:00', to: '19:00', categories: [drinks.id] }, { as: 'owner' });
const at18 = '2026-11-19T10:00:00Z'; // 18:00 in Kuala Lumpur
const at20 = '2026-11-19T12:00:00Z'; // 20:00
const g18 = await api.op('menu.grid', { at: at18 }, { as: 'owner' });
const g20 = await api.op('menu.grid', { at: at20 }, { as: 'owner' });
const t18 = g18.items.find((i) => i.id === tea.id);
const t20 = g20.items.find((i) => i.id === tea.id);
t('happy hour takes 20% off drinks at 18:00', t18.price_minor === 360 && t18.window === hh.id && g18.windows.length === 1, t18);
t('no discount at 20:00', t20.price_minor === 450 && t20.window === '', t20);
t('happy hour leaves mains alone', g18.items.find((i) => i.id === burger.id).price_minor === 1800, null);
const g18t = await api.op('menu.grid', { at: at18, mode: 'takeaway' }, { as: 'owner' });
t('happy hour applies to the default level only', g18t.items.find((i) => i.id === tea.id).price_minor === 400, g18t.items.find((i) => i.id === tea.id));
const late = await api.op('price-windows.add', { name: 'Late', amount: '1.00', from: '22:00', to: '02:00', days: [4] }, { as: 'owner' });
const at0100fri = '2026-11-19T17:00:00Z'; // Friday 01:00 local, the window started Thursday
const at0100sat = '2026-11-20T17:00:00Z'; // Saturday 01:00 local, started Friday (not in days)
const lf = await api.op('menu.line', { item: tea.id, at: at0100fri }, { as: 'owner' });
const ls = await api.op('menu.line', { item: tea.id, at: at0100sat }, { as: 'owner' });
t('a window across midnight counts from its start day', lf.unit_minor === 350 && ls.unit_minor === 450, [lf.unit_minor, ls.unit_minor]);
await api.op('price-windows.update', { window: late.id, active: false }, { as: 'owner' });

const lunchMenu = await api.op('menus.add', { name: 'Lunch', channels: ['dine_in'], windows: [{ days: [1, 2, 3, 4, 5], from: '11:00', to: '15:00' }], categories: [mains.id] }, { as: 'owner' });
const at12 = '2026-11-19T04:00:00Z'; // Thursday 12:00
const at16 = '2026-11-19T08:00:00Z'; // Thursday 16:00
const m12 = await api.op('menu.grid', { at: at12 }, { as: 'owner' });
const m16 = await api.op('menu.grid', { at: at16 }, { as: 'owner' });
t('with a menu, categories not on it leave the grid', !m12.categories.some((c) => c.id === drinks.id) && m12.categories.some((c) => c.id === mains.id), m12.categories);
t('the menu is open at 12:00 and closed at 16:00', m12.categories.find((c) => c.id === mains.id).open === true && m16.categories.find((c) => c.id === mains.id).open === false && m12.menus[0].open === true, [m12.menus, m16.menus]);
const tkw = await api.op('menu.line', { item: burger.id, mode: 'takeaway', mods: [{ option: regular }] }, { as: 'owner' });
t('a dine-in menu keeps mains off takeaway', tkw.problems.some((p) => p.code === 'not_on_channel'), tkw.problems);
const closed = await api.op('menu.line', { item: burger.id, at: at16, mods: [{ option: regular }] }, { as: 'owner' });
t('closed is information, not a problem', closed.open === false && closed.problems.length === 0, closed);
await api.op('menus.update', { menu: lunchMenu.id, active: false }, { as: 'owner' });

/* -------------------------------------------------------- routing */
await api.op('categories.update', { category: mains.id, station: bar.id }, { as: 'owner' });
const r1 = await api.op('menu.line', { item: burger.id, mods: [{ option: regular }] }, { as: 'owner' });
await api.op('items.update', { item: burger.id, station: kitchen.id, course: 'starters' }, { as: 'owner' });
const r2 = await api.op('menu.line', { item: burger.id, mods: [{ option: regular }] }, { as: 'owner' });
t('category station, then the item station overrides', r1.station === bar.id && r2.station === kitchen.id && r2.course === 'starters', [r1.station, r2.station]);
const grill = await api.op('stations.add', { name: 'Grill', kind: 'prep', print: true }, { as: 'owner' });
await api.op('items.update', { item: burger.id, station: 'grill' }, { as: 'owner' });
await api.op('stations.remove', { station: grill.id }, { as: 'owner' });
const r3 = await api.op('menu.line', { item: burger.id, mods: [{ option: regular }] }, { as: 'owner' });
t('a removed station routes to the category station', r3.station === bar.id, r3.station);
const otherOutletStation = await api.call('items.update', { item: burger.id, station: 'aaaaaaaaaaaaaaa' }, { as: 'owner' });
t('an unknown station is refused', otherOutletStation.status === 404, otherOutletStation.body);
await api.op('categories.update', { category: mains.id, station: '' }, { as: 'owner' });

/* --------------------------------------------------------------- CSV */
const exp = await api.call('menu.export', {}, { as: 'owner' });
t('export is a CSV download', exp.status === 200 && typeof exp.body === 'string' && exp.body.startsWith('id,category,name'), String(exp.body).slice(0, 80));
const csv = exp.body;
const chk = await api.op('menu.import-check', { csv }, { as: 'owner' });
t('re-importing the export changes nothing', chk.counts.unchanged === 3 && chk.counts.add === 0 && chk.counts.update === 0 && chk.counts.skip === 0, chk.counts);
const lines = csv.trim().split('\r\n');
const edited = lines.map((l) => (l.includes(',Iced tea,') ? l.replace(',4.50,', ',5.00,') : l)).join('\r\n') + '\r\n,Seafood,Prawn noodles,,,24.00\r\n,Mains,Burger,,,1.00\r\n,Mains,,,,1.00\r\n';
const chk2 = await api.op('menu.import-check', { csv: edited }, { as: 'owner' });
t('the check shows an update, an add with a new category and problems', chk2.counts.update === 1 && chk2.counts.add === 1 && chk2.counts.skip === 2 && chk2.categories_new.includes('Seafood'), chk2);
const before = await api.op('items.get', { item: tea.id }, { as: 'owner' });
t('the check changed nothing', before.prices.default === 450 && !(await api.op('categories.list', {}, { as: 'owner' })).categories.some((c) => c.name === 'Seafood'), before.prices);
const imp = await api.op('menu.import-csv', { csv: edited }, { as: 'owner' });
const afterImp = await api.op('items.get', { item: tea.id }, { as: 'owner' });
const prawn = (await api.op('items.list', { q: 'Prawn' }, { as: 'owner' })).items[0];
t('the import applies what the check showed', imp.counts.update === 1 && imp.counts.add === 1 && afterImp.prices.default === 500 && prawn && prawn.status === 'live' && prawn.category_name === 'Seafood', { counts: imp.counts, prawn });
const agentCsv = await api.op('menu.import-csv', { csv: 'category,name,price\r\nSeafood,Fish curry,21.00\r\n' }, { as: 'agent' });
const fish = (await api.op('items.list', { q: 'Fish curry' }, { as: 'owner' })).items[0];
t('CSV rows from your AI agent land as drafts', agentCsv.counts.add === 1 && fish.status === 'draft' && fish.agent_made === true, fish);
const up = await upload('menu.import-check', {}, { field: 'file', name: 'menu.csv', type: 'text/csv', content: csv });
t('the check reads an uploaded file', up.status === 200 && up.body.counts.unchanged === 2 && up.body.counts.update === 1, up.body.counts || up.body);

/* ------------------------------------------------- your AI agent */
const draft = await api.op('items.add', { name: 'Agent soup', category: 'Starters', price: '9.00', description: 'Tomato' }, { as: 'agent' });
const ad = await api.op('items.get', { item: draft.id }, { as: 'owner' });
t('your AI agent adds drafts (new category made)', ad.status === 'draft' && ad.agent_made === true && draft.category_created === true, ad);
const liveTry = await api.call('items.add', { name: 'x', category: 'Starters', price: '1', status: 'live' }, { as: 'agent' });
t('your AI agent cannot add live items', liveTry.status === 400, liveTry.body);
const upd = await api.op('items.update', { item: draft.id, description: 'Roasted tomato' }, { as: 'agent' });
t('your AI agent edits its draft', upd.changed.includes('description'), upd);
const audit = await api.op('audit.list', { op: 'items.update', actor: 'agent' }, { as: 'owner' });
const entry = audit.entries.find((e) => e.record === draft.id);
t('the draft edit is revertible in Activity', entry && entry.revertible === true, entry);
await api.op('audit.revert', { entry: entry.id }, { as: 'owner' });
t('Activity puts the description back', (await api.op('items.get', { item: draft.id }, { as: 'owner' })).description === 'Tomato', null);
const onLive = await api.call('items.update', { item: tea.id, price: '6.00' }, { as: 'agent' });
t('a live item is not changed directly by your AI agent', onLive.status === 409 && onLive.body.code === 'live_item', onLive.body);
const prop = await api.op('items.change', { item: tea.id, price: '5.25', why: 'Supplier cost went up' }, { as: 'agent' });
t('a price change on a live item becomes a proposal', prop.proposed === true && prop.preview.fields.some((f) => f.name === 'price' && f.after.indexOf('5.25') >= 0), prop);
t('nothing changed yet', (await api.op('items.get', { item: tea.id }, { as: 'owner' })).prices.default === 500, null);
const acc = await api.op('proposals.accept', { proposal: prop.proposal }, { as: 'owner' });
t('accepting applies it', acc.applied === 1 && (await api.op('items.get', { item: tea.id }, { as: 'owner' })).prices.default === 525, acc);
const und = await api.op('proposals.undo', { proposal: prop.proposal }, { as: 'owner' });
t('undo restores the price', und.undone === 1 && (await api.op('items.get', { item: tea.id }, { as: 'owner' })).prices.default === 500, und);
const pub = await api.op('items.publish', { items: [draft.id], why: 'Ready' }, { as: 'agent' });
t('publishing from your AI agent is a proposal', pub.proposed === true, pub);
await api.op('proposals.accept', { proposal: pub.proposal }, { as: 'owner' });
t('accepted: the draft is live', (await api.op('items.get', { item: draft.id }, { as: 'owner' })).status === 'live', null);
const a86 = await api.op('eighty-six.set', { item: tea.id, back: 'in_4h', why: 'Out of lemons' }, { as: 'agent' });
t('an 86 from your AI agent is a proposal', a86.proposed === true && a86.preview.fields[0].after.indexOf('sold out') === 0, a86);
await api.op('proposals.accept', { proposal: a86.proposal }, { as: 'owner' });
const on86 = (await api.op('eighty-six.list', {}, { as: 'owner' })).active.find((r) => r.item === tea.id);
t('accepted: the item is 86', on86 && on86.back_kind === 'in_4h' && on86.by_kind === 'member', on86);
await api.op('proposals.undo', { proposal: a86.proposal }, { as: 'owner' });
t('undo puts it back', !(await api.op('eighty-six.list', {}, { as: 'owner' })).active.some((r) => r.item === tea.id), null);
// Automatic within the guard.
await api.op('settings.autonomy', { kind: 'menu', mode: 'auto' }, { as: 'owner' });
const small = await api.op('items.change', { item: tea.id, price: '5.25' }, { as: 'agent' });
t('automatic within the 10% guard applies at once', small.proposed !== true && (await api.op('items.get', { item: tea.id }, { as: 'owner' })).prices.default === 525, small);
const big = await api.op('items.change', { item: tea.id, price: '9.00' }, { as: 'agent' });
t('outside the guard it becomes a proposal with the reason', big.proposed === true && JSON.stringify(big.preview.notes).indexOf('guard') >= 0, big);
const auto86 = await api.op('eighty-six.set', { item: tea.id, back: 'manual' }, { as: 'agent' });
t('an 86 without a return time stays a proposal', auto86.proposed === true, auto86);
await api.op('settings.autonomy', { kind: 'menu', mode: 'propose' }, { as: 'owner' });
for (const id of [big.proposal, auto86.proposal]) await api.op('proposals.dismiss', { proposal: id }, { as: 'owner' });
// Deny ops.
for (const [op, params] of [
  ['items.delete', { item: draft.id }],
  ['items.archive', { item: draft.id }],
  ['categories.delete', { category: drinks.id }],
  ['modifiers.delete-group', { group: size.id }],
  ['menus.delete', { menu: lunchMenu.id }],
  ['menu.export', {}],
  ['stations.remove', { station: bar.id }],
  ['menu-imports.discard', { import: 'aaaaaaaaaaaaaaa' }],
]) {
  const r = await api.call(op, params, { as: 'agent' });
  t(`your AI agent is refused ${op}`, r.status === 403 && r.body.code === 'agent_not_permitted', r.body);
}
const liveGroup = await api.call('modifiers.update-group', { group: size.id, name: 'Sizes' }, { as: 'agent' });
t('a group live items use changes by proposal', liveGroup.status === 409 && liveGroup.body.code === 'live_group', liveGroup.body);
const gprop = await api.op('modifiers.change', { group: size.id, options: [{ id: regular, name: 'Regular', price: '0' }, { id: large, name: 'Large', price: '2.50' }] }, { as: 'agent' });
t('modifiers.change is a proposal with the options before and after', gprop.proposed === true && gprop.preview.fields.some((f) => f.name === 'options'), gprop);
await api.op('proposals.dismiss', { proposal: gprop.proposal }, { as: 'owner' });
const mprop = await api.op('menus.add', { name: 'Brunch', windows: [{ days: [6, 7], from: '09:00', to: '13:00' }] }, { as: 'agent' });
t('a new menu from your AI agent is a proposal', mprop.proposed === true, mprop);
await api.op('proposals.dismiss', { proposal: mprop.proposal }, { as: 'owner' });

/* -------------------------------------------- permissions on devices */
const srvUpd = await api.call('items.update', { item: tea.id, price: '1.00' }, { as: 'device:register' });
t('a server cannot change items', srvUpd.status === 403, srvUpd.body);
const srvState = await api.call('menu.state', {}, { as: 'device:register' });
t('menu.state is back office only', srvState.status === 403 && srvState.body.code === 'not_on_device', srvState.body);
const su = await api.op('auth.signup', { name: 'Lee Line', email: 'lee@restaurant.test', password: 'demo-pass-1' }, { as: 'anon' });
t('a local sign-up joins with the lowest role', su.status === 'active', su);
const leeAdd = await api.call('items.add', { name: 'Nope', category: 'Mains', price: '1.00' }, { as: 'lee@restaurant.test' });
t('a member without menu edit is refused', leeAdd.status === 403, leeAdd.body);
const leeRead = await api.call('menu.state', {}, { as: 'lee@restaurant.test' });
t('the same member reads the menu', leeRead.status === 200, leeRead.body && leeRead.body.code);

/* ------------------------------------------------- menu file imports */
const png = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
const mi = await upload('menu-imports.add', { note: 'Drinks page only' }, { field: 'file', name: 'menu-board.png', type: 'image/png', content: png });
t('uploading a menu asks your AI agent once', mi.status === 200 && mi.body.asked === true && mi.body.ask && mi.body.ask.open === true && mi.body.ask.request !== '' && mi.body.kind === 'photo', mi.body);
const impId = mi.body.id;
const retryOpen = await api.call('agent.retry', { job: 'menu_import', record: impId }, { as: 'owner' });
t('asking again while open is refused', retryOpen.status === 409 && retryOpen.body.code === 'ask_open', retryOpen.body);
const bad = await upload('menu-imports.add', {}, { field: 'file', name: 'notes.exe', type: 'application/octet-stream', content: 'x' });
t('an unknown file kind is refused', bad.status === 400, bad.body);
const file = await api.op('menu-imports.file', { import: impId }, { as: 'agent' });
t('your AI agent gets the file path', typeof file.path === 'string' && file.path.endsWith('.png'), file);
await api.op('menu-imports.start', { import: impId }, { as: 'agent' });
const d1 = await api.op('items.add', { import: impId, category: 'Drinks', name: 'Lime juice', price: '6.00' }, { as: 'agent' });
const d2 = await api.op('items.add', { import: impId, category: 'Smoothies', name: 'Mango smoothie', price: '12.00', diets: ['vegan'] }, { as: 'agent' });
const fin = await api.op('menu-imports.finish', { import: impId, summary: '2 items in 2 categories' }, { as: 'agent' });
t('finishing closes the ask with the summary', fin.status === 'done' && fin.ask.open === false && fin.ask.outcome === 'done' && fin.drafts === 2, fin);
const gi = await api.op('menu-imports.get', { import: impId }, { as: 'owner' });
t('the review lists the drafts', gi.draft_items.length === 2 && gi.draft_items.every((d) => d.status === 'draft' && d.agent_made), gi.draft_items);
const pubAll = await api.op('items.publish', { items: [d1.id, d2.id] }, { as: 'owner' });
t('a person publishes the drafts in one go', pubAll.count === 2, pubAll);
const notes = await api.op('notifications.list', {}, { as: 'owner' });
t('the uploader is told', JSON.stringify(notes).indexOf('menu-board.png') >= 0, null);
const again = await api.op('agent.retry', { job: 'menu_import', record: impId }, { as: 'owner' });
t('after it ended a person asks again once (sent now or after the cooldown)', (again.asked === true || again.ask.waiting === true) && again.ask.open === true, again);
const againOpen = await api.call('agent.retry', { job: 'menu_import', record: impId }, { as: 'owner' });
t('and not twice', againOpen.status === 409, againOpen.body);
// Unanswered for 24 hours: Retry fires once.
const mi2 = await upload('menu-imports.add', {}, { field: 'file', name: 'menu.pdf', type: 'application/pdf', content: '%PDF-1.4' });
await api.op('menutest.age-ask', { job: 'menu_import', record: mi2.body.id, hours: 25 }, { as: 'owner' });
const g2 = await api.op('menu-imports.get', { import: mi2.body.id }, { as: 'owner' });
t('an ask unanswered for 24 hours offers Retry', g2.ask.unanswered === true && g2.ask.can_retry === true, g2.ask);
const r24 = await api.op('agent.retry', { job: 'menu_import', record: mi2.body.id }, { as: 'owner' });
t('Retry after 24 hours fires once', r24.asked === true || r24.ask.waiting === true, r24);
const fl = await api.op('menu-imports.fail', { import: mi2.body.id, reason: 'The PDF has no text and the scan is blank' }, { as: 'agent' });
t('fail closes the ask with the reason', fl.status === 'failed' && fl.ask.open === false && fl.result.reason !== '', fl);
const disc = await api.op('menu-imports.discard', { import: mi2.body.id }, { as: 'owner' });
t('discard removes the file', disc.deleted === mi2.body.id, disc);
const agentUp = await upload('menu-imports.add', {}, { field: 'file', name: 'agent.png', type: 'image/png', content: png }, 'agent');
t('a file your AI agent adds does not ask itself', agentUp.status === 200 && agentUp.body.asked === false && agentUp.body.ask === null, agentUp.body);

/* ------------------------------------------------------------- photos */
const ph = await upload('items.set-photo', { item: tea.id }, { field: 'photo', name: 'tea.png', type: 'image/png', content: png });
t('a person sets a photo', ph.status === 200 && typeof ph.body.photo === 'string' && ph.body.photo.endsWith('.png'), ph.body);
const got = await fetch(api.base + '/api/ops/items/photo?item=' + tea.id, { headers: { authorization: api.tokens.get('owner@restaurant.test'), Origin: api.base } });
t('the photo streams to a person', got.status === 200 && (got.headers.get('content-type') || '').startsWith('image/png'), got.status);
const dev = api.devices.get('register');
const gotDev = await fetch(api.base + '/api/ops/items/photo?item=' + tea.id, { headers: { 'X-RO-Device': dev.token, 'X-RO-Session': dev.session, Origin: api.base } });
t('and to a paired register', gotDev.status === 200, gotDev.status);
const agentPhoto = await upload('items.set-photo', { item: tea.id }, { field: 'photo', name: 'tea.png', type: 'image/png', content: png }, 'agent');
t('your AI agent does not set photos of items on sale', agentPhoto.status === 409, agentPhoto.body);
const badPhoto = await upload('items.set-photo', { item: tea.id }, { field: 'photo', name: 'tea.gif', type: 'image/gif', content: 'GIF89a' });
t('only JPEG, PNG or WebP photos', badPhoto.status === 400, badPhoto.body);
const gridPhoto = (await api.op('menu.grid', {}, { as: 'owner' })).items.find((i) => i.id === tea.id);
t('the grid names the photo', gridPhoto && gridPhoto.photo !== '', gridPhoto);
const rm = await api.op('items.set-photo', { item: tea.id, remove: true }, { as: 'owner' });
t('a person removes the photo', rm.photo === '', rm);

/* ------------------------------------------- archive, delete, reorder */
const delLive = await api.call('items.delete', { item: tea.id }, { as: 'owner' });
t('an item that was on sale cannot be deleted', delLive.status === 409 && delLive.body.code === 'was_live', delLive.body);
const dupl = await api.op('items.duplicate', { item: burger.id, name: 'Burger copy' }, { as: 'owner' });
const delDraft = await api.op('items.delete', { item: dupl.id }, { as: 'owner' });
t('a never-sold draft is deleted', delDraft.deleted === 1, delDraft);
const arch = await api.op('items.archive', { item: lunch.id }, { as: 'owner' });
const g3 = await api.op('menu.grid', {}, { as: 'owner' });
t('archived items leave the grid', arch.count === 1 && !g3.items.some((i) => i.id === lunch.id), arch);
await api.op('items.restore', { item: lunch.id }, { as: 'owner' });
const cats = (await api.op('categories.list', {}, { as: 'owner' })).categories;
await api.op('categories.reorder', { categories: cats.map((c) => c.id).reverse() }, { as: 'owner' });
const cats2 = (await api.op('categories.list', {}, { as: 'owner' })).categories;
t('categories reorder', cats2[0].id === cats[cats.length - 1].id, cats2.map((c) => c.name));
const delCat = await api.call('categories.delete', { category: drinks.id }, { as: 'owner' });
t('a category with items is not deleted', delCat.status === 409, delCat.body);
const srch = await api.op('search.query', { q: 'burg' }, { as: 'owner' });
t('search finds items', srch.some((r) => r.kind === 'item' && r.id === burger.id && r.to === '#/menu/items/' + burger.id), srch);
const guide = await api.op('app.guide', { topic: 'menu' }, { as: 'agent' });
t('the guide has the menu section', guide.text.indexOf('items.change') >= 0, null);
const recipe = await api.op('app.guide', { topic: 'menu_import' }, { as: 'agent' });
t('the menu_import recipe', recipe.text.indexOf('menu-imports.finish') >= 0, null);

done('flows');
