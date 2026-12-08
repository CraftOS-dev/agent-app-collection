// A rush: 60 fires from 6 registers in parallel (some fired twice at once
// from two registers), while two kitchen screens bump what they see.
// Nothing may be lost or duplicated.   node burst.mjs <app dir> <port>
import { api, setup, seedMenu, devices, line } from './common.mjs';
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

const regs = [];
for (let i = 1; i <= 6; i++) {
  const pin = String(3000 + i * 11);
  const s = await a.op('staff.add', { name: 'Server ' + i, role: 'server', pin }, own);
  await a.device('register', { key: 'r' + i });
  const u = await a.unlock('r' + i, s.id, pin);
  if (u.status !== 200) throw new Error('unlock ' + JSON.stringify(u.body));
  regs.push('device:r' + i);
}

const LINES = [
  line(I.Burger, { mods: [{ group: G.doneness, option: O.Rare }] }),
  line(I.Fries),
  line(I['Iced tea']),
  line(I['Burger set'], { mods: [{ group: G.doneness, option: O.Rare }, { group: G.side, option: O['set:Fries'] }, { group: G.drink, option: O['set:Beer'] }] }),
];

// Open 60 checks (10 per register), then fire them all at once; 10 of them from a second register at the same moment.
const opened = await Promise.all(Array.from({ length: 60 }, (_, i) => a.op('checks.open', { mode: 'counter', lines: LINES }, { as: regs[i % 6] })));
t('60 checks opened', opened.length === 60 && new Set(opened.map((c) => c.id)).size === 60);
let bumps = 0;
let stop = false;
const bumper = async (as, station) => {
  while (!stop) {
    const b = await a.op('kitchen.board', { station }, { as });
    for (const tk of b.tickets.slice(0, 2)) {
      const r = await a.call('kitchen.bump', { ticket: tk.id }, { as });
      if (r.status === 200 && r.body.already === false) bumps++;
    }
    await new Promise((r) => setTimeout(r, 30));
  }
};
const loops = [bumper('device:grill', S.grill), bumper('device:fry', S.fry)];
const started = Date.now();
const fires = await Promise.all(
  opened.flatMap((c, i) => {
    const one = a.call('checks.fire', { check: c.id, expected_version: c.version }, { as: regs[i % 6] });
    return i < 10 ? [one, a.call('checks.fire', { check: c.id }, { as: regs[(i + 3) % 6] })] : [one];
  }),
);
const ms = Date.now() - started;
stop = true;
await Promise.all(loops);
const ok = fires.filter((r) => r.status === 200);
t('every fire answered (no 5xx)', fires.every((r) => r.status < 500), fires.filter((r) => r.status >= 500).map((r) => r.body));
t('fired lines: exactly 4 per check, once', ok.reduce((n, r) => n + (r.body.fired || []).length, 0) === 240, ok.map((r) => (r.body.fired || []).length));

// Every check: 3 tickets (grill, fry, bar), 6 items (burger, fries, tea, set, set fries, set beer), no duplicates.
let bad = [];
const lines = new Map();
for (const c of opened) {
  const k = await a.op('kitchen.check', { check: c.id }, own);
  const items = k.tickets.flatMap((x) => x.items);
  const stations = k.tickets.map((x) => x.station).sort();
  if (k.tickets.length !== 3 || items.length !== 6 || new Set(stations).size !== 3) bad.push({ check: c.number, tickets: k.tickets.length, items: items.length });
  for (const it of items) {
    const key = it.line + '/' + it.part;
    lines.set(key, (lines.get(key) || 0) + 1);
  }
}
t('every check: 3 tickets and 6 items', bad.length === 0, bad.slice(0, 5));
t('no kitchen item twice', [...lines.values()].every((n) => n === 1) && lines.size === 360, lines.size);
const ov = await a.op('kitchen.overview', {}, own);
const open = ov.stations.reduce((n, s) => n + s.open, 0);
t('open plus bumped tickets add up to 180', open + ov.totals.done_today === 180, { open, done: ov.totals.done_today, bumps });
const ob = await a.op('board.orders', {}, { as: 'device:board' });
t('every order is on the board once', ob.preparing.length + ob.ready.length === 60 && new Set([...ob.preparing, ...ob.ready].map((x) => x.number)).size === 60, { preparing: ob.preparing.length, ready: ob.ready.length });
console.log('60 fires (70 calls) in ' + ms + ' ms while ' + bumps + ' tickets were bumped');

done('kitchen burst');
