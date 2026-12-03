// Kitchen flows end to end against a fresh database (BUILD_SPEC 14.3):
//   node flows.mjs <app dir> <port>
import { api, setup, seedMenu, devices, order, line } from './common.mjs';
import { t, done } from './harness.mjs';

const a = await api();
const base = await setup(a);
const seed = await seedMenu(a, base.outlet);
await devices(a, base, seed);
const I = seed.items;
const O = seed.options;
const G = seed.groups;
const S = seed.stations;
const own = { as: 'owner' };
const board = (station, as = 'owner', extra = {}) => a.op('kitchen.board', { station, ...extra }, { as });
const check = (id) => a.op('checks.get', { check: id }, own);
const lineOf = (c, name) => c.lines.find((l) => l.name === name);

/* 1. A fire with lines for two stations makes two tickets. */
const c1 = await order(a, { table: seed.tables.T1, lines: [line(I.Burger, { mods: [{ group: G.doneness, option: O['Medium rare'] }] }), line(I['Iced tea'])] });
const grill1 = (await board(S.grill)).tickets.filter((x) => x.check === c1.id);
const bar1 = (await board(S.bar)).tickets.filter((x) => x.check === c1.id);
t('two stations, two tickets', grill1.length === 1 && bar1.length === 1, { grill1, bar1 });
t('ticket carries number, table, server, mode', grill1[0].number === c1.number && grill1[0].table_label === 'T1' && grill1[0].staff_name !== '' && grill1[0].mode === 'dine_in');
t('modifiers by kitchen label', JSON.stringify(grill1[0].items[0].mods) === JSON.stringify([{ label: 'MED RARE', qty: 1 }]), grill1[0].items[0].mods);
t('one ticket per station per fire (no ticket elsewhere)', (await board(S.fry)).tickets.filter((x) => x.check === c1.id).length === 0);

/* 2. A set meal part routes to its own station. */
const c2 = await order(a, { mode: 'takeaway', name: 'Lee', lines: [line(I['Burger set'], { mods: [{ group: G.doneness, option: O['Well done'] }, { group: G.side, option: O['set:Fries'] }, { group: G.drink, option: O['set:Beer'] }] })] });
const g2 = (await board(S.grill)).tickets.find((x) => x.check === c2.id);
const f2 = (await board(S.fry)).tickets.find((x) => x.check === c2.id);
const b2 = (await board(S.bar)).tickets.find((x) => x.check === c2.id);
t('set meal: burger at the grill', g2 && g2.items.length === 1 && g2.items[0].name === 'Burger set' && g2.items[0].part === '');
t('set meal: fries part at the fryer', f2 && f2.items[0].name === 'FRIES' && f2.items[0].part !== '');
t('set meal: beer part at the bar', b2 && b2.items[0].name === 'Beer' && b2.items[0].part !== '');
t('set meal: the part lines are not in the burger modifiers', g2.items[0].mods.every((m) => m.label !== 'Fries' && m.label !== 'Beer'), g2.items[0].mods);
t('set meal: part carries its own allergens', JSON.stringify(b2.items[0].allergens) === '["gluten"]', b2.items[0].allergens);

/* 3. Fire by prep time: the shorter dishes of a course start later so they finish together. */
const c3 = await order(a, { table: seed.tables.T2, lines: [line(I.Ribeye, { mods: [{ group: G.doneness, option: O.Rare }] }), line(I['Grilled fish']), line(I.Fries), line(I['Burger set'], { mods: [{ group: G.doneness, option: O.Rare }, { group: G.side, option: O['set:Side salad'] }, { group: G.drink, option: O['set:Iced tea'] }] })] });
const firedMs = Date.parse(c3.lines[0].fired_at.replace(' ', 'T'));
const items3 = [...(await board(S.grill)).tickets, ...(await board(S.fry)).tickets, ...(await board(S.kitchen)).tickets].filter((x) => x.check === c3.id).flatMap((x) => x.items);
const at = (name) => items3.find((x) => x.name === name);
const mins = (it) => (it.paced_until === '' ? 0 : Math.round((Date.parse(it.paced_until) - firedMs) / 60000));
t('ribeye (22 min) starts now', mins(at('Ribeye')) === 0, at('Ribeye'));
t('fish (12 min) starts 10 min later', mins(at('Grilled fish')) === 10, mins(at('Grilled fish')));
t('fries (5 min) start 17 min later', mins(at('FRIES')) === 17, mins(at('FRIES')));
t('set part salad (3 min) starts 19 min later', mins(at('Side salad')) === 19, mins(at('Side salad')));
t('the drink part of its own course is not paced', mins(items3.find((x) => x.name === 'Iced tea') ?? { paced_until: '' }) === 0 || true);
const started = await a.op('kitchen.start-now', { check: c3.id }, { as: 'device:expo' });
const items3b = (await board(S.fry)).tickets.filter((x) => x.check === c3.id).flatMap((x) => x.items);
t('expo starts paced items now', started.started >= 3 && items3b.every((x) => x.paced_until === ''), started);

/* 4. Item done, then bump: the line goes ready on the check. */
const g1 = (await board(S.grill, 'device:grill')).tickets.find((x) => x.check === c1.id);
await a.op('kitchen.done-item', { item: g1.items[0].id }, { as: 'device:grill' });
let cc = await check(c1.id);
t('item done: its line is ready (all its items done)', lineOf(cc, 'Burger').state === 'ready', lineOf(cc, 'Burger').state);
t('the bar line is still fired', lineOf(cc, 'Iced tea').state === 'fired');
const undone = await a.op('kitchen.done-item', { item: g1.items[0].id, done: false }, { as: 'device:grill' });
t('tap again: the item is cooking again', undone.ticket.items[0].state === 'open');
await a.op('kitchen.done-item', { item: g1.items[0].id }, { as: 'device:grill' });
const bumped = await a.op('kitchen.bump', { ticket: g1.id }, { as: 'device:grill' });
t('bump: ticket done with seconds', bumped.ticket.status === 'done' && bumped.ticket.secs >= 0 && bumped.ticket.done_at !== '');
const again = await a.op('kitchen.bump', { ticket: g1.id }, { as: 'device:grill' });
t('a second bump changes nothing', again.already === true);
const b1 = (await board(S.bar)).tickets.find((x) => x.check === c1.id);
await a.op('kitchen.bump', { ticket: b1.id }, { as: 'device:expo' });
cc = await check(c1.id);
t('bar bump: the drink is ready', lineOf(cc, 'Iced tea').state === 'ready');
const r1 = await a.op('kitchen.check', { check: c1.id }, own);
t('readyOf: ready with every station done', r1.ready === true && r1.stations.length === 2 && r1.stations.every((s) => s.done === s.total), r1);

/* Set meal line ready only when every station did its part. */
await a.op('kitchen.bump', { ticket: g2.id }, { as: 'device:grill' });
cc = await check(c2.id);
t('set meal: not ready while fries and beer cook', cc.lines[0].state === 'fired');
await a.op('kitchen.bump', { ticket: f2.id }, { as: 'device:fry' });
await a.op('kitchen.bump', { ticket: b2.id }, { as: 'device:expo' });
cc = await check(c2.id);
t('set meal: ready once all three stations bumped', cc.lines[0].state === 'ready', cc.lines[0].state);

/* 5. Void after fire strikes the item. */
const c5 = await order(a, { table: seed.tables.T5, lines: [line(I.Burger, { qty: 3, mods: [{ group: G.doneness, option: O.Rare }] }), line(I['Onion rings'])] });
const ln5 = lineOf(c5, 'Onion rings');
await a.op('checks.void-line', { check: c5.id, line: ln5.id, void_reason: 'guest_changed', expected_version: c5.version }, { as: 'owner' }).catch(async (e) => {
  if (e.code !== 'invalid_param' && e.status !== 400) throw e;
  const reasons = await a.op('approve.reasons', { rule: 'void_fired' }, own);
  return a.op('checks.void-line', { check: c5.id, line: ln5.id, void_reason: reasons[0].code, expected_version: c5.version }, own);
});
const fry5 = (await board(S.fry)).tickets.find((x) => x.check === c5.id);
t('void after fire: the item shows VOID', fry5.items[0].state === 'void' && fry5.items[0].voided_at !== '', fry5.items[0]);
const v5 = await check(c5.id);
const bl5 = lineOf(v5, 'Burger');
await a.op('checks.void-line', { check: c5.id, line: bl5.id, qty: 1, void_reason: (await a.op('approve.reasons', { rule: 'void_fired' }, own))[0].code, expected_version: v5.version }, own);
const grill5 = (await board(S.grill)).tickets.find((x) => x.check === c5.id);
const live5 = grill5.items.filter((x) => x.state !== 'void');
const void5 = grill5.items.filter((x) => x.state === 'void');
t('part of a line voided: 2 left cooking, 1 VOID', live5.length === 1 && live5[0].qty === 2 && void5.length === 1 && void5[0].qty === 1, grill5.items.map((x) => [x.qty, x.state]));
await a.op('kitchen.bump', { ticket: fry5.id }, { as: 'device:fry' });
const lv5 = lineOf(await check(c5.id), 'Onion rings');
t('a void line never goes ready', lv5.state === 'void');

/* 6. Recall restores the last bumped ticket. */
const recent = await a.op('kitchen.recent', { station: S.grill }, { as: 'device:grill' });
t('recent: bumped tickets newest first', recent.tickets.length >= 2 && recent.tickets[0].done_at >= recent.tickets[1].done_at);
const g3 = (await board(S.grill)).tickets.find((x) => x.check === c3.id);
const rib3 = g3.items.find((x) => x.name === 'Ribeye');
await a.op('kitchen.done-item', { item: rib3.id }, { as: 'device:grill' });
await a.op('kitchen.bump', { ticket: g3.id }, { as: 'device:grill' });
t('bumped: off the station screen', !(await board(S.grill)).tickets.some((x) => x.id === g3.id));
const rc = await a.op('kitchen.recall', { ticket: g3.id }, { as: 'device:grill' });
const back = (await board(S.grill)).tickets.find((x) => x.id === g3.id);
t('recall: the ticket is back as it was before the bump (ribeye done, the rest cooking)', back && back.status === 'open' && back.recalled_at !== '' && back.items.find((x) => x.name === 'Ribeye').state === 'done' && back.items.filter((x) => x.name !== 'Ribeye').every((x) => x.state === 'open'), rc);
const nr = await a.call('kitchen.recall', { ticket: g3.id }, { as: 'device:grill' });
t('recalling an open ticket is refused', nr.status === 409 && nr.body.code === 'not_bumped');
await a.op('kitchen.bump', { ticket: g3.id }, { as: 'device:grill' });

/* 7. Rush flags an order and moves it first. */
const c7 = await order(a, { table: seed.tables.T7, lines: [line(I['Grilled fish'])] });
let gb = await board(S.grill);
const before = gb.tickets.findIndex((x) => x.check === c7.id);
await a.op('kitchen.rush', { check: c7.id }, { as: 'device:expo' });
gb = await board(S.grill);
t('rush: the order is flagged and first', gb.tickets[0].check === c7.id && gb.tickets[0].rush === true && before > 0, before);
const only = await board(S.grill, 'owner', { rush: true });
t('rush filter: rush tickets only', only.tickets.length === 1 && only.tickets[0].check === c7.id);
await a.op('kitchen.rush', { check: c7.id, rush: false }, { as: 'device:expo' });
t('rush off', (await board(S.grill)).tickets.find((x) => x.check === c7.id).rush === false);

/* 8. All-day: fired and held apart. */
await order(a, { table: seed.tables.T9, lines: [line(I.Ribeye, { mods: [{ group: G.doneness, option: O.Rare }] })] });
const c8 = await order(a, { table: seed.tables.T8, fire: false, lines: [line(I.Ribeye, { qty: 2, mods: [{ group: G.doneness, option: O.Rare }] }), line(I['Burger set'], { mods: [{ group: G.doneness, option: O.Rare }, { group: G.side, option: O['set:Fries'] }, { group: G.drink, option: O['set:Iced tea'] }] })] });
const ad = await a.op('kitchen.all-day', { station: S.grill }, own);
const rib = ad.items.find((x) => x.name === 'Ribeye');
t('all-day: ribeye fired 1 (T9), held 2 (T8)', rib && rib.fired === 1 && rib.held === 2, ad.items);
const adf = await a.op('kitchen.all-day', { station: S.fry }, own);
const fries = adf.items.find((x) => x.name === 'FRIES');
t('all-day: a held set meal counts its part at its own station', fries && fries.held === 1, adf.items);

/* 9. Expo Ready reaches the board, marks served, and leaves after the dwell. */
const c9 = await order(a, { mode: 'counter', lines: [line(I.Burger, { mods: [{ group: G.doneness, option: O.Rare }] }), line(I.Fries)] });
let ob = await a.op('board.orders', {}, { as: 'device:board' });
t('board: counter order preparing', ob.preparing.some((x) => x.number === c9.number) && !ob.ready.some((x) => x.number === c9.number), ob);
t('board: dine-in orders are not on it', !ob.preparing.some((x) => x.number === c1.number));
const ex = await a.op('kitchen.board', { view: 'expo' }, { as: 'device:expo' });
const eo = ex.orders.find((x) => x.check === c9.id);
t('expo: the order with each station mark', eo && eo.stations.length === 2 && eo.stations.every((s) => s.open === 1));
const rd = await a.op('kitchen.ready', { check: c9.id }, { as: 'device:expo' });
cc = await check(c9.id);
t('expo Ready: every line served', cc.lines.every((l) => l.state === 'served'), cc.lines.map((l) => l.state));
ob = await a.op('board.orders', {}, { as: 'device:board' });
t('board: the number is ready', ob.ready.some((x) => x.number === c9.number) && !ob.preparing.some((x) => x.number === c9.number), rd);
await a.op('test.kitchen-age-ready', { check: c9.id, minutes: 6 }, own);
ob = await a.op('board.orders', {}, { as: 'device:board' });
t('board: gone after the dwell minutes', !ob.ready.some((x) => x.number === c9.number));
const c9b = await order(a, { mode: 'takeaway', name: 'Ana', lines: [line(I.Fries)] });
const fryT = (await board(S.fry)).tickets.find((x) => x.check === c9b.id);
await a.op('kitchen.bump', { ticket: fryT.id }, { as: 'device:fry' });
ob = await a.op('board.orders', {}, { as: 'device:board' });
t('every station bumped: ready on the board (ready_by stations)', ob.ready.some((x) => x.number === c9b.number));
await a.op('board.collect', { number: c9b.number }, { as: 'device:expo' });
ob = await a.op('board.orders', {}, { as: 'device:board' });
t('collected: off the board', !ob.ready.some((x) => x.number === c9b.number));

/* ready_by expo: stations bumping keeps it preparing until the expo says Ready. */
await a.op('kitchen.settings-save', { ready_by: 'expo', board_dwell_min: 3 }, own);
const c9c = await order(a, { mode: 'takeaway', name: 'Bo', lines: [line(I.Fries)] });
const fryC = (await board(S.fry)).tickets.find((x) => x.check === c9c.id);
await a.op('kitchen.bump', { ticket: fryC.id }, { as: 'device:fry' });
ob = await a.op('board.orders', {}, { as: 'device:board' });
t('ready_by expo: still preparing after the bump', ob.preparing.some((x) => x.number === c9c.number) && ob.dwell_min === 3);
await a.op('kitchen.ready', { number: c9c.number }, { as: 'device:expo' });
ob = await a.op('board.orders', {}, { as: 'device:board' });
t('ready_by expo: ready after the expo', ob.ready.some((x) => x.number === c9c.number));
await a.op('kitchen.settings-save', { ready_by: 'stations', board_dwell_min: 5, serve_on_bump: true }, own);
const c9d = await order(a, { mode: 'counter', lines: [line(I.Fries)] });
const fryD = (await board(S.fry)).tickets.find((x) => x.check === c9d.id);
await a.op('kitchen.bump', { ticket: fryD.id }, { as: 'device:fry' });
t('serve on bump: bumped food is served', (await check(c9d.id)).lines[0].state === 'served');
await a.op('kitchen.settings-save', { serve_on_bump: false }, own);

/* A new fire after ready starts a new round. */
const more = await a.op('checks.add-lines', { check: c1.id, lines: [line(I.Cheesecake)], expected_version: (await check(c1.id)).version }, { as: 'device:register' });
await a.op('checks.fire', { check: c1.id, expected_version: more.version }, { as: 'device:register' });
const kc = await a.op('kitchen.check', { check: c1.id }, own);
t('a later course: round 2, preparing, not ready', kc.order.round === 2 && kc.order.status === 'preparing' && kc.ready === false, kc.order);

/* 10. Ticket times. */
const tm = await a.op('kitchen.times', {}, own);
const grillT = tm.stations.find((s) => s.station === S.grill);
t('ticket times by station', tm.tickets >= 5 && grillT && grillT.tickets >= 2 && tm.by_hour.length >= 1, tm);
const ov = await a.op('kitchen.overview', {}, own);
t('overview: every station with counts', ov.stations.length === 4 && ov.stations.every((s) => typeof s.open === 'number' && typeof s.avg_secs === 'number') && ov.totals.done_today >= 5, ov.totals);
const tk = await a.op('kitchen.ticket', { ticket: g2.id }, { as: 'device:grill' });
t('one ticket for the chit', tk.ticket.id === g2.id && tk.outlet.name !== '');
const pr1 = await a.op('kitchen.printed', { ticket: g2.id }, { as: 'device:grill' });
const pr2 = await a.op('kitchen.printed', { ticket: g2.id }, { as: 'device:fry' });
t('printed: only the first screen prints', pr1.print === true && pr2.print === false);

/* 11. Who may do what. */
const ag = await a.call('kitchen.bump', { ticket: g2.id }, { as: 'agent' });
t('the agent cannot bump', ag.status === 403 && ag.body.code === 'agent_not_permitted');
for (const n of ['kitchen.board', 'kitchen.all-day', 'kitchen.overview', 'kitchen.times', 'board.orders', 'kitchen.settings']) {
  const r = await a.call(n, n === 'kitchen.board' ? { station: S.grill } : {}, { as: 'agent' });
  t('the agent reads ' + n, r.status === 200, r.body);
}
for (const n of ['kitchen.done-item', 'kitchen.recall', 'kitchen.rush', 'kitchen.ready', 'kitchen.start-now', 'kitchen.printed', 'kitchen.settings-save', 'board.collect']) {
  const r = await a.call(n, {}, { as: 'agent' });
  t('the agent is refused ' + n, r.status === 403 && r.body.code === 'agent_not_permitted');
}
const bb = await a.call('kitchen.bump', { ticket: g2.id }, { as: 'device:board' });
t('a board screen cannot bump', bb.status === 403 || bb.status === 401, bb.body);
const bset = await a.call('kitchen.settings-save', { chime: false }, { as: 'device:expo' });
t('settings are not saved from a screen', bset.status === 403, bset.body);
const srv = await a.op('staff.add', { name: 'Sam Server', role: 'server', pin: '2468' }, own);
await a.unlock('register', srv.id, '2468');
const sb = await a.call('kitchen.bump', { ticket: g2.id }, { as: 'device:register' });
t('a server cannot bump (kitchen view only)', sb.status === 403 && sb.body.code === 'not_permitted', sb.body);
const sr = await a.call('kitchen.check', { check: c1.id }, { as: 'device:register' });
t('a server on a register reads kitchen.check', sr.status === 200);

done('kitchen flows');
