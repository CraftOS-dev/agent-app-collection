#!/usr/bin/env node
/**
 * Live service for a demo: keeps the seeded demo restaurant trading at the
 * real time, through the app's own operations, so the floor, the kitchen,
 * Home and the reports move while someone looks at them.
 *
 *   node tools/dev/live_service.mjs <app dir> <port> [--state <file>] [--tick 6]
 *        [--min 0.35] [--busy <share>] [--speed 1.5] [--outlets A,B] [--once]
 *
 * It reads the --state file seed_demo.mjs wrote (default <app dir>/demo-state.json:
 * the owner's sign-in, the outlets, the paired devices and the staff PINs)
 * and, every tick, for each outlet:
 *
 *   - seats walk-ins on free tables until the floor is as full as the hour
 *     asks (lunch and dinner peaks; never under --min, or always --busy),
 *     the section's server opening the check on the handheld (the register
 *     at an outlet without one) with an order for the party;
 *   - seats tonight's bookings as their guests arrive (a few minutes either
 *     side of the time) on the host stand, and takes their order;
 *   - sends each order to the kitchen a few minutes after seating; once the
 *     dishes' prep time is up the stations bump their tickets (the table's
 *     green bell), and a minute or three later the pass sends the food out;
 *     now and then adds a round of drinks or desserts, prints the bill when
 *     the party is done and takes the payment (card, QR, e-wallet or cash) a
 *     few minutes later;
 *   - clocks the crew in and out on the time clock as their published shifts
 *     start and end; new tables go to servers on the clock (the section's
 *     own first), and a table held by someone off the clock is handed over;
 *   - cleans a table a few minutes after it went dirty;
 *   - runs the delivery platform's orders (accepted, cooked, collected) and
 *     keys in a new one every five minutes or so in the lunch and dinner hours.
 *
 * --speed divides every duration (1 = a real restaurant's pace; the default
 * 1.5 turns tables a little faster so a demo sees the whole cycle). Every
 * record is made by an operation; nothing is written raw. Stop it with Ctrl+C:
 * the open checks stay open and the next run picks them up.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const argv = process.argv.slice(2);
const APP = argv[0];
const PORT = Number(argv[1]);
if (!APP || !PORT) {
  console.error('usage: node tools/dev/live_service.mjs <app dir> <port> [--state <file>] [--tick 6] [--min 0.35] [--busy <share>] [--speed 1.5] [--outlets A,B] [--once]');
  process.exit(2);
}
const flag = (name, dflt) => {
  const i = argv.indexOf('--' + name);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : dflt;
};
const STATE = JSON.parse(readFileSync(flag('state', join(APP, 'demo-state.json')), 'utf8'));
const TICK_MS = Math.max(2, Number(flag('tick', 6))) * 1000;
const MIN_SHARE = Math.max(0, Math.min(1, Number(flag('min', 0.35))));
const BUSY = flag('busy', '') === '' ? null : Math.max(0, Math.min(1, Number(flag('busy', 0))));
const SPEED = Math.max(0.25, Number(flag('speed', 1.5)));
const ONLY = String(flag('outlets', 'A,B')).toUpperCase().split(',');
const ONCE = argv.includes('--once');

const { client } = await import(pathToFileURL(join(APP, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port: PORT, app: APP, owner: STATE.owner.email, password: STATE.owner.password });
const OWNER = 'owner';

/* ------------------------------------------------------------------ helpers */

const rnd = Math.random;
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
function wpick(pairs) {
  let x = rnd() * pairs.reduce((s, p) => s + p[1], 0);
  for (const p of pairs) {
    x -= p[1];
    if (x <= 0) return p[0];
  }
  return pairs[pairs.length - 1][0];
}
/** A stable number in [a, b] for a record (so a restart keeps each table's pace). */
function hashIn(id, salt, a, b) {
  let h = 2166136261 >>> 0;
  for (const ch of id + ':' + salt) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return a + (h % (b - a + 1));
}
const msOf = (iso) => (iso ? Date.parse(String(iso).replace(' ', 'T')) : 0);
const minsSince = (iso, now) => (msOf(iso) > 0 ? (now - msOf(iso)) / 60000 : Infinity);

function localMin(zone, now) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(now));
  const h = Number(parts.find((p) => p.type === 'hour').value);
  const m = Number(parts.find((p) => p.type === 'minute').value);
  return h * 60 + m;
}
const clock = (zone) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());

/** How full the floor should be at a local minute of the day (lunch and dinner peaks). */
function targetShare(min) {
  const at = (pts) => {
    for (let i = 1; i < pts.length; i++) {
      const [m0, v0] = pts[i - 1];
      const [m1, v1] = pts[i];
      if (min <= m1) return v0 + ((v1 - v0) * (min - m0)) / Math.max(1, m1 - m0);
    }
    return pts[pts.length - 1][1];
  };
  const share = at([
    [0, 0.05],
    [11 * 60, 0.1],
    [11 * 60 + 30, 0.3],
    [12 * 60, 0.62],
    [12 * 60 + 30, 0.8],
    [13 * 60 + 30, 0.72],
    [14 * 60 + 15, 0.4],
    [15 * 60, 0.22],
    [17 * 60 + 30, 0.3],
    [18 * 60 + 30, 0.65],
    [19 * 60 + 30, 0.88],
    [20 * 60 + 45, 0.8],
    [21 * 60 + 45, 0.45],
    [22 * 60 + 30, 0.2],
    [24 * 60, 0.05],
  ]);
  return BUSY !== null ? BUSY : Math.max(MIN_SHARE, share);
}

const log = (O, text) => console.log(`[live ${clock(O.zone)} ${O.name}] ${text}`);
const refused = (O, what, r) => log(O, `${what} refused: ${r.status} ${(r.body && (r.body.code || r.body.message)) || ''}`);

/* ---------------------------------------------------------------- the menu */

async function menuOf(O) {
  const g = await api.op('menu.grid', { outlet: O.id, mode: 'dine_in' }, { as: OWNER });
  const list = (x) => (Array.isArray(x) ? x : Object.values(x || {}));
  const groups = new Map(list(g.groups).map((x) => [x.id, x]));
  const course = new Map(list(g.categories).map((c) => [c.id, c.course]));
  const items = list(g.items).filter((it) => !it.eighty_six && it.price_minor > 0);
  const by = (c) => items.filter((it) => (it.course || course.get(it.category)) === c);
  return { groups, mains: by('mains'), starters: by('starters'), desserts: by('desserts'), drinks: by('drinks'), prep: new Map(items.map((it) => [it.id, it.prep_min || 8])) };
}

/** A line of an item with a choice in every group that asks for one. */
function lineOf(M, it, seat) {
  const ln = { item: it.id, qty: 1 };
  if (seat > 0) ln.seat = seat;
  const mods = [];
  for (const gid of it.groups || []) {
    const grp = M.groups.get(typeof gid === 'string' ? gid : gid.id);
    if (!grp || !Array.isArray(grp.options) || grp.options.length === 0) continue;
    if ((grp.min || 0) >= 1) mods.push({ group: grp.id, option: pick(grp.options) });
  }
  if (mods.length > 0) ln.mods = mods;
  return ln;
}

/** An order for a party; a delivery or takeaway order has no seats (seated false). */
function orderFor(M, covers, bar, seated = true) {
  const lines = [];
  for (let s = 1; s <= covers; s++) {
    const seat = seated ? s : 0;
    if (!bar && M.mains.length > 0 && rnd() < 0.92) lines.push(lineOf(M, pick(M.mains), seat));
    if (M.drinks.length > 0 && rnd() < (bar ? 1 : seated ? 0.85 : 0.5)) lines.push(lineOf(M, pick(M.drinks), seat));
  }
  const shares = bar ? (rnd() < 0.4 ? 1 : 0) : Math.max(0, Math.round(covers / 2 - 0.3));
  for (let i = 0; i < shares && M.starters.length > 0; i++) lines.push(lineOf(M, pick(M.starters), 0));
  if (lines.length === 0 && M.mains.length > 0) lines.push(lineOf(M, pick(M.mains), seated ? 1 : 0));
  return lines;
}

function extrasFor(M, covers) {
  const lines = [];
  const n = Math.max(1, Math.round(covers * (0.3 + rnd() * 0.5)));
  for (let i = 0; i < n; i++) {
    const list = rnd() < 0.55 && M.desserts.length > 0 ? M.desserts : M.drinks;
    if (list.length > 0) lines.push(lineOf(M, pick(list), ri(1, covers)));
  }
  return lines;
}

/* ------------------------------------------------------------ the people */

const STAFF = STATE.staff;
const KEY = ['A', 'B'];

function outletState(i) {
  const o = STATE.outlets[i];
  const tag = KEY[i];
  const people = (role) => Object.entries(STAFF).filter(([, s]) => s.outlet === tag && s.role === role).map(([name, s]) => ({ name, ...s }));
  const handheld = o.devices.HH || o.devices.R1;
  return {
    id: o.id,
    name: o.name,
    zone: o.zone,
    currency: o.currency,
    tag,
    dev: { order: handheld, till: o.devices.R1 || handheld, host: o.devices.HO || handheld, pass: o.devices.EX || null, station: o.devices.K1 || null, clock: o.devices.KI || null },
    byId: new Map(Object.entries(STAFF).filter(([, s]) => s.outlet === tag || s.outlet === 'all').map(([name, s]) => [s.id, { name, ...s }])),
    duty: [],
    clockedOut: new Set(),
    today: '',
    servers: people('server'),
    cashier: people('cashier')[0] || people('manager')[0] || null,
    bar: people('bartender'),
    host: people('host')[0] || people('manager')[0] || null,
    manager: people('manager')[0] || null,
    sessions: new Map(),
    extras: new Set(),
    roundAt: new Map(),
    transferred: new Set(),
    bumped: new Map(),
    served: new Set(),
    menu: null,
  };
}

/** The device acting as a person: switched in once, again when the session ends. */
async function asPerson(O, dev, person) {
  if (!dev || !person) return OWNER;
  const key = dev.token + '|' + person.id;
  if (O.sessions.has(key)) return { device: dev.token, session: O.sessions.get(key) };
  const r = await api.call('devices.unlock', { staff: person.id, pin: person.pin }, { as: { device: dev.token } });
  if (r.status !== 200 || !r.body || !r.body.session_token) {
    refused(O, 'switch in ' + person.name, r);
    return OWNER;
  }
  for (const k of [...O.sessions.keys()]) if (k.startsWith(dev.token + '|')) O.sessions.delete(k);
  O.sessions.set(key, r.body.session_token);
  return { device: dev.token, session: r.body.session_token };
}

/** Run an op as a person on a device; a lapsed session is switched in again once, else the owner does it. */
async function act(O, dev, person, op, params) {
  let as = await asPerson(O, dev, person);
  let r = await api.call(op, params, { as });
  if ((r.status === 401 || r.status === 403) && as !== OWNER) {
    O.sessions.clear();
    as = await asPerson(O, dev, person);
    r = await api.call(op, params, { as });
    if (r.status === 401 || r.status === 403) r = await api.call(op, params, { as: OWNER });
  }
  return r;
}

/** Who takes a new table: the section's server when on the clock, else a server (a bartender at the bar) who is on now. */
function serverFor(O, floor, table) {
  const on = O.duty;
  const bar = on.filter((p) => p.role === 'bartender');
  const floorStaff = on.filter((p) => p.role === 'server');
  if (table.kind === 'bar_seat' && bar.length > 0) return pick(bar);
  const sec = (floor.sections || []).find((s) => s.active && s.tables.includes(table.id));
  const named = sec ? floorStaff.find((p) => p.id === sec.staff) : null;
  if (named) return named;
  if (floorStaff.length > 0) return pick(floorStaff);
  if (bar.length > 0) return pick(bar);
  return on.find((p) => p.role === 'manager') || O.manager;
}
const staffById = (O, id) => O.byId.get(id) || null;

/**
 * The crew keeps the roster: each person clocks in on the time clock at the
 * start of their published shift (a few minutes either side) and out at its
 * end; O.duty is who is on now. A table still held by someone who is not on
 * the clock goes to a server who is (checks.transfer).
 */
async function team(O, now) {
  if (O.shiftsAt === undefined || now - O.shiftsAt > 5 * 60000) {
    const w = await api.call('schedule.week', { outlet: O.id, day: O.today, shifts: true }, { as: OWNER });
    O.shifts = w.status === 200 ? (w.body.shifts || []).filter((s) => s.status === 'published' && s.staff) : O.shifts || [];
    O.shiftsAt = now;
  }
  const b = await api.call('clock.board', { outlet: O.id }, { as: OWNER });
  if (b.status !== 200) return;
  O.today = b.body.day;
  const onIds = new Set((b.body.on || []).map((x) => x.id));
  const min = localMin(O.zone, now);
  const hm = (v) => Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5));
  for (const s of O.shifts || []) {
    if (s.day && s.day !== O.today) continue;
    const who = O.byId.get(s.staff);
    if (!who) continue;
    const start = hm(s.start);
    let end = hm(s.end);
    if (end <= start) end += 1440;
    const early = hashIn(s.id || s.staff, 'in', -6, 3);
    const late = hashIn(s.id || s.staff, 'out', 0, 8);
    if (!onIds.has(s.staff) && !O.clockedOut.has(s.staff) && min >= start + early && min < end) {
      if (await punch(O, who, 'in')) {
        onIds.add(s.staff);
        log(O, `${who.name} clocked in`);
      }
    } else if (onIds.has(s.staff) && min >= end + late) {
      const st = (b.body.on || []).find((x) => x.id === s.staff);
      if (st && st.state === 'break') await punch(O, who, 'break_end');
      if (await punch(O, who, 'out')) {
        onIds.delete(s.staff);
        O.clockedOut.add(s.staff);
        log(O, `${who.name} clocked out`);
      }
    }
  }
  O.duty = [...onIds].map((id) => O.byId.get(id)).filter(Boolean);
}

/** A punch on the outlet's time clock: the person switches in with their PIN, punches, and the clock locks again. */
async function punch(O, who, kind) {
  const dev = O.dev.clock;
  const as = dev ? await asPerson(O, dev, who) : OWNER;
  const r = await api.call('clock.punch', { outlet: O.id, kind }, { as });
  if (dev && as !== OWNER) {
    await api.call('devices.lock', {}, { as });
    for (const k of [...O.sessions.keys()]) if (k.startsWith(dev.token + '|')) O.sessions.delete(k);
  }
  if (r.status !== 200) refused(O, `${who.name} ${kind}`, r);
  return r.status === 200;
}

/* -------------------------------------------------------------- one tick */

const PARTY = [[1, 6], [2, 40], [3, 14], [4, 26], [5, 5], [6, 7], [8, 2]];
const TENDER = [['card', 46], ['duitnow_qr', 14], ['tng', 14], ['grabpay', 6], ['cash', 20]];

async function tick(O) {
  const now = Date.now();
  if (O.menu === null) O.menu = await menuOf(O);
  await team(O, now);
  const fr = await api.call('floor.live', { outlet: O.id }, { as: OWNER });
  if (fr.status !== 200) return refused(O, 'floor.live', fr);
  const floor = fr.body;
  const seats = floor.items.filter((l) => (l.kind === 'table' || l.kind === 'bar_seat') && !l.hidden);
  const lunch = localMin(O.zone, now) < 16 * 60;
  const dur = (c) => (lunch ? (c.covers <= 2 ? hashIn(c.id, 'd', 38, 58) : hashIn(c.id, 'd', 48, 72)) : c.covers <= 2 ? hashIn(c.id, 'd', 55, 80) : hashIn(c.id, 'd', 70, 105)) / SPEED;

  // The tables in service, one step each per tick.
  for (const l of seats) {
    const c = l.check;
    if (!c) continue;
    // A table held by someone who is not on the clock goes to a server who is.
    if (c.staff && O.duty.length > 0 && !O.duty.some((p) => p.id === c.staff) && !O.transferred.has(c.id)) {
      O.transferred.add(c.id);
      const to = serverFor(O, floor, l);
      const mgr = O.duty.find((p) => p.role === 'manager') || null;
      if (to && to.id !== c.staff) {
        const r = await act(O, O.dev.order, mgr, 'checks.transfer', { check: c.id, to_staff: to.id });
        if (r.status !== 200) refused(O, 'hand over ' + l.label, r);
        else {
          c.staff = to.id;
          log(O, `${l.label} handed to ${to.name}`);
        }
      }
    }
    const who = staffById(O, c.staff) || serverFor(O, floor, l);
    const sat = minsSince(c.opened_at, now);
    if (c.state === 'seated') {
      if (c.lines === 0) {
        const r = await act(O, O.dev.order, who, 'checks.add-lines', { check: c.id, lines: orderFor(O.menu, Math.max(1, c.covers), l.kind === 'bar_seat') });
        if (r.status !== 200) refused(O, 'order ' + l.label, r);
        else log(O, `ordered at ${l.label}`);
      } else if (sat >= hashIn(c.id, 'f', 2, 5) / SPEED) {
        const r = await act(O, O.dev.order, who, 'checks.fire', { check: c.id });
        if (r.status !== 200) refused(O, 'fire ' + l.label, r);
        else log(O, `sent ${l.label} to the kitchen`);
      }
    } else if (c.state === 'ordered') {
      // One round of the order: its lines as they are now (another round adds lines, so a new key).
      const key = c.id + ':' + c.lines;
      const sent = minsSince(O.roundAt.get(c.id) || c.first_sent_at || c.opened_at, now);
      if (!O.served.has(key)) {
        if (c.ready > 0) {
          // On the pass (the table's green bell) for a minute or three, then the pass sends it out.
          if (now - (O.bumped.get(key) || 0) >= (hashIn(key, 's', 60, 180) * 1000) / SPEED) {
            const r = O.dev.pass ? await api.call('kitchen.ready', { check: c.id }, { as: { device: O.dev.pass.token } }) : await api.call('kitchen.ready', { check: c.id, outlet: O.id }, { as: OWNER });
            if (r.status !== 200) refused(O, 'serve ' + l.label, r);
            else {
              O.served.add(key);
              log(O, `food served at ${l.label}`);
            }
          }
        } else if (!O.bumped.has(key)) {
          // Each station bumps its tickets of the round once the dishes' prep time is up.
          if (sent >= hashIn(key, 'p', 9, 17) / SPEED) {
            const k = await api.call('kitchen.check', { check: c.id }, { as: OWNER });
            let n = 0;
            for (const tk of (k.status === 200 && k.body.tickets) || []) {
              if (tk.done_at) continue;
              let r = O.dev.station ? await api.call('kitchen.bump', { ticket: tk.id }, { as: { device: O.dev.station.token } }) : null;
              if (r === null || r.status !== 200) r = await api.call('kitchen.bump', { ticket: tk.id }, { as: OWNER });
              if (r.status === 200) n++;
            }
            O.bumped.set(key, now);
            if (n > 0) log(O, `food up for ${l.label}`);
          }
        } else if (now - O.bumped.get(key) > 20000) {
          // Bumped and nothing waits on the pass (drinks only, or served on bump): the round is out.
          O.served.add(key);
        }
      } else if (!O.extras.has(c.id) && sat >= dur(c) * 0.55 && hashIn(c.id, 'x', 0, 9) < 4) {
        O.extras.add(c.id);
        const r = await act(O, O.dev.order, who, 'checks.add-lines', { check: c.id, lines: extrasFor(O.menu, Math.max(1, c.covers)) });
        if (r.status === 200) {
          await act(O, O.dev.order, who, 'checks.fire', { check: c.id });
          O.roundAt.set(c.id, new Date().toISOString());
          log(O, `another round at ${l.label}`);
        }
      } else if (sat >= dur(c)) {
        const r = await act(O, O.dev.order, who, 'checks.print', { check: c.id });
        if (r.status !== 200) refused(O, 'bill ' + l.label, r);
        else log(O, `bill printed for ${l.label}`);
      }
    } else if (c.state === 'printed' && minsSince(c.printed_at, now) >= hashIn(c.id, 'b', 2, 6) / SPEED) {
      let tender = wpick(TENDER);
      const pay = (t) => {
        const p = { tender: t };
        if (t === 'card') p.ref = 'AUTH ' + ri(100000, 999999);
        if (t !== 'cash' && rnd() < 0.1) p.tip_minor = ri(2, 10) * 100;
        return act(O, O.dev.order, who, 'checks.pay', { check: c.id, payments: [p], key: 'live-' + c.id + '-' + ri(1000, 9999) });
      };
      let r = await pay(tender);
      if (r.status !== 200 && tender !== 'card') {
        tender = 'card';
        r = await pay(tender);
      }
      if (r.status !== 200) refused(O, 'pay ' + l.label, r);
      else log(O, `${l.label} paid by ${tender}`);
    }
  }

  // Dirty tables cleaned a few minutes after.
  for (const l of seats) {
    if (l.state !== 'dirty') continue;
    if (minsSince(l.status_at, now) < hashIn(l.id + (l.status_at || ''), 'c', 2, 5) / SPEED) continue;
    const r = await act(O, O.dev.host, O.host, 'tables.status', { table: l.id, status: 'free' });
    if (r.status !== 200) refused(O, 'clean ' + l.label, r);
    else log(O, `${l.label} cleaned`);
  }

  // Tonight's bookings, seated as their guests arrive.
  const day = await api.call('bookings.day', { outlet: O.id }, { as: OWNER });
  if (day.status === 200) {
    for (const b of day.body.bookings || []) {
      if (!['booked', 'confirmed', 'late'].includes(b.status)) continue;
      // The guests come a few minutes either side of the time.
      if (msOf(b.starts_at) === 0 || now < msOf(b.starts_at) + hashIn(b.id, 'a', -6, 10) * 60000) continue;
      const r = await act(O, O.dev.host, O.host, 'bookings.seat', b.tables && b.tables.length > 0 ? { booking: b.id, tables: b.tables } : { booking: b.id });
      if (r.status !== 200) {
        if (r.status !== 409) refused(O, 'seat booking ' + b.name, r);
        continue;
      }
      log(O, `${b.name}, party of ${b.party}, seated at ${(b.table_labels || []).join('+') || 'a table'}`);
    }
  }

  await deliveries(O, now);

  // Walk-ins until the floor is as full as the hour asks.
  const fr2 = await api.call('floor.live', { outlet: O.id }, { as: OWNER });
  if (fr2.status !== 200) return;
  const fl = fr2.body;
  const all = fl.items.filter((l) => (l.kind === 'table' || l.kind === 'bar_seat') && !l.hidden && l.state !== 'blocked');
  const busy = all.filter((l) => l.check).length;
  const want = Math.round(targetShare(localMin(O.zone, now)) * all.length);
  let room = Math.min(3, want - busy);
  while (room > 0 && rnd() < 0.75) {
    room--;
    const party = wpick(PARTY);
    const free = all.filter((l) => l.state === 'free' && !l.check);
    const fits = free.filter((l) => (l.kind === 'bar_seat' ? party <= 1 : l.seats >= party && (l.seats_min || 1) <= party && l.seats - party <= 3));
    const table = fits.length > 0 ? pick(fits) : null;
    if (!table) continue;
    const who = serverFor(O, fl, table);
    const r = await act(O, O.dev.order, who, 'checks.open', { outlet: O.id, mode: 'dine_in', table: table.id, covers: party, lines: orderFor(O.menu, party, table.kind === 'bar_seat') });
    if (r.status !== 200) refused(O, 'seat ' + table.label, r);
    else {
      table.state = 'seated';
      table.check = { id: r.body.id };
      log(O, `walk-in of ${party} seated at ${table.label} (${who ? who.name : 'owner'})`);
    }
  }
}

/**
 * The delivery platform's orders: a new one is accepted within a minute, the
 * stations bump it and the pass marks it ready after its prep time, and the
 * rider collects it a few minutes later (the platform pays: the check closes
 * with the channel's tender). In the lunch and dinner hours a new order comes
 * in every five minutes or so, keyed in on the register.
 */
async function deliveries(O, now) {
  if (O.channel === undefined) {
    const ch = await api.call('channels.list', { outlet: O.id }, { as: OWNER });
    O.channel = (ch.status === 200 ? (ch.body.channels || []).find((c) => c.kind === 'delivery' && c.active && !c.archived) : null) || null;
  }
  if (O.channel === null) return;
  const lr = await api.call('channel-orders.list', { outlet: O.id, show: 'live' }, { as: OWNER });
  for (const o of (lr.status === 200 && lr.body.orders) || []) {
    const age = (o.age_sec || 0) / 60;
    const events = o.events || [];
    const since = events.length > 0 ? minsSince(events[events.length - 1].at, now) : age;
    const tag = o.display_id || 'order';
    if (o.status === 'new') {
      if (age < 1 / SPEED) continue;
      const r = await act(O, O.dev.till, O.cashier, 'channel-orders.accept', { order: o.id, prep_min: hashIn(o.id, 'q', 12, 20) });
      if (r.status !== 200) refused(O, 'accept ' + tag, r);
      else log(O, `${O.channel.name} ${tag} accepted`);
    } else if (o.status === 'ready') {
      if (since < hashIn(o.id, 'd', 3, 9) / SPEED) continue;
      const r = await act(O, O.dev.till, O.cashier, 'channel-orders.done', { order: o.id, status: 'delivered' });
      if (r.status !== 200) refused(O, 'hand over ' + tag, r);
      else log(O, `${tag} collected by the rider`);
    } else if (o.check && o.check.id && age >= hashIn(o.id, 'p', 12, 20) / SPEED && !O.served.has('o:' + o.id)) {
      const k = await api.call('kitchen.check', { check: o.check.id }, { as: OWNER });
      for (const tk of (k.status === 200 && k.body.tickets) || []) if (!tk.done_at) await api.call('kitchen.bump', { ticket: tk.id }, { as: OWNER });
      const r = O.dev.pass ? await api.call('kitchen.ready', { check: o.check.id }, { as: { device: O.dev.pass.token } }) : await api.call('kitchen.ready', { check: o.check.id, outlet: O.id }, { as: OWNER });
      if (r.status !== 200) refused(O, 'ready ' + tag, r);
      else {
        O.served.add('o:' + o.id);
        log(O, `${tag} ready for the rider`);
      }
    }
  }
  const min = localMin(O.zone, now);
  const open = (min >= 11 * 60 + 15 && min <= 14 * 60 + 30) || (min >= 17 * 60 + 30 && min <= 22 * 60);
  if (!open || rnd() > (TICK_MS / (8 * 60000)) * SPEED) return;
  const n = O.channelCount = (O.channelCount || 0) + 1;
  const first = ['Aiman', 'Nadia', 'Wei Jie', 'Kavitha', 'Hafiz', 'Mei', 'Arif', 'Siti', 'Jun', 'Priya', 'Daniel', 'Aisyah'];
  const r = await act(O, O.dev.till, O.cashier, 'channel-orders.add', {
    channel: O.channel.id,
    lines: orderFor(O.menu, wpick([[1, 55], [2, 35], [3, 10]]), false, false),
    external_id: 'live-' + Date.now().toString(36) + '-' + n,
    display_id: 'MG-' + ri(6000, 6999),
    mode: 'delivery',
    name: pick(first) + ' ' + String.fromCharCode(65 + ri(0, 25)) + '.',
    phone: '+6012' + ri(1000000, 9999999),
    paid: true,
  });
  if (r.status !== 200) refused(O, 'new delivery order', r);
  else log(O, `new ${O.channel.name} order`);
}

/* ------------------------------------------------------------------ run */

const OUTLETS = STATE.outlets.map((_, i) => outletState(i)).filter((O) => ONLY.includes(O.tag));
console.log(`[live] ${STATE.brand || 'demo'}: ${OUTLETS.map((O) => O.name).join(', ')}; a tick every ${TICK_MS / 1000} s, pace x${SPEED}${BUSY !== null ? ', floor ' + Math.round(BUSY * 100) + '% full' : ', at least ' + Math.round(MIN_SHARE * 100) + '% full'}. Ctrl+C stops.`);
for (;;) {
  for (const O of OUTLETS) {
    try {
      await tick(O);
    } catch (err) {
      log(O, 'tick failed: ' + (err && err.message ? err.message : err));
      O.menu = null;
    }
  }
  if (ONCE) break;
  await new Promise((r) => setTimeout(r, TICK_MS));
}
