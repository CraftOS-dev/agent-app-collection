// Agent polish (after agent trial 2), end to end on a fresh database (no scratch hooks):
//   1. summary modes for your AI agent: schedule.week, timesheets.period, variance.report,
//      checks.get, proposals.list, stock.items, agent.triggers (and the detail on request)
//   2. recipe_draft on a dish with a live recipe: recipes.change proposes, names the dish and
//      closes the ask with the cost, food cost and margin before and after and what changed
//   3. days.briefing-save keeps --result; without it the person reads the whole briefing
//   4. stale tasks: the first op of a job answers already_done with the request id; a write that
//      starts the work changes nothing; a second ask in the cooldown answers "queued" with when,
//      the same ask again "already on it"
//   5. write answers show the ask as it is after the call (reviews.reply-draft,
//      fiscal.period-save); proposals.create answers your AI agent the same short shape always
//   6. schedule.ask-draft without a week asks for next week
//   7. inbox.route names who it went to: managers only on the staff list (no sign-in) go to the
//      owner and are named; a manager who signs in gets it
//   8. the job recipes: option allergens in menu_import, the summaries in schedule_draft and
//      month_close_review, the live-recipe case and "already done" in recipe_draft
//   node flows.mjs <app dir> <port>     (events.json: the app's own, every trigger declared)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [appDir, portArg] = process.argv.slice(2);
const { client, DEMO } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port: Number(portArg || 3257), app: appDir });
const O = { as: 'owner' };
const A = { as: 'agent' };
const len = (x) => JSON.stringify(x).length;
let pass = 0;
let fail = 0;
const t = (name, ok, detail) => {
  if (ok) pass++;
  else fail++;
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || detail === undefined ? '' : ' :: ' + JSON.stringify(detail).slice(0, 500)));
};
const token = readFileSync(join(appDir, '.agent-token'), 'utf8').trim();
async function tasks() {
  const r = await fetch(api.base + '/api/_a2app/tasks', { headers: { 'X-A2App-Token': token, accept: 'application/json' } });
  return (await r.json()).tasks || [];
}
const D = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);

const st = await api.op('setup.status', {}, { as: 'anon' });
if (!st.needed) throw new Error('reset the database first');
const s = await api.setup();
const outlet = s.outlet.id;
const today = (await api.op('app.shell', {}, O)).today || new Date().toISOString().slice(0, 10);

// A small restaurant: two managers on the staff list only (no sign-in), two servers, a menu, stock.
const staff = {};
for (const [name, role, pin] of [['Farid Hassan', 'manager', '3307'], ['Mei Ling Tan', 'manager', '6878'], ['Daniel Lee', 'server', '6120'], ['Siti Hajar', 'server', '9691']]) staff[name] = await api.op('staff.add', { name, role, pin, outlets: [outlet], pay: { type: 'hourly', rate_minor: 1200, currency: 'MYR' } }, O);
const stations = (await api.op('stations.list', { outlet }, O)).stations;
const kitchen = stations.find((x) => x.kind === 'prep');
const cat = await api.op('categories.add', { name: 'Mains', station: kitchen.id, course: 'mains' }, O);
const dish = await api.op('items.add', { name: 'Mee Goreng Mamak', category: cat.id, price: '21.90', tax_class: 'food', status: 'live' }, O);
const dish2 = await api.op('items.add', { name: 'Nasi Lemak', category: cat.id, price: '18.00', tax_class: 'food', status: 'live' }, O);
const add = (p) => api.op('stock-edit.add', Object.assign({ outlet }, p), O);
const noodles = await add({ name: 'Yellow noodles', count_unit: 'kg', cost: '6.00', category: 'Dry goods', storage: 'Dry' });
const egg = await add({ name: 'Eggs', count_unit: 'each', cost: '0.50', category: 'Dairy', storage: 'Walk-in' });

/* ------------------------------------------------------------ 1. summary modes */

// schedule.week: next week with a shift short of its break and one past daily overtime.
const nextMon = (await api.op('schedule.week', { outlet, week: D(today, 7) }, O)).week;
await api.op('roster.add', { outlet, staff: staff['Daniel Lee'].id, day: nextMon, start: '10:00', end: '16:30', break_min: 0 }, O);
await api.op('roster.add', { outlet, staff: staff['Siti Hajar'].id, day: D(nextMon, 1), start: '09:00', end: '19:00', break_min: 30 }, O);
await api.op('roster.add', { outlet, staff: staff['Farid Hassan'].id, day: D(nextMon, 2), start: '11:00', end: '15:00', break_min: 0 }, O);
await api.op('roster.add', { outlet, role: 'server', day: D(nextMon, 3), start: '17:00', end: '22:00' }, O);
const sw = await api.op('schedule.week', { outlet, week: nextMon }, A);
t('1 schedule.week for the agent: a summary without the shift list', sw.shifts === undefined && sw.totals && sw.totals.shifts === 4 && sw.totals.open === 1 && Array.isArray(sw.by_day) && sw.by_day.length === 7 && Array.isArray(sw.by_role) && sw.more, Object.keys(sw));
t('1 the summary names each warned shift by id with its rule', sw.totals.warned_shifts >= 2 && sw.warnings.some((l) => /Needs a 30 m break/.test(l)) && sw.warnings.some((l) => /overtime after 8 h/.test(l)) && sw.warnings.every((l) => /^[a-z0-9]{15} \d{4}-\d{2}-\d{2} /.test(l)), sw.warnings);
t('1 totals by day and role add up (hours of paid time)', sw.by_day.reduce((a, d) => a + d.shifts, 0) === 4 && sw.by_role.find((r) => r.role === 'server').shifts === 3 && sw.by_day[0].hours_min === 390, { by_day: sw.by_day.map((d) => [d.day, d.shifts, d.hours_min]), by_role: sw.by_role });
t('1 people keep their ids and costs (the agent drafts with them)', sw.people.some((p) => p.id === staff['Daniel Lee'].id && p.cost_minor !== undefined), sw.people.slice(0, 2));
const swAll = await api.op('schedule.week', { outlet, week: nextMon, shifts: true }, A);
t('1 --shifts true: the shift list with ids and warnings', Array.isArray(swAll.shifts) && swAll.shifts.length === 4 && swAll.shifts.every((x) => x.id && x.staff_name) && swAll.shifts.some((x) => (x.warnings || []).length > 0), swAll.shifts && swAll.shifts.length);
const swDay = await api.op('schedule.week', { outlet, week: nextMon, day: D(nextMon, 1) }, A);
t('1 --day narrows the list to that day', swDay.shifts.length === 1 && swDay.shifts[0].staff_name === 'Siti Hajar', swDay.shifts);
const swStaff = await api.op('schedule.week', { outlet, week: nextMon, shifts: true, staff: 'daniel lee' }, A);
t('1 --staff by name (any case) narrows the list to that person', swStaff.shifts.length === 1 && swStaff.shifts[0].staff_name === 'Daniel Lee', swStaff.shifts);
const swNobody = await api.call('schedule.week', { outlet, week: nextMon, staff: 'Nobody Here' }, A);
t('1 --staff with an unknown name says how to find people', swNobody.status === 404 && /people/.test(swNobody.body.message), swNobody.body);
const swPerson = await api.op('schedule.week', { outlet, week: nextMon }, O);
t('1 a person still reads the whole week (the screen)', Array.isArray(swPerson.shifts) && swPerson.shifts.length === 4 && swPerson.totals === undefined, Object.keys(swPerson));

// timesheets.period: yesterday's punches (a manager keys them in) against a shift.
const yday = D(today, -1);
await api.op('roster.add', { outlet, staff: staff['Daniel Lee'].id, day: yday, start: '10:00', end: '16:00', break_min: 30 }, O);
await api.op('schedule.publish', { outlet, week: yday }, O).catch(() => null);
await api.op('clock.edit', { outlet, staff: staff['Daniel Lee'].id, kind: 'in', at: yday + ' 10:20', reason: 'Clock was down' }, O);
await api.op('clock.edit', { outlet, staff: staff['Daniel Lee'].id, kind: 'out', at: yday + ' 16:05', reason: 'Clock was down' }, O);
await api.op('clock.edit', { outlet, staff: staff['Siti Hajar'].id, kind: 'in', at: yday + ' 17:00', reason: 'Clock was down' }, O);
const ts = await api.op('timesheets.period', { outlet, from: yday, to: yday }, A);
t('1 timesheets.period for the agent: counts, totals, exceptions by code, one row per person', ts.sheets === undefined && ts.counts && ts.totals && ts.totals.paid_min > 0 && ts.exceptions_by_code && Array.isArray(ts.people) && ts.people.length >= 2 && ts.more, Object.keys(ts));
const dan = ts.people.find((p) => p.staff === staff['Daniel Lee'].id);
t('1 a person row: hours, scheduled and exception codes counted', dan && dan.paid_min > 0 && dan.scheduled_min === 330 && dan.exceptions && dan.exceptions.late === 1, dan);
t('1 what holds approval back is listed (a missed clock-out)', ts.approval_blockers.some((x) => /Siti/.test(x)), ts.approval_blockers);
const tsOne = await api.op('timesheets.period', { outlet, from: yday, to: yday, staff: 'Daniel Lee' }, A);
t('1 --staff: that sheet day by day with each exception', Array.isArray(tsOne.sheets) && tsOne.sheets.length === 1 && tsOne.sheets[0].days.length === 1 && tsOne.sheets[0].exceptions.some((x) => x.code === 'late' && /m late/.test(x.text)), tsOne.sheets && tsOne.sheets[0].exceptions);
const tsAll = await api.op('timesheets.period', { outlet, from: yday, to: yday, detail: true }, A);
t('1 --detail true: every sheet day by day', Array.isArray(tsAll.sheets) && tsAll.sheets.length === ts.people.length && tsAll.sheets.every((x) => Array.isArray(x.days)), tsAll.sheets && tsAll.sheets.length);
const tsPerson = await api.op('timesheets.period', { outlet, from: yday, to: yday }, O);
t('1 a person still reads every sheet (the screen)', Array.isArray(tsPerson.sheets) && tsPerson.people === undefined);

// variance.report: two counts with differences on two items.
await api.op('stock-edit.adjust', { item: noodles.id, outlet, qty: 20, reason: 'Opening stock' }, O);
await api.op('stock-edit.adjust', { item: egg.id, outlet, qty: 100, reason: 'Opening stock' }, O);
const cA = await api.op('counts.start', { outlet, name: 'Opening' }, O);
await api.op('counts.enter', { count: cA.id, lines: JSON.stringify([{ stock_item: noodles.id, qty: 20, unit: 'kg' }, { stock_item: egg.id, qty: 100, unit: 'each' }]) }, O);
await api.op('counts.post', { count: cA.id }, O);
await api.op('waste.log', { outlet, item: noodles.id, qty: 1, unit: 'kg', reason: 'dropped' }, O);
const cB = await api.op('counts.start', { outlet, name: 'Week end' }, O);
await api.op('counts.enter', { count: cB.id, lines: JSON.stringify([{ stock_item: noodles.id, qty: 17, unit: 'kg' }, { stock_item: egg.id, qty: 97, unit: 'each' }]) }, O);
await api.op('counts.post', { count: cB.id }, O);
const vr = await api.op('variance.report', { outlet }, A);
t('1 variance.report for the agent: totals, categories, the top items and the rest', vr.ready === true && vr.items === undefined && vr.totals && Array.isArray(vr.top) && vr.top.length === 2 && vr.rest.items === 0 && vr.items_total === 2 && vr.more, Object.keys(vr));
t('1 the top is by absolute variance (noodles 2 kg = 12.00 before eggs 3 = 1.50)', vr.top[0].item === noodles.id && vr.top[0].var_minor === 1200 && vr.top[1].var_minor === 150, vr.top);
const vr1 = await api.op('variance.report', { outlet, limit: 1 }, A);
t('1 --limit 1: one item and what the rest add up to', vr1.top.length === 1 && vr1.rest.items === 1 && vr1.rest.var_minor === 150, vr1.rest);
const vrAll = await api.op('variance.report', { outlet, all: true }, A);
t('1 --all true: every item in full (opening, closing, received)', Array.isArray(vrAll.items) && vrAll.items.length === 2 && vrAll.items[0].opening !== undefined, vrAll.items && vrAll.items[0]);

// checks.get: a check with lines and a choice.
const chk = await api.op('checks.open', { outlet, mode: 'takeaway', name: 'Mr Wong', lines: JSON.stringify([{ item: dish.id, qty: 2, note: 'less spicy' }, { item: dish2.id, qty: 1 }]) }, O);
const cg = await api.op('checks.get', { check: chk.id }, A);
t('1 checks.get for the agent: one short row per line', cg.lines.length === 2 && cg.lines.every((l) => l.id && l.qty && l.name && l.state && typeof l.price_minor === 'number' && l.totals === undefined && l.station === undefined) && cg.lines[0].note === 'less spicy' && cg.lines[0].price_minor === 4380, cg.lines);
t('1 checks.get for the agent: no per-line totals table, money kept', cg.totals && cg.totals.lines === undefined && cg.money && cg.more, cg.totals);
const cgFull = await api.op('checks.get', { check: chk.id, full: true }, A);
t('1 checks.get --full true: every line in full', cgFull.lines[0].totals && cgFull.lines[0].station !== undefined && len(cgFull) > len(cg), [len(cg), len(cgFull)]);

// proposals.list: two proposals from the agent.
await api.op('items.change', { item: dish.id, price: '22.90', why: 'Noodles cost more' }, A);
await api.op('proposals.create', { outlet, title: 'Two prices', why: 'test', items: JSON.stringify([{ op: 'items.change', params: { item: dish2.id, price: '18.90' } }, { op: 'eighty-six.set', params: { item: dish2.id, back: 'end_of_day' } }]) }, A);
const pl = await api.op('proposals.list', {}, A);
t('1 proposals.list for the agent: one row per proposal with its changes in a line', pl.proposals.length === 2 && pl.proposals.every((p) => p.id && p.title && typeof p.changes === 'string' && p.why === undefined) && /MYR 21\.90 to MYR 22\.90|21\.90 to .*22\.90/.test(pl.proposals[0].changes), pl.proposals);
const plO = await api.op('proposals.list', {}, O);
t('1 a person reads proposals in full', Array.isArray(plO.proposals[0].changes));

// stock.items and agent.triggers.
const si = await api.op('stock.items', {}, A);
t('1 stock.items for the agent: short rows', si.items.length === 2 && si.items.every((x) => Object.keys(x).every((k) => ['id', 'name', 'count_unit', 'cost_minor', 'on_hand', 'par', 'below', 'agent_made'].includes(k))), si.items[0]);
const tr = await api.op('agent.triggers', {}, A);
const trText = JSON.stringify(tr);
const keys = (tr.automatic || []).map((a) => a.key);
t('1 agent.triggers for the agent: each automatic switch once, each job once', keys.length > 0 && keys.every((k) => trText.split('"' + k + '"').length - 1 === 1) && tr.jobs.every((j) => j.automatic === undefined || typeof j.automatic === 'string') && new Set(tr.jobs.map((j) => j.job)).size === tr.jobs.length, keys.filter((k) => trText.split('"' + k + '"').length - 1 !== 1));
t('1 agent.triggers names the first op of each job (already done)', tr.jobs.find((j) => j.job === 'briefing_requested').first === 'days.get --day', tr.jobs.find((j) => j.job === 'briefing_requested'));

/* ------------------------------------------- 2. recipe_draft on a live recipe */

await api.op('recipes.save', { item: dish.id, status: 'live', yield_qty: 1, lines: JSON.stringify([{ stock_item: noodles.id, qty: 0.15, unit: 'kg' }]) }, O);
await api.op('recipes.ask', { item: dish.id, note: 'Cost it properly' }, O);
const rs = await api.call('recipes.save', { item: dish.id, yield_qty: 1, lines: JSON.stringify([{ stock_item: noodles.id, qty: 0.15, unit: 'kg' }, { stock_item: egg.id, qty: 1, unit: 'each' }]) }, A);
const liveId = rs.body && rs.body.data && rs.body.data.recipe;
t('2 recipes.save on a live recipe says to propose it with recipes.change and the recipe id', rs.status === 409 && rs.body.code === 'live_recipe' && liveId && rs.body.message.indexOf('recipes.change --recipe ' + liveId) >= 0, rs.body);
const rc = await api.op('recipes.change', { recipe: liveId, yield_qty: 1, lines: JSON.stringify([{ stock_item: noodles.id, qty: 0.15, unit: 'kg' }, { stock_item: egg.id, qty: 1, unit: 'each' }, { name: 'Choy sum', qty: 40, unit: 'g' }]), why: 'Fuller recipe' }, A);
t('2 recipes.change from the agent is a proposal named after the dish', rc.proposed === true && /Mee Goreng Mamak/.test(rc.label), rc);
const rg = await api.op('recipes.get', { item: dish.id }, O);
t('2 the proposal closes the ask (done) with a line the person reads', rg.ask && rg.ask.ended_at !== '' && rg.ask.outcome === 'done', rg.ask);
t('2 the line: cost before and after, food cost and margin, what it adds, what has no cost, where to accept', /Proposed a change to the live recipe of Mee Goreng Mamak: MYR 0\.90 to MYR 1\.40 a portion/.test(rg.ask.result) && /food cost .* to .*, margin .* to .* at MYR/.test(rg.ask.result) && /adds Eggs, Choy sum/.test(rg.ask.result) && /1 without a cost yet \(Choy sum\)/.test(rg.ask.result) && /Inbox/.test(rg.ask.result), rg.ask.result);
console.log('     the person reads: ' + rg.ask.result);
const gd = (await api.op('app.guide', { topic: 'recipe_draft' }, A)).text;
t('2 the recipe_draft recipe covers a live recipe (recipes.change, closes the ask)', /3b\) The dish already has a live recipe/.test(gd) && /recipes\.change --recipe <the live recipe id>/.test(gd), gd.slice(0, 300));

/* ---------------------------------------- 3. the briefing keeps --result */

const ask1 = await api.op('days.ask-briefing', { outlet }, O);
t('4 a person asks: the answer says it was sent', ask1.agent_ask && ask1.agent_ask.state === 'asked', ask1.agent_ask);
const firstReq = ask1.ask ? ask1.ask.request : '';
const bText = 'Thursday was a quiet first day at Bangsar: two takeaway orders and no dine in yet, so there is nothing to compare with. The menu has two dishes live and the noodles recipe now has a proposal waiting. No voids, comps or discounts. Put the remaining dishes live before the weekend and ring up a first table to test the kitchen screen.';
const bs = await api.op('days.briefing-save', { day: ask1.id, text: bText, result: 'Briefing saved: a quiet first day, nothing to compare yet.' }, A);
t('3 --result: the person reads the agent\'s line', bs.ask && bs.ask.result === 'Briefing saved: a quiet first day, nothing to compare yet.', bs.ask);
t('3 the answer shows the ask as it is now (closed), not before the call', bs.ask && bs.ask.open === false && bs.ask.ended_at !== '', bs.ask);

/* --------------------------------------------- 4. stale tasks, queued asks */

const tl = await tasks();
const stale = tl.find((x) => x.status === 'submitted' && x.request && x.request.payload && x.request.payload.day_id === ask1.id);
t('4 the delivered ask leaves its task in the queue (the app cannot end it)', stale && stale.request.payload.request === firstReq, tl.map((x) => [x.request && x.request.capability, x.status]));
const dg = await api.op('days.get', { day: ask1.id }, A);
t('4 the job\'s first op answers already_done with the request id', Array.isArray(dg.already_done) && dg.already_done.some((x) => x.job === 'briefing_requested' && x.request === firstReq && x.outcome === 'done'), dg.already_done);
t('4 its note says how to end the task in one call', (dg.notes || []).some((n) => n.indexOf(firstReq) >= 0 && /tasks complete <task id> --summary "Already done/.test(n)), dg.notes);
const dgO = await api.op('days.get', { day: ask1.id }, O);
t('4 people never see already_done', dgO.already_done === undefined);
const ask2 = await api.op('days.ask-briefing', { outlet, day: ask1.id }, O);
t('4 a second ask in the cooldown: queued, with when it starts', ask2.agent_ask && ask2.agent_ask.state === 'queued' && ask2.agent_ask.starts_in_s > 0 && ask2.agent_ask.starts_in_s <= 130 && /starts in about/.test(ask2.agent_ask.message) && ask2.ask && ask2.ask.waiting === true && ask2.ask.starts_at !== '', ask2.agent_ask);
console.log('     queued: ' + ask2.agent_ask.message);
const ask3 = await api.op('days.ask-briefing', { outlet, day: ask1.id }, O);
console.log('     again: ' + ask3.agent_ask.message);
t('4 asking again while it waits: your AI agent is already on it', ask3.agent_ask && ask3.agent_ask.state === 'already' && /already on it/.test(ask3.agent_ask.message) && ask3.already === true, ask3.agent_ask);
const dg2 = await api.op('days.get', { day: ask1.id }, A);
t('4 an open ask again: no already_done', dg2.already_done === undefined, dg2.already_done);
const long = bText + ' Delivery is not connected yet; connect MakanGo in Channels when the menu is ready.';
const bs2 = await api.op('days.briefing-save', { day: ask1.id, text: long }, A);
t('3 without --result the person reads the whole briefing (not a 300 character cut)', bs2.ask && bs2.ask.result === long && long.length > 300, bs2.ask && bs2.ask.result.length);

// A write that starts the work (menu-imports.start) changes nothing once the ask is closed.
await api.login(DEMO.owner);
const fd = new FormData();
fd.append('note', 'Two dishes');
fd.append('file', new Blob(['name,price\nRoti Canai,3.50\n'], { type: 'text/csv' }), 'menu.csv');
const up = await (await fetch(api.base + '/api/ops/menu-imports/add', { method: 'POST', headers: { Origin: api.base, authorization: api.tokens.get(DEMO.owner) }, body: fd })).json();
const impId = up.id || (up.import && up.import.id);
await api.op('menu-imports.start', { import: impId }, A);
await api.op('menu-imports.finish', { import: impId, summary: '1 draft item' }, A);
const again = await api.op('menu-imports.start', { import: impId }, A);
const imp = await api.op('menu-imports.get', { import: impId }, O);
t('4 menu-imports.start after the import finished: already_done, nothing changed', Array.isArray(again.already_done) && again.already_done[0].job === 'menu_import' && /Nothing changed/.test(again.message) && (imp.status || (imp.import && imp.import.status)) === 'done', { again, status: imp.status || (imp.import && imp.import.status) });

/* -------------------------------------- 5. write answers show the ask as it is */

await api.op('reviews.source-save', { platform: 'google', public_url: 'https://g.page/r/demo/review' }, O);
const google = (await api.op('reviews.sources', {}, O)).sources.find((x) => x.platform === 'google');
await api.op('reviews.import', { source: google.id, items: [{ ext_id: 'k1', author: 'Kenneth W.', rating: 2, text: 'Waited 50 minutes for our mains' }] }, A);
const rev = (await api.op('reviews.list', {}, O)).reviews.find((x) => x.ext_id === 'k1');
await api.op('reviews.ask-draft', { review: rev.id }, O);
const rd = await api.call('reviews.reply-draft', { review: rev.id, text: 'Thank you for telling us, Kenneth, and we are sorry about the wait.', full: true }, A);
const asksIn = (x, out = []) => {
  if (x && typeof x === 'object') {
    if (typeof x.job === 'string' && typeof x.open === 'boolean' && x.asked_at !== undefined) out.push(x);
    for (const v of Object.values(x)) asksIn(v, out);
  }
  return out;
};
const rdAsks = asksIn(rd.body).filter((x) => x.job === 'review_reply_draft');
t('5 reviews.reply-draft answers the ask closed (open false, done)', rd.status === 200 && rdAsks.length > 0 && rdAsks.every((x) => x.open === false && x.outcome === 'done'), rdAsks);
const month = D(today, -40).slice(0, 7);
const pa = await api.call('fiscal.period-ask', { outlet, month }, O);
if (pa.status === 200) {
  const ps = await api.call('fiscal.period-save', { period: pa.body.id, items: JSON.stringify([{ area: 'days', state: 'done', text: 'Every day of the month is closed' }]), summary: 'Nothing waits.', full: true }, A);
  const psAsks = asksIn(ps.body).filter((x) => x.job === 'month_close_review');
  t('5 fiscal.period-save answers the ask closed (open false, done)', ps.status === 200 && psAsks.length > 0 && psAsks.every((x) => x.open === false && x.outcome === 'done'), psAsks);
} else t('5 fiscal.period-ask on a fresh outlet', false, pa.body);
const small = await api.op('proposals.create', { outlet, title: 'One price', why: 'test', items: JSON.stringify([{ op: 'items.change', params: { item: dish2.id, price: '19.90' } }]) }, A);
const bigItems = [];
for (let i = 0; i < 9; i++) bigItems.push({ op: 'items.change', params: { item: (await api.op('items.add', { name: 'Dish ' + i, category: cat.id, price: '10.00', tax_class: 'food', status: 'live' }, O)).id, price: (11 + i) + '.50', description: 'A longer description so this proposal answer runs well past fifteen hundred characters in full ' + i } });
const big = await api.op('proposals.create', { outlet, title: 'Nine prices', why: 'test', items: JSON.stringify(bigItems) }, A);
const shape = (x) => Object.keys(x).sort().join(',');
t('5 proposals.create: the same short shape for a small and a large set', shape(small) === shape(big) && small.proposal.id && big.proposal.changes.length === 9 && big.proposal.changes.every((c) => c.params === undefined && c.fields) && big.more === undefined && /Waiting for a person/.test(big.message), [shape(small), shape(big)]);
const bigFull = await api.op('proposals.create', { outlet, title: 'Nine again', why: 'test', items: JSON.stringify(bigItems.map((x) => ({ op: x.op, params: Object.assign({}, x.params, { price: '29.00' }) }))), full: true }, A);
t('5 proposals.create --full true: the whole proposal', bigFull.proposal.changes[0].params !== undefined, Object.keys(bigFull.proposal.changes[0] || {}));

/* ------------------------------------------------ 6. schedule.ask-draft week */

const sa = await api.op('schedule.ask-draft', { outlet }, O);
t('6 schedule.ask-draft without a week asks for next week', sa.week === nextMon && sa.agent_ask && ['asked', 'queued'].includes(sa.agent_ask.state), { week: sa.week, nextMon, agent_ask: sa.agent_ask });
const saThis = await api.op('schedule.ask-draft', { outlet, week: today }, O);
t('6 a week given is the week asked for', saThis.week <= today && saThis.week > D(today, -7), saThis.week);

/* ------------------------------------------------------------ 7. inbox.route */

const r1 = await api.op('inbox.route', { op: 'checks.pay', request: 'Take payment for check 1 when Mr Wong collects', record: chk.id }, A);
t('7 managers only on the staff list: the owner gets it, never "no active Manager"', r1.routed === 1 && r1.to.indexOf('no active') < 0 && r1.to.indexOf(DEMO.owner_name + ' (Owner)') === 0, r1.to);
t('7 and the managers on the staff list are named, without a sign-in', /Farid Hassan/.test(r1.to) && /Mei Ling Tan/.test(r1.to) && /without a sign-in/.test(r1.to), r1.to);
console.log('     routed to: ' + r1.to);
const inv = await api.op('members.invite', { email: 'farid@restaurant.test', name: 'Farid Hassan', role: 'manager', outlets: JSON.stringify([outlet]), staff: staff['Farid Hassan'].id }, { as: 'owner', pin: true });
await api.op('auth.accept-invite', { email: 'farid@restaurant.test', code: inv.code, password: 'farid-pass-1' }, { as: 'anon' });
const r2 = await api.op('inbox.route', { op: 'checks.pay', request: 'Take payment for check 1 when Mr Wong collects (again)', record: chk.id }, A);
t('7 a manager who signs in gets it, named', r2.routed === 1 && r2.to === 'Manager (Farid Hassan)', r2.to);

/* ------------------------------------------------------------ 8. the recipes */

const gm = (await api.op('app.guide', { topic: 'menu_import' }, A)).text;
t('8 menu_import: option allergens and modifiers.update-group', /Option allergens/.test(gm) && /"allergens":\["crustaceans"\]/.test(gm) && /modifiers\.update-group --group/.test(gm), gm.slice(-600));
const gs = (await api.op('app.guide', { topic: 'schedule_draft' }, A)).text;
t('8 schedule_draft: the summary and --shifts true', /answers a summary/.test(gs) && /--shifts true/.test(gs) && /Already done\? schedule\.week --week/.test(gs));
const gmc = (await api.op('app.guide', { topic: 'month_close_review' }, A)).text;
t('8 month_close_review: the timesheet and variance summaries', /approval_blockers/.test(gmc) && /top: the 10 items/.test(gmc));
const sizes = { 'schedule.week': len(sw), 'timesheets.period': len(ts), 'variance.report': len(vr), 'checks.get': len(cg), 'proposals.list': len(pl), 'stock.items': len(si), 'agent.triggers': len(tr) };
t('8 every summary answer is under 8,000 characters', Object.values(sizes).every((n) => n < 8000), sizes);

console.log('\nagent-polish flows: ' + pass + '/' + (pass + fail) + ' passed');
if (fail > 0) process.exitCode = 1;
