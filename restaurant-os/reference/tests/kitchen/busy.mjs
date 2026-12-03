// A busy service for screenshots: 13 grill tickets (fresh, amber and red
// ages, allergies, voids, paced items, a rush, a recall, seats, notes, a
// long table that runs into the next column), the fryer and bar behind
// them, held lines for the all-day counts, and counter orders preparing
// and ready on the order board.
import { line } from './common.mjs';

export async function seedBusy(a, seed) {
  const I = seed.items;
  const O = seed.options;
  const G = seed.groups;
  const T = seed.tables;
  const R = { as: 'device:register' };
  const own = { as: 'owner' };
  const d = (o) => [{ group: G.doneness, option: O[o] }];
  const fire = async (o, minutes) => {
    const c = await a.op('checks.open', { mode: o.mode ?? 'dine_in', table: o.table, covers: o.table ? (o.covers ?? 2) : undefined, name: o.name, note: o.note, lines: o.lines }, R);
    const f = await a.op('checks.fire', { check: c.id, expected_version: c.version }, R);
    if (minutes > 0) await a.op('test.kitchen-age', { check: c.id, minutes }, own);
    return f;
  };
  const out = {};
  out.t1 = await fire({ table: T.T1, lines: [line(I.Burger, { mods: [...d('Medium rare'), { group: G.extras, option: O.Cheese }], note: 'No pickles' }), line(I.Fries)] }, 17);
  out.t9 = await fire({ table: T.T9, covers: 4, lines: [line(I['Chicken satay']), line(I.Ribeye, { seat: 1, mods: d('Rare') }), line(I.Ribeye, { seat: 2, mods: d('Well done') }), line(I['Grilled fish'], { seat: 3 })] }, 21);
  out.lee = await fire({ mode: 'takeaway', name: 'Lee', lines: [line(I['Burger set'], { mods: [...d('Well done'), { group: G.side, option: O['set:Fries'] }, { group: G.drink, option: O['set:Beer'] }] })] }, 10);
  out.t5 = await fire({ table: T.T5, lines: [line(I.Burger, { qty: 3, mods: d('Rare') }), line(I['Onion rings'])] }, 9);
  const reasons = await a.op('approve.reasons', { rule: 'void_fired' }, own);
  let v5 = await a.op('checks.get', { check: out.t5.id }, own);
  await a.op('checks.void-line', { check: v5.id, line: v5.lines.find((l) => l.name === 'Onion rings').id, void_reason: reasons[0].code, expected_version: v5.version }, own);
  v5 = await a.op('checks.get', { check: out.t5.id }, own);
  await a.op('checks.void-line', { check: v5.id, line: v5.lines.find((l) => l.name === 'Burger').id, qty: 1, void_reason: reasons[0].code, expected_version: v5.version }, own);
  out.grab = await fire({ mode: 'delivery', name: 'Grab A12', lines: [line(I.Ribeye, { mods: d('Medium rare') }), line(I.Burger, { mods: d('Medium rare') })] }, 12);
  out.t7 = await fire({ table: T.T7, note: 'Birthday: candle on the dessert', lines: [line(I['Grilled fish'], { seat: 1, note: 'Sauce on the side' }), line(I.Ribeye, { seat: 2, mods: d('Rare') })] }, 6);
  out.counter = await fire({ mode: 'counter', lines: [line(I.Burger, { mods: [...d('Well done'), { group: G.extras, option: O['No onion'] }] })] }, 3);
  out.maya = await fire({ mode: 'online', name: 'Maya', lines: [line(I.Burger, { qty: 2, mods: d('Medium rare') }), line(I['Burger set'], { mods: [...d('Rare'), { group: G.side, option: O['set:Side salad'] }, { group: G.drink, option: O['set:Iced tea'] }] })] }, 2);
  await a.op('kitchen.rush', { check: out.maya.id }, { as: 'device:expo' });
  out.tab = await fire({ mode: 'tab', name: 'Jordan', lines: [line(I.Burger, { mods: d('Medium rare') })] }, 4);
  out.qr = await fire({ mode: 'qr', table: T.T11, lines: [line(I['Grilled fish'])] }, 0);
  out.t2 = await fire({ table: T.T2, lines: [line(I.Ribeye, { mods: d('Rare') }), line(I['Grilled fish']), line(I.Fries)] }, 1);
  out.t12 = await fire(
    {
      table: T.T12,
      covers: 8,
      lines: [
        line(I.Ribeye, { seat: 1, mods: [...d('Rare'), { group: G.extras, option: O.Bacon }] }),
        line(I.Ribeye, { seat: 2, mods: d('Medium rare') }),
        line(I.Ribeye, { seat: 3, mods: d('Well done'), note: 'Cut in half' }),
        line(I.Burger, { seat: 4, mods: [...d('Medium rare'), { group: G.extras, option: O.Cheese }, { group: G.extras, option: O.Bacon }] }),
        line(I.Burger, { seat: 5, mods: [...d('Well done'), { group: G.extras, option: O['No onion'] }] }),
        line(I['Grilled fish'], { seat: 6, note: 'No butter, dairy allergy' }),
        line(I['Grilled fish'], { seat: 7 }),
        line(I['Burger set'], { seat: 8, mods: [...d('Rare'), { group: G.side, option: O['set:Fries'] }, { group: G.drink, option: O['set:Iced tea'] }] }),
      ],
    },
    5,
  );
  out.ana = await fire({ mode: 'takeaway', name: 'Ana', lines: [line(I.Burger, { mods: d('Rare') })] }, 7);
  const grill = await a.op('kitchen.board', { station: seed.stations.grill }, own);
  const anaT = grill.tickets.find((x) => x.check === out.ana.id);
  await a.op('kitchen.bump', { ticket: anaT.id }, { as: 'device:grill' });
  await a.op('kitchen.recall', { ticket: anaT.id }, { as: 'device:grill' });
  // A ticket bumped at the grill (for recall).
  const qrT = grill.tickets.find((x) => x.check === out.qr.id);
  await a.op('kitchen.bump', { ticket: qrT.id }, { as: 'device:grill' });
  // Some items done at the grill.
  const t9 = grill.tickets.find((x) => x.check === out.t9.id);
  await a.op('kitchen.done-item', { item: t9.items[0].id }, { as: 'device:grill' });
  const t1 = grill.tickets.find((x) => x.check === out.t1.id);
  await a.op('kitchen.done-item', { item: t1.items[0].id }, { as: 'device:grill' });
  // The fryer is ahead on a few.
  const fry = await a.op('kitchen.board', { station: seed.stations.fry }, own);
  for (const tk of fry.tickets.filter((x) => [out.t1.id, out.lee.id].includes(x.check))) await a.op('kitchen.bump', { ticket: tk.id }, { as: 'device:fry' });
  // Held lines (all-day held): a table not sent yet.
  await a.op('checks.open', { table: T.T8, covers: 3, lines: [line(I.Ribeye, { qty: 2, mods: d('Rare') }), line(I.Burger, { mods: d('Medium rare') })] }, R);
  // The order board: counter and takeaway orders, some ready.
  for (const [mode, name, ready] of [
    ['counter', '', true],
    ['takeaway', 'Ken', true],
    ['counter', '', true],
    ['online', 'Zoe', false],
    ['takeaway', 'Ravi', false],
  ]) {
    const c = await fire({ mode, name: name || undefined, lines: [line(I.Fries)] }, 0);
    if (ready) await a.op('kitchen.ready', { check: c.id }, { as: 'device:expo' });
  }
  return out;
}
