/**
 * The agent surface (agent-surface builder, 2026-11-19).
 *
 *   node surface.mjs <app dir> <port>
 *
 * On a running scratch instance that is set up and has a menu with a
 * modifier group (the trial seed: RO_APP=<app> RO_PORT=<port>
 * RO_STATE=<file> node ../i18n/seed.mjs on a fresh database, with the
 * framework's events.json, not a scratch one), as your AI agent
 * through the app's own routes:
 *   - app.guide: the root under 6,000 characters with the topics; an op topic
 *     with its params; people_only; map; the phone recipes; a job recipe with
 *     its task steps;
 *   - money params as numbers or text; notes for what the server filled in or
 *     ignored; short write answers unless --full true; usage on a bad param;
 *   - compact reads: menu.grid --q, menu.state --fields, availability --time
 *     with table labels, schedule.week with names and the thin forecast,
 *     labour.settings without every country, recipes.get without allergen names;
 *   - checks.open with an item and its choices by name;
 *   - roster.update-many (drafts only);
 *   - asks: the delivering op closes a person's ask with a readable result;
 *     agent.ask-end closes one that needs a person; inbox.route --record of
 *     any module; the trigger payload carries the note and the outlet when
 *     events.json declares them;
 *   - a small text upload comes back inline.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { t, done } from './harness.mjs';

const APP = process.argv[2];
const PORT = Number(process.argv[3] || 3258);
if (!APP) throw new Error('usage: node surface.mjs <app dir> <port>');
const { client } = await import('file:///' + join(APP, 'tools', 'dev', 'api.mjs').replace(/\\/g, '/'));
const api = client({ port: PORT, app: APP });
const A = { as: 'agent' };
const O = { as: 'owner' };
const len = (x) => JSON.stringify(x).length;
const stamp = Date.now().toString(36);

const outlets = await api.op('outlets.list', {}, O);
const outlet = (Array.isArray(outlets) ? outlets : outlets.outlets)[0].id;

// ---------------------------------------------------------------- guide
const g = await api.op('app.guide', {}, A);
t('guide: root under 6,000 characters', len(g) < 6000, len(g));
t('guide: root lists the topics', Array.isArray(g.topics) && g.topics.indexOf('people_only') >= 0 && g.topics.indexOf('recipe_draft') >= 0);
t('guide: root says how to call an op in full', /a2app <app> items items\.add/.test(g.text) && /tasks progress/.test(g.text) && /tasks complete/.test(g.text));
const gOp = await api.op('app.guide', { topic: 'proposals.create' }, A);
t('guide: an op topic shows its params and the items shape', /--items/.test(gOp.text) && /"op"/.test(gOp.text) && /"params"/.test(gOp.text) && gOp.topics === undefined, gOp.text.slice(0, 300));
const gPeople = await api.op('app.guide', { topic: 'people_only' }, A);
t('guide: people_only names checks.pay and the hand-over', /checks\.pay/.test(gPeople.text) && /inbox\.route --op/.test(gPeople.text));
const gMap = await api.op('app.guide', { topic: 'map' }, A);
t('guide: the map lists every group with ops (register: days, shifts, sales; floor: tables) and the module of a group that is not one itself', ['days', 'sales', 'tables', 'reviews'].every((g) => new RegExp('\\b' + g + '( \\(module [a-z-]+\\))?: ').test(gMap.text)) && /days \(module sales\): /.test(gMap.text));
const gPhone = await api.op('app.guide', { topic: 'phone_order' }, A);
t('guide: the phone order recipe', /checks\.open/.test(gPhone.text) && /menu\.grid --mode takeaway --q/.test(gPhone.text));
const gBook = await api.op('app.guide', { topic: 'phone_booking' }, A);
t('guide: the phone booking recipe', /bookings\.availability/.test(gBook.text) && /--time/.test(gBook.text) && /bookings\.create/.test(gBook.text));
const gJob = await api.op('app.guide', { topic: 'recipe_draft' }, A);
t('guide: a job recipe has the task steps, the shapes and the delivering op', /tasks next/.test(gJob.text) && /tasks progress/.test(gJob.text) && /recipes\.save --item \{item_id\}/.test(gJob.text) && /tasks complete/.test(gJob.text) && /agent\.ask-end/.test(gJob.text) && /"stock_item"/.test(gJob.text));
const gArea = await api.op('app.guide', { topic: 'menu' }, A);
t('guide: an area lists its groups with people-only ops', /items: /.test(gArea.text) && /people only: /.test(gArea.text));

// ---------------------------------------------------------------- params, notes, answers
const cat = JSON.parse(readFileSync(join(APP, 'tools', 'operations.catalog.json'), 'utf8'));
const addDecl = cat.operations.find((o) => o.name === 'items.add');
t('operations.catalog.json: items.add --price is a number for the framework guard', addDecl.params.price.type === 'number', addDecl.params.price);
t('operations.catalog.json: writes take --full; delivering ops take --result', addDecl.params.full !== undefined && cat.operations.find((o) => o.name === 'recipes.save').params.result !== undefined);
t('operations.catalog.json: agent.ask-end and roster.update-many are declared', cat.operations.some((o) => o.name === 'agent.ask-end') && cat.operations.some((o) => o.name === 'roster.update-many'));
const menu = await api.op('menu.state', { fields: 'categories' }, A);
const drinks = menu.categories.find((c) => /drink/i.test(c.name));
const add1 = await api.op('items.add', { name: 'Teh Halia ' + stamp, category: drinks ? drinks.name : menu.categories[0].name, price: 5 }, A);
t('money: --price as a number', add1.id && add1.status === 'draft', add1);
const add2 = await api.op('items.add', { name: 'Kopi Peng ' + stamp, category: drinks ? drinks.name : menu.categories[0].name, price: '5.90' }, A);
t('money: --price as text', add2.id && add2.status === 'draft', add2);
t('notes: the tax class and station a draft took', Array.isArray(add1.notes) && add1.notes.some((n) => /Tax class/.test(n)) && add1.notes.some((n) => /station/.test(n)), add1.notes);
if (drinks) {
  const got = await api.op('items.get', { item: add1.id }, A);
  t('a draft in Drinks takes the tax class the drinks carry', got.tax_class_code === 'drink', got.tax_class_code);
}
const bad = await api.call('items.add', { name: 'x', category: 'y', prise: 1 }, A);
t('a wrong param answers every param of the op', bad.status === 400 && /takes --name \(required\)/.test(bad.body.message) && /app\.guide --topic items\.add/.test(bad.body.message), bad.body.message);

// ---------------------------------------------------------------- compact reads
const grid = await api.op('menu.grid', { mode: 'takeaway', q: 'nasi lemak' }, A);
t('menu.grid --q: matching items with their groups and options inside', grid.items.length >= 1 && grid.items.every((i) => /nasi lemak/i.test(i.name)) && len(grid) < 2500, len(grid));
const withGroups = grid.items.find((i) => Array.isArray(i.groups) && i.groups.length > 0);
t('menu.grid --q: options sit inside their groups', withGroups && Array.isArray(withGroups.groups[0].options) && withGroups.groups[0].options[0].name !== undefined);
const gridAll = await api.op('menu.grid', { mode: 'takeaway' }, A);
t('menu.grid for the agent: under 6,000 characters', len(gridAll) < 6000, len(gridAll));
const st = await api.op('menu.state', { fields: 'categories,modifier_groups,tax_classes' }, A);
t('menu.state --fields: only those parts', st.categories && st.modifier_groups && st.tax_classes && st.items === undefined && st.allergens === undefined && len(st) < 3000, Object.keys(st));
const stAll = await api.op('menu.state', {}, A);
t('menu.state for the agent: under 8,000 characters', len(stAll) < 8000, len(stAll));
const day = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
const av = await api.op('bookings.availability', { day: day, party: 2, time: '20:00' }, A);
t('availability --time: the hour around it with table labels', Array.isArray(av.slots) && av.slots.every((s) => s.time >= '19:00' && s.time <= '21:00') && av.slots.some((s) => s.tables.some((x) => x.label)), JSON.stringify(av).slice(0, 300));
const week = await api.op('schedule.week', {}, A);
// The agent's default is a summary since agent polish (2026-11-20); --shifts true lists the shifts.
const weekShifts = await api.op('schedule.week', { shifts: true }, A);
t('schedule.week: shifts carry names; strip says whether the forecast is thin', Array.isArray(weekShifts.shifts) && weekShifts.shifts.every((s) => s.staff_name !== undefined) && week.strip && week.strip.forecast_days_with_data !== undefined, JSON.stringify(week.strip || {}).slice(0, 200));
t('schedule.week for the agent: under 6,500 characters', len(week) < 6500, len(week));
const lab = await api.op('labour.settings', {}, A);
t('labour.settings for the agent: no list of every country', lab.countries === undefined && len(lab) < 2500, len(lab));
const rl = await api.op('recipes.list', {}, A);
const someDish = (rl.dishes || rl.items || []).find((x) => x.item) || null;
if (someDish) {
  const rg = await api.op('recipes.get', { item: someDish.item }, A);
  t('recipes.get for the agent: no allergen names list', rg.allergen_names === undefined, Object.keys(rg));
}

// ---------------------------------------------------------------- phone order by name
const nl = grid.items[0];
const opt = nl.groups && nl.groups[0] ? nl.groups[0].options[nl.groups[0].options.length - 1] : null;
const open = await api.call('checks.open', { mode: 'takeaway', name: 'Mr Tan ' + stamp, note: 'Pick up 12:30', lines: JSON.stringify([{ item: nl.name, qty: 1, mods: opt ? [{ option: opt.name }] : [] }]) }, A);
t('checks.open: an item and its choice by name', open.status === 200 && open.body.id && (open.body.total_minor || 0) > 0, open.body);
t('checks.open for the agent: a short answer', open.status === 200 && len(open.body) < 1500, len(open.body));
const full = await api.call('checks.add-lines', { check: open.body.id, lines: JSON.stringify([{ item: nl.id, qty: 1, mods: opt ? [opt.id] : [] }]), full: true }, A);
t('--full true: the whole check', full.status === 200 && Array.isArray(full.body.lines || (full.body.check && full.body.check.lines)), full.body && full.body.message);
const nope = await api.call('checks.open', { mode: 'takeaway', lines: JSON.stringify([{ item: 'No Such Dish ' + stamp, qty: 1 }]) }, A);
t('checks.open: an unknown name says how to find it', nope.status === 404 && /menu\.grid --q/.test(nope.body.message), nope.body.message);

// ---------------------------------------------------------------- roster.update-many
const nextWeek = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
await api.op('schedule.copy', { week: nextWeek, from: new Date(Date.now() - 0).toISOString().slice(0, 10) }, A).catch(() => null);
const nw = await api.op('schedule.week', { week: nextWeek, shifts: true }, A);
const drafts = (nw.shifts || []).filter((s) => !s.status || s.status === 'draft').slice(0, 2);
if (drafts.length === 2) {
  const many = await api.call('roster.update-many', { shifts: JSON.stringify(drafts.map((s) => ({ shift: s.id, end: '18:30' }))) }, A);
  t('roster.update-many: two drafts in one call', many.status === 200 && many.body.changed === 2, many.body);
} else {
  const r1 = await api.call('roster.add', { day: nextWeek, start: '10:00', end: '18:00', role: 'cook' }, A);
  const r2 = await api.call('roster.add', { day: nextWeek, start: '11:00', end: '19:00', role: 'cook' }, A);
  const many = await api.call('roster.update-many', { shifts: JSON.stringify([{ shift: r1.body.id, end: '18:30' }, { shift: r2.body.id, end: '19:30' }]) }, A);
  t('roster.update-many: two drafts in one call', many.status === 200 && many.body.changed === 2, many.body);
}
const pub = (weekShifts.shifts || []).find((s) => !s.status);
if (pub && week.status === 'published') {
  const no = await api.call('roster.update-many', { shifts: JSON.stringify([{ shift: pub.id, end: '18:30' }]) }, A);
  t('roster.update-many: a published shift is refused', no.status === 409 || no.status === 403, no.body);
}

// ---------------------------------------------------------------- asks and results
const dish = (await api.op('items.list', { status: 'live', limit: 5 }, O)).items.find((i) => i.id) || null;
const ask = await api.call('recipes.ask', { item: dish.id, note: 'One portion please ' + stamp }, O);
t('a person asks for a recipe', ask.status === 200, ask.body);
const stock = await api.op('stock.items', { limit: 2 }, A);
const si = (stock.items || [])[0];
const saved = await api.op('recipes.save', { item: dish.id, yield_qty: 1, status: 'live', lines: JSON.stringify([si ? { stock_item: si.id, qty: 0.1, unit: si.count_unit } : { name: 'Rice', qty: 100, unit: 'g' }, { name: 'Pandan leaf ' + stamp, qty: 2, unit: 'g' }]) }, A);
t('recipes.save --status live from the agent: saved as a draft, and the notes say so', saved.status === 'draft' && Array.isArray(saved.notes) && saved.notes.some((n) => /draft/.test(n)), saved);
const after = await api.op('recipes.get', { item: dish.id }, O);
t('the delivering op closed the ask with cost, margin and what is missing', after.ask && after.ask.ended_at !== '' && /a portion/.test(after.ask.result) && /without a cost yet/.test(after.ask.result), after.ask);
const again = await api.call('recipes.save', { item: dish.id, yield_qty: 1, lines: JSON.stringify([{ name: 'Rice', qty: 100, unit: 'g' }]) }, A);
t('calling the delivering op again after the ask closed does no harm', again.status === 200);

const camp = await api.op('campaigns.ask', { outlet: outlet, name: 'Quiet lunch ' + stamp, note: 'Fill Tuesday lunch' }, O);
const cid = (camp.campaign && camp.campaign.id) || camp.id;
t('a person asks for a campaign', !!cid, camp);
const cs = await api.op('campaigns.save', { campaign: cid, channel: 'sms', body: 'Hi {first_name}, lunch at {outlet} on Tuesday?', audience: JSON.stringify({ preset: 'all' }) }, A);
t('campaigns.save: an unknown audience preset is named in the notes', Array.isArray(cs.notes) && cs.notes.some((n) => /everyone/.test(n)), cs.notes);
const cg = await api.op('campaigns.get', { campaign: cid }, A);
t('campaigns.get: blockers and can_send, and a cost note when no price is set', cg.live && Array.isArray(cg.live.blockers) && typeof cg.live.can_send === 'boolean' && (cg.live.cost_minor !== null || cg.live.cost_note !== ''), cg.live && { blockers: cg.live.blockers, can_send: cg.live.can_send, cost_note: cg.live.cost_note });
if (cg.live && cg.live.can_send === false) {
  const route = await api.call('inbox.route', { op: 'campaigns.send', record: cid, request: 'Campaign ' + stamp + ' cannot be sent: ' + cg.live.blockers.map((b) => b.message).join(' ') }, A);
  t('inbox.route --record takes a campaign id', route.status === 200 && route.body.link !== undefined, route.body);
  const end = await api.call('agent.ask-end', { job: 'campaign_draft', record: cid, reason: 'Not sendable yet: ' + cg.live.blockers.map((b) => b.message).join(' ') }, A);
  t('agent.ask-end closes the ask with the reason', end.status === 200 && end.body.ended === true && end.body.ask.outcome === 'needs_person', end.body);
  const end2 = await api.call('agent.ask-end', { job: 'campaign_draft', record: cid, reason: 'again' }, A);
  t('agent.ask-end again: already closed, nothing changes', end2.status === 200 && end2.body.ended === false, end2.body);
  const notes = await api.op('notifications.list', {}, O);
  t('the person who asked is told why', (notes.notifications || []).some((n) => /needs a person/.test(n.title)), (notes.notifications || []).slice(0, 2).map((n) => n.title));
}
const endPerson = await api.call('agent.ask-end', { job: 'campaign_draft', record: cid, reason: 'x' }, O);
t('agent.ask-end is for your AI agent', endPerson.status === 403, endPerson.body);

// the trigger payload: note and outlet, when events.json declares them
const events = JSON.parse(readFileSync(join(APP, 'events.json'), 'utf8')).events || [];
const declares = (events.find((e) => e.type === 'recipe_draft') || {}).payload || {};
if (declares.note !== undefined && declares.outlet !== undefined) {
  const r = await fetch('http://127.0.0.1:' + PORT + '/api/_a2app/tasks', { headers: { 'X-A2App-Token': readFileSync(join(APP, '.agent-token'), 'utf8').trim() } });
  const tasks = (await r.json()).tasks || [];
  // A task carries what the app fired as request.payload (the framework's task envelope).
  const payloadOf = (x) => (x.request && x.request.payload) || {};
  const mine = tasks.find((x) => x.request && x.request.capability === 'recipe_draft' && payloadOf(x).item_id === dish.id);
  t('the task payload carries the note and the outlet', mine !== undefined && /One portion please/.test(payloadOf(mine).note || '') && payloadOf(mine).outlet === outlet, mine || tasks.map((x) => x.request));
} else {
  console.log('note: events.json does not declare note and outlet yet (run tools/framework.mjs); the payload check waits for it');
}

// ---------------------------------------------------------------- inline text uploads
const csv = 'category,name,price\nRice & Noodles,Laksa Penang,17.90\n';
const login = await api.login('owner@restaurant.test');
const fd = new FormData();
fd.set('outlet', outlet);
fd.set('note', 'test ' + stamp);
fd.set('file', new Blob([csv], { type: 'text/csv' }), 'dishes-' + stamp + '.csv');
const up = await fetch(api.base + '/api/ops/menu-imports/add', { method: 'POST', headers: { Origin: api.base, authorization: login.token }, body: fd });
const upBody = await up.json();
const impId = (upBody.import && upBody.import.id) || upBody.id;
t('a person uploads a small CSV menu', up.status === 200 && !!impId, upBody);
if (impId) {
  const file = await api.op('menu-imports.file', { import: impId }, A);
  t('menu-imports.file: a small text file comes back inline', file.content === csv, Object.keys(file));
  await api.call('menu-imports.fail', { import: impId, reason: 'test only' }, A);
}

done('agent surface');
