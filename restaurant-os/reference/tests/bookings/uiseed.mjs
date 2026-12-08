// A busy day for screenshots and the browser tests: Lunch and Dinner every
// day; today's bookings around now (some seated, one late, one confirmed,
// an agent booking, an online one with allergies and an occasion, a party
// of ten on joined tables), a waitlist of three (one texted), tomorrow's
// book, a block on the patio, and a paired host stand with Hana switched in.
//   import { uiSeed } from './uiseed.mjs'
// The day is pinned to an evening: the outlet takes a time zone whose local hour is 18 to 20 right
// now (eveningZone), so today's bookings around now fall in Dinner at any real hour; browsers use
// the same zone (w.zone).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { seed } from './seed.mjs';

/** A time zone the app knows (lib_util ZONES) whose local time is now between 18:00 and 21:00, closest to 19:30. */
export function eveningZone(appDir, at = Date.now()) {
  const src = readFileSync(join(appDir, 'pb', 'pb_hooks', 'lib_util.js'), 'utf8');
  const block = src.slice(src.indexOf('const ZONES = {'), src.indexOf('};', src.indexOf('const ZONES = {')));
  const zones = [...block.matchAll(/'?([A-Za-z_]+(?:\/[A-Za-z_]+)*)'?: \[/g)].map((m) => m[1]).filter((z) => z !== 'UTC');
  let best = null;
  for (const z of zones) {
    let parts;
    try {
      parts = new Intl.DateTimeFormat('en-GB', { timeZone: z, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(at));
    } catch {
      continue;
    }
    const m = Number(parts.find((p) => p.type === 'hour').value) * 60 + Number(parts.find((p) => p.type === 'minute').value);
    if (m < 18 * 60 || m >= 21 * 60) continue;
    const d = Math.abs(m - (19 * 60 + 30));
    if (best === null || d < best.d) best = { zone: z, d };
  }
  if (best === null) throw new Error('no time zone in lib_util ZONES is between 18:00 and 21:00 now');
  return best.zone;
}

export async function uiSeed(appDir, port, o = {}) {
  const zone = o.zone ?? eveningZone(appDir);
  const w = await seed(appDir, port, { devices: false, realistic: true, beforeShifts: o.beforeShifts, zone });
  w.zone = zone;
  const { api, T, staff, outlet } = w;
  const own = { as: 'owner' };
  const host = await api.device('host');
  await api.unlock('host', staff.Hana.id, '4325');
  const day = await api.op('bookings.day', {}, own);
  const today = day.today;
  const nowMin = day.now_min;
  if (nowMin < 18 * 60 || nowMin >= 21 * 60) throw new Error('the outlet clock is not in the evening (' + zone + ', minute ' + nowMin + ')');
  const tomorrow = new Date(Date.parse(today + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
  const hm = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const slot0 = Math.floor(nowMin / 15) * 15;
  const made = {};
  const book = async (key, p, as = own) => {
    const r = await api.call('bookings.create', Object.assign({ day: today }, p), as);
    if (r.status === 200) made[key] = r.body;
    return r.body;
  };
  // Today, around now (only times still to come or this slot).
  const plan = [
    ['kim', { time: hm(slot0), party: 4, name: 'Kim Lee', phone: '+60123450001', tables: [T.T5] }],
    ['ravi', { time: hm(slot0), party: 2, name: 'Ravi Kumar', phone: '+60123450002', tables: [T.T3] }],
    ['sofia', { time: hm(slot0 + 15), party: 2, name: 'Sofia Rossi', phone: '+60123450003', occasion: 'anniversary', tables: [T.T4] }],
    ['tan', { time: hm(slot0 + 30), party: 4, name: 'Mr and Mrs Tan, with their two grandchildren', phone: '+60123450004', allergies: { codes: ['peanuts'], note: 'No sesame' }, tables: [T.T6] }],
    ['big', { time: hm(slot0 + 45), party: 10, name: 'Aziz birthday', phone: '+60123450005', occasion: 'birthday', note: 'Cake at 9' }],
    ['amy', { time: hm(slot0 + 60), party: 3, name: 'Amy Chen', phone: '+60123450006', tables: [T.T7] }],
    ['joe', { time: hm(slot0 + 90), party: 2, name: 'Joe Park', email: 'joe@example.com' }],
    ['lee', { time: hm(slot0 + 120), party: 5, name: 'Lee family', phone: '+60123450008' }],
  ];
  for (const [k, p] of plan) if (slot0 + 120 < 23 * 60 + 30) await book(k, p);
  await book('agent', { time: hm(slot0 + 75), party: 2, name: 'Chat guest Nora', phone: '+60123450009' }, { as: 'agent' });
  if (made.ravi) await api.op('bookings.seat', { booking: made.ravi.id }, { as: 'device:host' });
  if (made.kim) await api.op('bookings.confirm', { booking: made.kim.id }, own);
  if (made.sofia) await api.op('bookings.confirm', { booking: made.sofia.id }, own);
  await api.op('bookings.walk-in', { party: 2, table: T.T1 }, { as: 'device:host' }).catch(() => null);
  await api.op('bookings.walk-in', { party: 4, table: T.P1 }, { as: 'device:host' }).catch(() => null);
  // Kim is late: run the minute job 20 minutes on.
  const fut = new Date(Date.parse(day.now) + 20 * 60000).toISOString();
  if (made.kim) await api.op('test.bk-cron', { job: 'minute', at: fut }, own).catch(() => null);
  // The waitlist.
  const w1 = await api.op('waitlist.add', { name: 'Hiro Sato', party: 2, phone: '+60123450020', quote_min: 15 }, { as: 'device:host' });
  await api.op('waitlist.add', { name: 'Grace', party: 4, quote_min: 30 }, { as: 'device:host' });
  await api.op('waitlist.add', { name: 'Omar and friends', party: 6, phone: '+60123450022', quote_min: 45 }, { as: 'device:host' });
  await api.op('waitlist.notify', { entry: w1.id }, { as: 'device:host' });
  // Tomorrow.
  const names = ['Ana', 'Ben Wong', 'Chloe', 'Daniel', 'Elena', 'Farid', 'Gita', 'Hugo', 'Ines', 'Jun', 'Kai', 'Lina'];
  const times = ['12:00', '12:15', '12:30', '13:00', '18:00', '18:30', '19:00', '19:00', '19:30', '19:45', '20:00', '20:30'];
  for (let i = 0; i < names.length; i++) await api.call('bookings.create', { day: tomorrow, time: times[i], party: 2 + (i % 4), name: names[i], phone: '+6012345' + String(1000 + i) }, own);
  await api.op('booking-shifts.block', { day: today, from: '15:00', to: '17:00', tables: [T.P1, T.P2], reason: 'Private event' }, own);
  return Object.assign(w, { host, made, today, tomorrow, nowMin, waitlist: { w1 } });
}
