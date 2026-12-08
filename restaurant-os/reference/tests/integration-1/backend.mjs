// Integration fixes, the server side (needs the scratch hooks in hooks/integration-1 for the event log):
//   lifecycle events (moved, transferred, merged, split, allergy) and their payloads; the kitchen
//   following a move, a transfer and a merge; lib_checks.linesServed (expo Ready, serve on bump) and
//   linesUnready (recall, untick); a paid counter order sent at payment (held lines stay held; tables
//   and tabs are not); guest allergies on a line, a seat and the whole check reaching the kitchen;
//   the dish-allergen setting; refusals.
//   node backend.mjs <app dir> <port>   (on a freshly reset database)
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [appDir, portArg] = process.argv.slice(2);
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port: Number(portArg ?? 3255), app: appDir });
const results = [];
const t = (name, ok, detail) => {
  results.push({ name, ok: !!ok });
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (!ok && detail !== undefined ? '  ' + JSON.stringify(detail).slice(0, 500) : ''));
};
const O = { as: 'owner' };

/* -------------------------------------------------------------- set up */
const s = await api.setup();
const outlet = s.outlet.id;
const roles = await api.op('roles.list', {}, O);
const role = (code) => roles.find((r) => r.code === code).id;
const ben = await api.op('staff.add', { name: 'Ben Tan', display_name: 'Ben', role: role('server'), pin: '4321' }, O);
const cara = await api.op('staff.add', { name: 'Cara Lim', display_name: 'Cara', role: role('server'), pin: '4322' }, O);
await api.op('staff.add', { name: 'Maya Ong', display_name: 'Maya', role: role('manager'), pin: '2468' }, O);
const main = (await api.op('areas.list', {}, O))[0];
await api.op('floor.save', { area: main.id, expected_version: 0, edits: [1, 2, 3, 4, 5, 6].map((i) => ({ op: 'add', kind: 'table', label: 'T' + i, shape: 'square', seats: 4, x: i * 150, y: 100, w: 100, h: 100 })) }, O);
const live = await api.op('floor.live', {}, O);
const T = (label) => live.items.find((x) => x.label === label).id;
const st = (await api.op('stations.list', { outlet }, O)).stations;
const kitchen = st.find((x) => x.kind === 'prep');
const bar = st.find((x) => x.kind === 'bar');
await api.op('categories.add', { name: 'Mains', station: kitchen.id, course: 'mains' }, O);
await api.op('categories.add', { name: 'Drinks', station: bar.id, course: 'drinks' }, O);
const item = {};
for (const [name, cat, price, extra] of [
  ['Burger', 'Mains', '32.90', { allergens: ['gluten', 'milk', 'sesame'], prep_min: 12 }],
  ['Satay', 'Mains', '18.00', { allergens: ['peanuts'], prep_min: 10 }],
  ['Iced tea', 'Drinks', '6.50', { prep_min: 1 }],
])
  item[name] = (await api.op('items.add', { name, category: cat, price, ...extra }, O)).id;
await api.device('register');
await api.unlock('register', ben.id, '4321');
const R = { as: 'device:register' };
await api.device('kitchen', { station: kitchen.id });
const K = { as: 'device:kitchen' };
const events = async () => (await api.op('zzitest.events', {}, O)).events;
const lastOf = async (name) => (await events()).filter((e) => e.name === name).pop() ?? null;

/* ------------------------------------------------- move and transfer */
let c1 = await api.op('checks.open', { table: T('T1'), covers: 2, lines: [{ item: item.Burger, seat: 1 }, { item: item['Iced tea'], seat: 2 }] }, R);
c1 = await api.op('checks.fire', { check: c1.id }, R);
let kc = await api.op('kitchen.check', { check: c1.id }, O);
t('fire makes a ticket per station', kc.tickets.length === 2, kc.tickets.length);
c1 = await api.op('checks.move', { check: c1.id, table: T('T2') }, R);
let ev = await lastOf('check.moved');
t('check.moved emitted with the new table and the old one', ev !== null && ev.payload.check.id === c1.id && ev.payload.check.table === T('T2') && ev.payload.from_table === T('T1') && ev.payload.from_label === 'T1', ev);
kc = await api.op('kitchen.check', { check: c1.id }, O);
t('tickets show the new table', kc.tickets.every((x) => x.table_label === 'T2'), kc.tickets.map((x) => x.table_label));
c1 = await api.op('checks.transfer', { check: c1.id, to_staff: cara.id }, R);
ev = await lastOf('check.transferred');
t('check.transferred emitted (staff)', ev !== null && ev.payload.kind === 'staff' && ev.payload.from_staff === ben.id && ev.payload.check.staff === cara.id, ev);
kc = await api.op('kitchen.check', { check: c1.id }, O);
t('tickets show the new server', kc.tickets.every((x) => x.staff_name === 'Cara'), kc.tickets.map((x) => x.staff_name));

// A counter order seated at a table eats in: it leaves the order board.
let cc = await api.op('checks.open', { mode: 'counter', lines: [{ item: item.Burger }] }, R);
cc = await api.op('checks.fire', { check: cc.id }, R);
let board = await api.op('board.orders', {}, O);
t('a sent counter order is on the order board', board.preparing.some((x) => x.number === cc.number), board.preparing);
cc = await api.op('checks.move', { check: cc.id, table: T('T3') }, R);
kc = await api.op('kitchen.check', { check: cc.id }, O);
board = await api.op('board.orders', {}, O);
t('moved to a table: ticket eats in and leaves the board', kc.tickets.every((x) => x.mode === 'dine_in') && !board.preparing.some((x) => x.number === cc.number), { modes: kc.tickets.map((x) => x.mode), board: board.preparing });

/* ---------------------------------------------------------------- merge */
let c4 = await api.op('checks.open', { table: T('T4'), covers: 2, lines: [{ item: item.Satay }] }, R);
c4 = await api.op('checks.fire', { check: c4.id }, R);
const c4tickets = (await api.op('kitchen.check', { check: c4.id }, O)).tickets.map((x) => x.id);
const merged = await api.op('checks.merge', { check: c1.id, from: c4.id }, R);
ev = await lastOf('check.merged');
t('check.merged emitted with the merged check', ev !== null && ev.payload.check.id === c1.id && ev.payload.from.length === 1 && ev.payload.from[0].id === c4.id && ev.payload.from[0].status === 'merged', ev);
kc = await api.op('kitchen.check', { check: c1.id }, O);
t('merged tickets join the check (number, order)', c4tickets.every((id) => kc.tickets.some((x) => x.id === id && x.number === merged.number && x.check === c1.id)) && kc.order !== null, kc.tickets.map((x) => [x.id, x.number]));
const old = await api.call('kitchen.check', { check: c4.id }, O);
t('the merged check has no kitchen order of its own', old.status === 200 && old.body.order === null && old.body.tickets.length === 0, old.body);

/* -------------------------------------------- ready, served, unready */
const tk = kc.tickets.find((x) => x.station === kitchen.id && x.items.some((i) => i.name === 'Burger'));
await api.op('kitchen.bump', { ticket: tk.id }, K);
let cv = await api.op('checks.get', { check: c1.id }, R);
const burger = () => cv.lines.find((l) => l.name === 'Burger');
t('bump makes the line ready', burger().state === 'ready', burger().state);
await api.op('kitchen.recall', { ticket: tk.id }, K);
cv = await api.op('checks.get', { check: c1.id }, R);
t('recall puts the line back to fired (linesUnready)', burger().state === 'fired', burger().state);
const bitem = (await api.op('kitchen.ticket', { ticket: tk.id }, K)).ticket.items.find((i) => i.name === 'Burger');
await api.op('kitchen.done-item', { item: bitem.id }, K);
cv = await api.op('checks.get', { check: c1.id }, R);
t('ticking the item makes it ready', burger().state === 'ready', burger().state);
await api.op('kitchen.done-item', { item: bitem.id, done: false }, K);
cv = await api.op('checks.get', { check: c1.id }, R);
t('unticking puts it back to fired', burger().state === 'fired', burger().state);
await api.op('kitchen.ready', { check: c1.id }, O);
cv = await api.op('checks.get', { check: c1.id }, R);
t('expo Ready serves every line (linesServed)', cv.lines.filter((l) => l.state !== 'void').every((l) => l.state === 'served'), cv.lines.map((l) => l.state));
await api.op('kitchen.recall', { check: c1.id }, O);
cv = await api.op('checks.get', { check: c1.id }, R);
t('recall after Ready brings served food back to fired', cv.lines.some((l) => l.state === 'fired'), cv.lines.map((l) => l.state));
await api.op('kitchen.settings-save', { outlet, serve_on_bump: true }, O);
let sb = await api.op('checks.open', { mode: 'counter', lines: [{ item: item['Iced tea'] }] }, R);
sb = await api.op('checks.fire', { check: sb.id }, R);
const sbt = (await api.op('kitchen.check', { check: sb.id }, O)).tickets[0];
await api.op('kitchen.bump', { ticket: sbt.id }, O);
cv = await api.op('checks.get', { check: sb.id }, R);
t('serve on bump serves through linesServed', cv.lines[0].state === 'served', cv.lines[0].state);
await api.op('kitchen.settings-save', { outlet, serve_on_bump: false }, O);

/* ---------------------------------------------------------------- split */
let c5 = await api.op('checks.open', { table: T('T5'), covers: 2, lines: [{ item: item.Burger, seat: 1 }, { item: item.Satay, seat: 2 }] }, R);
const sp = await api.op('checks.split', { check: c5.id, by: 'seat' }, R);
ev = await lastOf('check.split');
t('check.split emitted (by seat, the new check)', ev !== null && ev.payload.by === 'seat' && ev.payload.check.id === c5.id && ev.payload.checks.length === 1 && ev.payload.checks[0].id === sp.checks[0].id && ev.payload.parts === 2, ev);
await api.op('checks.split', { check: c5.id, by: 'even', parts: 2 }, R);
ev = await lastOf('check.split');
t('check.split emitted (even)', ev !== null && ev.payload.by === 'even' && ev.payload.parts === 2 && ev.payload.checks.length === 0, ev);
const c6 = await api.op('checks.open', { mode: 'tab', name: 'Lee', lines: [{ item: item['Iced tea'] }, { item: item.Burger }] }, R);
const c7 = await api.op('checks.open', { mode: 'tab', name: 'Kim' }, R);
await api.op('checks.transfer', { check: c6.id, lines: [c6.lines[1].id], to_check: c7.id }, R);
ev = await lastOf('check.transferred');
t('check.transferred emitted (lines)', ev !== null && ev.payload.kind === 'lines' && ev.payload.to_check.id === c7.id && ev.payload.lines.length === 1 && ev.payload.lines[0] === c6.lines[1].id, ev);

/* ------------------------------------------------------ pay and send */
let q = await api.op('checks.open', { mode: 'takeaway', lines: [{ item: item.Burger }, { item: item['Iced tea'], hold: true }] }, R);
await api.op('shifts.open', { float: { 5000: 2, 1000: 10 } }, R);
let paid = await api.op('checks.pay', { check: q.id, payments: [{ tender: 'cash', tendered_minor: 5000 }], expected_total: q.totals.total_minor }, R);
const burgerLine = paid.check.lines.find((l) => l.name === 'Burger');
const teaLine = paid.check.lines.find((l) => l.name === 'Iced tea');
t('a paid counter order closes', paid.closed === true && paid.sale !== null, paid.closed);
t('paying sent the unsent line to the kitchen', burgerLine.state === 'fired' && paid.sent.length === 1 && paid.sent[0] === burgerLine.id, { state: burgerLine.state, sent: paid.sent });
t('a line held on purpose stays held', teaLine.state === 'held', teaLine.state);
kc = await api.op('kitchen.check', { check: q.id }, O);
board = await api.op('board.orders', {}, O);
t('the kitchen has the ticket and the board shows the order', kc.tickets.length === 1 && board.preparing.some((x) => x.number === q.number), { tickets: kc.tickets.length });
const sale = await api.op('sales.get', { sale: paid.sale.id }, O);
t('the sale records the sent line as sent', (sale.lines ?? []).some((l) => l.name === 'Burger'), sale.lines);
let tq = await api.op('checks.open', { table: T('T6'), covers: 1, lines: [{ item: item.Burger }] }, R);
paid = await api.op('checks.pay', { check: tq.id, payments: [{ tender: 'card', ref: '1234' }], expected_total: tq.totals.total_minor }, R);
t('a table check is not sent at payment', paid.closed && paid.sent.length === 0 && paid.check.lines[0].state === 'held', { sent: paid.sent, state: paid.check.lines[0].state });
let tab = await api.op('checks.open', { mode: 'tab', name: 'Ann', lines: [{ item: item.Burger }] }, R);
paid = await api.op('checks.pay', { check: tab.id, payments: [{ tender: 'card' }], expected_total: tab.totals.total_minor }, R);
t('a tab is not sent at payment', paid.closed && paid.sent.length === 0, paid.sent);
let part = await api.op('checks.open', { mode: 'counter', lines: [{ item: item.Satay }] }, R);
const half = Math.floor(part.totals.total_minor / 2);
paid = await api.op('checks.pay', { check: part.id, payments: [{ tender: 'card', amount_minor: half }], expected_total: part.totals.total_minor }, R);
t('a part payment sends nothing yet', !paid.closed && paid.sent.length === 0 && paid.check.lines[0].state === 'held', paid.sent);
paid = await api.op('checks.pay', { check: part.id, payments: [{ tender: 'card' }] }, R);
t('the last tender sends it', paid.closed && paid.sent.length === 1 && paid.check.lines[0].state === 'fired', { sent: paid.sent });

/* ------------------------------------------------------------- allergy */
let a = await api.op('checks.open', { table: T('T3'), covers: 3, another: true }, R);
a = await api.op('checks.allergy', { check: a.id, seat: 2, codes: ['peanuts'], note: 'no sesame oil' }, R);
t('a seat allergy is kept on the check', a.allergies['2'] && a.allergies['2'].codes[0] === 'peanuts' && a.allergies['2'].note === 'no sesame oil', a.allergies);
a = await api.op('checks.add-lines', { check: a.id, lines: [{ item: item.Satay, seat: 2 }, { item: item.Burger, seat: 1 }] }, R);
const sat = a.lines.find((l) => l.name === 'Satay');
const bur = a.lines.find((l) => l.name === 'Burger');
t('lines added to the seat carry the allergy', sat.allergy !== null && sat.allergy.codes.includes('peanuts') && sat.allergy.note === 'no sesame oil', sat.allergy);
t('another seat carries none', bur.allergy === null, bur.allergy);
a = await api.op('checks.fire', { check: a.id }, R);
kc = await api.op('kitchen.check', { check: a.id }, O);
const kSat = kc.tickets.flatMap((x) => x.items).find((i) => i.name === 'Satay');
const kBur = kc.tickets.flatMap((x) => x.items).find((i) => i.name === 'Burger');
t('the guest allergy reaches the kitchen item', kSat.allergy !== null && kSat.allergy.codes[0] === 'peanuts' && kSat.allergy.note === 'no sesame oil', kSat);
t('the dish allergens stay on the item, apart', kBur.allergy === null && kBur.allergens.includes('gluten'), kBur);
a = await api.op('checks.allergy', { check: a.id, codes: ['milk'], note: '' }, R);
ev = await lastOf('check.allergy');
t('check.allergy emitted for lines already sent', ev !== null && ev.payload.check.id === a.id && ev.payload.lines.length === 2, ev && ev.payload.lines.length);
kc = await api.op('kitchen.check', { check: a.id }, O);
const after = kc.tickets.flatMap((x) => x.items);
t('a whole-check mark after sending reaches every item (merged with the seat)', after.find((i) => i.name === 'Burger').allergy?.codes.join() === 'milk' && after.find((i) => i.name === 'Satay').allergy?.codes.sort().join() === 'milk,peanuts', after.map((i) => [i.name, i.allergy]));
a = await api.op('checks.allergy', { check: a.id, line: bur.id, codes: [], note: '' }, R);
t('clearing a line removes its mark', a.lines.find((l) => l.id === bur.id).allergy === null, a.lines.find((l) => l.id === bur.id).allergy);
a = await api.op('checks.update-line', { check: a.id, line: sat.id, seat: 1 }, R);
t('a line moved to another seat takes that guest (no seat mark: the whole check)', a.lines.find((l) => l.id === sat.id).allergy?.codes.join() === 'milk', a.lines.find((l) => l.id === sat.id).allergy);
const cu = await api.call('checks.update', { check: a.id, covers: 4 }, R);
t('checks.update with guests only (no name or note) answers 200', cu.status === 200 && cu.body.covers === 4, cu.status);
const cl = await api.call('checks.update-line', { check: a.id, line: bur.id, seat: 3 }, R);
t('checks.update-line with a seat only answers 200', cl.status === 200, cl.status);
let bad = await api.call('checks.allergy', { check: a.id, codes: ['plutonium'] }, R);
t('an unknown allergen is refused', bad.status === 400, bad.body);
bad = await api.call('checks.allergy', { check: a.id, line: sat.id, seat: 2, codes: ['milk'] }, R);
t('line and seat together are refused', bad.status === 400, bad.body);
bad = await api.call('checks.allergy', { check: a.id, codes: ['milk'] }, { as: 'agent' });
t('your AI agent cannot mark a check it did not draft', bad.status === 403, bad.status);
const draft = await api.op('checks.open', { mode: 'takeaway', name: 'Phone order' }, { as: 'agent' });
const dr = await api.call('checks.allergy', { check: draft.id, codes: ['peanuts'] }, { as: 'agent' });
t('your AI agent marks an allergy on its own draft', dr.status === 200 && dr.body.allergies.all.codes[0] === 'peanuts', dr.body);
let ks = await api.op('kitchen.settings', { outlet }, O);
t('dish allergens are hidden by default', ks.settings.show_dish_allergens === false, ks.settings);
await api.op('kitchen.settings-save', { outlet, show_dish_allergens: true }, O);
const kb = await api.op('kitchen.board', {}, K);
t('the setting reaches the kitchen screens', kb.settings.show_dish_allergens === true, kb.settings);
const tr = await api.op('kitchen.ticket', { ticket: kc.tickets[0].id }, K);
t('and the chit read', tr.show_dish_allergens === true, tr);
await api.op('kitchen.settings-save', { outlet, show_dish_allergens: false }, O);
board = await api.op('board.orders', {}, O);
t('the order board carries no allergy', !JSON.stringify(board).includes('allerg') && !JSON.stringify(board).includes('peanuts'), board);
const rs = await api.op('register.state', {}, R);
t('register.state lists the outlet allergens', rs.allergens.length === 14 && rs.allergens.some((x) => x.code === 'peanuts'), rs.allergens.length);

const dc = await api.op('days.current', {}, O);
t('the day figures: average check is net (before tax and tips) per check', dc.summary.sales > 0 && dc.summary.avg_check_minor === Math.round(dc.summary.net_minor / dc.summary.sales) && dc.summary.net_minor < dc.summary.total_minor, dc.summary);

const failed = results.filter((r) => !r.ok);
console.log(`\nintegration-1 backend: ${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) process.exitCode = 1;
