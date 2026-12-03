// The bookings test world on a fresh database: a Malaysian outlet with a
// public address, staff (a host and a server with PINs), one menu item to
// sell, a floor of 16 seats kinds (walk-in two-tops, online two- and
// four-tops, an in-house four-top, combinable six- and four-tops side by
// side, bar seats, a patio), and booking shifts: Lunch and Dinner on every
// day but today, and an all-day shift on today's weekday so today's flows
// work at any hour. With o.zone the outlet takes that time zone first.
//   import { seed } from './seed.mjs'
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export async function seed(appDir, port, o = {}) {
  const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
  const api = client({ port, app: appDir });
  const s = await api.setup();
  const outlet = s.outlet.id;
  const own = { as: 'owner' };
  await api.op('outlets.update', { outlet, address: '12 Jalan Telawi, Bangsar', phone: '+60 3 2201 1234', public_slug: 'bangsar' }, own);
  // o.zone: the outlet's time zone, so a browser suite can set the outlet's local hour (uiseed.mjs eveningZone).
  if (o.zone) await api.op('outlets.update', { outlet, timezone: o.zone }, own);
  const roles = await api.op('roles.list', {}, own);
  const role = (code) => roles.find((r) => r.code === code).id;
  const staff = {};
  for (const [name, short, code, colour, pin] of [
    ['Hana Ali', 'Hana', 'host', 11, '4325'],
    ['Ben Tan', 'Ben', 'server', 3, '4321'],
    ['Cara Lim', 'Cara', 'server', 9, '4322'],
  ])
    staff[short] = await api.op('staff.add', { name, display_name: short, role: role(code), colour, pin }, own);

  const st = await api.op('stations.list', { outlet }, own);
  const stations = st.stations ?? st;
  const kitchen = stations.find((x) => x.kind === 'prep') ?? (await api.op('stations.add', { outlet, name: 'Kitchen', kind: 'prep' }, own));
  const cat = await api.op('categories.add', { name: 'Mains', station: kitchen.id, course: 'mains' }, own);
  const item = await api.op('items.add', { name: 'Nasi lemak', category: cat.id, price: '22.00', prep_min: 8, tax_class: 'food', status: 'live' }, own);
  await api.op('menus.add', { outlet, name: 'All day' }, own).catch(() => null);

  const main = (await api.op('areas.list', {}, own))[0];
  const L = [];
  const add = (x) => L.push(Object.assign({ op: 'add' }, x));
  add({ kind: 'wall', x: 1300, y: 0, w: 14, h: 600 });
  add({ kind: 'label', label: 'Bar', x: 860, y: 920, w: 160, h: 50 });
  add({ kind: 'table', label: 'T1', shape: 'round', seats: 2, x: 100, y: 110, w: 80, h: 80, availability: 'walk_in' });
  add({ kind: 'table', label: 'T2', shape: 'round', seats: 2, x: 290, y: 110, w: 80, h: 80, availability: 'walk_in' });
  add({ kind: 'table', label: 'T3', shape: 'round', seats: 2, x: 480, y: 110, w: 80, h: 80, availability: 'online' });
  add({ kind: 'table', label: 'T4', shape: 'round', seats: 2, x: 670, y: 110, w: 80, h: 80, availability: 'online' });
  add({ kind: 'table', label: 'T5', shape: 'square', seats: 4, x: 120, y: 360, w: 100, h: 100 });
  add({ kind: 'table', label: 'T6', shape: 'square', seats: 4, x: 360, y: 360, w: 100, h: 100 });
  add({ kind: 'table', label: 'T7', shape: 'square', seats: 4, x: 600, y: 360, w: 100, h: 100 });
  add({ kind: 'table', label: 'T8', shape: 'square', seats: 4, x: 120, y: 560, w: 100, h: 100, availability: 'in_house' });
  add({ kind: 'table', label: 'T9', shape: 'rect', seats: 6, x: 860, y: 360, w: 190, h: 100, combinable: true });
  add({ kind: 'table', label: 'T10', shape: 'rect', seats: 6, x: 860, y: 500, w: 190, h: 100, combinable: true });
  add({ kind: 'table', label: 'T11', shape: 'square', seats: 4, x: 360, y: 560, w: 100, h: 100, combinable: true });
  add({ kind: 'table', label: 'T12', shape: 'square', seats: 4, x: 500, y: 560, w: 100, h: 100, combinable: true });
  [0, 1, 2, 3].forEach((i) => add({ kind: 'bar_seat', label: 'B' + (i + 1), shape: 'round', seats: 1, x: 760 + i * 95, y: 790, w: 54, h: 54 }));
  await api.op('floor.save', { area: main.id, expected_version: 0, edits: L }, own);
  const patio = await api.op('areas.add', { name: 'Patio', width: 1200, height: 800 }, own);
  await api.op('floor.save', { area: patio.id, expected_version: 0, edits: [0, 1].map((i) => ({ op: 'add', kind: 'table', label: 'P' + (i + 1), shape: 'round', seats: 4, x: 160 + i * 340, y: 160, w: 100, h: 100 })) }, own);
  const live = await api.op('floor.live', {}, own);
  const T = {};
  for (const it of live.items) if (it.kind === 'table' || it.kind === 'bar_seat') T[it.label] = it.id;
  await api.op('sections.add', { name: 'Front', tables: ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'], staff: staff.Ben.id }, own);
  await api.op('sections.add', { name: 'Back', tables: ['T8', 'T9', 'T10', 'T11', 'T12'], staff: staff.Cara.id }, own);

  const day = await api.op('bookings.day', {}, own);
  const today = day.today;
  const wd = ((d) => (d === 0 ? 7 : d))(new Date(today + 'T00:00:00Z').getUTCDay());
  const others = o.realistic === true ? [1, 2, 3, 4, 5, 6, 7] : [1, 2, 3, 4, 5, 6, 7].filter((d) => d !== wd);
  if (o.beforeShifts) await o.beforeShifts(api);
  // Realistic: Lunch and Dinner, the one running now stretched to cover now (screenshots at any hour).
  const hm = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const now15 = Math.floor((await api.op('bookings.day', {}, own)).now_min / 15) * 15;
  let Lu = ['11:30', '14:00'];
  let Dn = ['17:30', '21:30'];
  if (o.realistic === true && now15 >= 6 * 60 && now15 < 15 * 60 + 30) Lu = [hm(Math.min(690, now15 - 60)), hm(Math.min(17 * 60, Math.max(840, now15 + 150)))];
  else if (o.realistic === true && now15 >= 15 * 60 + 30) Dn = [hm(Math.max(17 * 60 + 15, Math.min(1050, now15 - 60))), hm(Math.min(1425, Math.max(1290, now15 + 150)))];
  const lunch = await api.op('booking-shifts.add', { name: 'Lunch', days: others, from: Lu[0], to: Lu[1] }, own);
  const dinner = await api.op('booking-shifts.add', { name: 'Dinner', days: others, from: Dn[0], to: Dn[1], max_party: 8 }, own);
  const allday = o.realistic === true ? null : await api.op('booking-shifts.add', { name: 'All day', days: [wd], from: '00:00', to: '23:45', max_party: 8 }, own);
  if (o.devices !== false) {
    await api.device('host');
    await api.unlock('host', staff.Hana.id, '4325');
    await api.device('register');
    await api.unlock('register', staff.Ben.id, '4321');
  }
  return { api, outlet, staff, T, item: item.id, shifts: { lunch, dinner, allday }, today, weekday: wd };
}
