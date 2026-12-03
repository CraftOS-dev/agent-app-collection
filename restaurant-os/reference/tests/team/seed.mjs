/**
 * A team world for the screens (fresh database): a Malaysian outlet, 10
 * staff with pay, 4 weeks of sales, last week worked and approved, this
 * week and next week scheduled (next one published, then changed), time off
 * and a swap waiting, a tip pool with a run, a member linked to a staff
 * record, a time clock and a phone geofence. Used by e2e.mjs and shots.mjs.
 */
import { pathToFileURL } from 'node:url';

export const D = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
export const utc = (day, hhmm, off = 480) => new Date(Date.parse(day + 'T' + hhmm + ':00Z') - off * 60000).toISOString();

export async function seed(app, port, o = {}) {
  const { client } = await import(pathToFileURL(app + '/tools/dev/api.mjs').href);
  const api = client({ port, app });
  const { op } = api;
  const st = await api.call('app.status', {}, { as: 'anon' });
  if (st.body.setup_needed) await api.setup();
  const my = (await op('outlets.list', {}, { as: 'owner' }))[0].id;
  const shell = await op('app.shell', {}, { as: 'owner' });
  const today = shell.today;
  if (o.empty) return { api, my, today, S: {} };
  await op('roles.add', { name: 'Barback', levels: { register: 'view' }, devices: ['kiosk'], rank: 35 }, { as: 'owner', pin: true });
  const PEOPLE = [
    ['Mira Lee', 'manager', '7311', 1800],
    ['Ben Tan', 'server', '4821', 1300],
    ['Chloe Ng', 'server', '5932', 1300],
    ['Dan Ong', 'server', '6143', 1200],
    ['Eve Lim', 'bartender', '7254', 1500],
    ['Farid Aziz', 'bartender', '8365', 1400],
    ['Gita Rao', 'host', '9476', 1200],
    ['Hana Yusof', 'cook', '1587', 1600],
    ['Ivan Koh', 'cook', '2698', 1500],
    ['Kai Lim', 'barback', '4810', 1100],
  ];
  const S = {};
  for (const [name, role, pin, rate] of PEOPLE) {
    const s = await op('staff.add', { name, role, pin, outlets: [my] }, { as: 'owner' });
    await op('staff.update', { staff: s.id, pay: { type: 'hourly', rate_minor: rate, currency: 'MYR' } }, { as: 'owner' });
    S[name.split(' ')[0]] = s.id;
  }
  const ws = await op('schedule.week', { outlet: my }, { as: 'owner' });
  const thisWeek = ws.week;
  const next = D(thisWeek, 7);
  const rows = [];
  const base = [300000, 260000, 280000, 300000, 420000, 520000, 460000];
  for (let w = 1; w <= 5; w++)
    for (let i = 0; i < 7; i++) {
      const day = D(next, i - 7 * w);
      if (day > today) continue;
      const net = base[i] + (w % 2 === 0 ? 20000 : -15000);
      rows.push({ day, net_minor: Math.round(net * 0.15), covers: 8, hour: 11 }, { day, net_minor: Math.round(net * 0.25), covers: 14, hour: 13 }, { day, net_minor: Math.round(net * 0.2), covers: 10, hour: 18 }, { day, net_minor: Math.round(net * 0.4), covers: 22, hour: 20 });
    }
  await op('teamtest.sales', { outlet: my, rows }, { as: 'owner' });
  const add = (who, day, start, end) => op('roster.add', { outlet: my, staff: who === '' ? '' : S[who], day, start, end }, { as: 'owner' });
  const plan = [
    ['Mira', [0, 1, 2, 3, 4], '10:00', '18:30'],
    ['Ben', [0, 1, 2, 4, 5], '11:00', '19:00'],
    ['Chloe', [1, 2, 4, 5, 6], '16:00', '23:00'],
    ['Dan', [0, 3, 5, 6], '11:00', '16:00'],
    ['Eve', [2, 3, 4, 5, 6], '17:00', '23:30'],
    ['Farid', [0, 1, 5, 6], '17:00', '23:30'],
    ['Gita', [4, 5, 6], '17:00', '22:00'],
    ['Hana', [0, 1, 2, 3, 4], '09:00', '17:00'],
    ['Ivan', [2, 3, 4, 5, 6], '14:00', '22:00'],
    ['Kai', [4, 5], '18:00', '23:30'],
  ];
  const ids = {};
  for (const wk of [thisWeek, next]) for (const [who, days, a, b] of plan) for (const i of days) ids[(wk === next ? 'n' : 't') + who + i] = (await add(who, D(wk, i), a, b)).id;
  await add('Ben', D(next, 6), '11:00', '20:00');
  await op('schedule.publish', { outlet: my, week: thisWeek }, { as: 'owner' });
  await add('', D(next, 5), '12:00', '18:00');
  await op('schedule.publish', { outlet: my, week: next }, { as: 'owner' });
  await op('roster.update', { shift: ids.nChloe2, start: '17:00', end: '23:30' }, { as: 'owner' });
  await add('Dan', D(next, 1), '09:00', '17:00').then((s) => op('roster.update', { shift: s.id, break_min: 0 }, { as: 'owner' }));
  // Last week worked (timesheets), with a late start, a missed break and a phone punch outside the fence.
  const last = D(thisWeek, -7);
  for (const [who, days] of [['Hana', [0, 1, 2, 3, 4, 5]], ['Ben', [0, 1, 2, 4]], ['Eve', [2, 3, 4]]]) {
    for (const i of days) {
      const d = D(last, i);
      const late = who === 'Ben' && i === 1 ? '11:12' : who === 'Hana' ? '09:00' : who === 'Ben' ? '11:00' : '17:00';
      const out = who === 'Hana' ? '18:00' : who === 'Ben' ? '19:00' : '23:30';
      await op('teamtest.punch', { outlet: my, staff: S[who], kind: 'in', at: utc(d, late), day: d }, { as: 'owner' });
      if (!(who === 'Eve' && i === 3)) {
        await op('teamtest.punch', { outlet: my, staff: S[who], kind: 'break_start', at: utc(d, who === 'Hana' ? '13:00' : who === 'Ben' ? '15:00' : '20:00'), day: d }, { as: 'owner' });
        await op('teamtest.punch', { outlet: my, staff: S[who], kind: 'break_end', at: utc(d, who === 'Hana' ? '13:30' : who === 'Ben' ? '15:30' : '20:30'), day: d }, { as: 'owner' });
      }
      await op('teamtest.punch', { outlet: my, staff: S[who], kind: 'out', at: utc(d, out), day: d }, { as: 'owner' });
    }
  }
  // Today: Mira clocked in, Dan late.
  const pool = await op('tips.pool-save', { outlet: my, name: 'Bar pool', method: 'percent', roles: [{ role: 'bartender', pct: 80 }, { role: 'barback', pct: 15 }, { role: 'host', pct: 5 }], sources: { card_tips: true, cash_tips: true, declared_cash: true, service_bp: 0 } }, { as: 'owner' });
  await op('tips.pool-save', { outlet: my, name: 'Kitchen share', method: 'hours', roles: [{ role: 'cook' }], sources: { card_tips: false, cash_tips: false, declared_cash: false, service_bp: 1000 } }, { as: 'owner' });
  const run = await op('tips.run', { pool: pool.id, from: D(last, 2), to: D(last, 4), amount: '186.40' }, { as: 'owner' });
  await op('teamtest.member', { email: 'chloe@restaurant.test', name: 'Chloe Ng', role: 'server', staff: S.Chloe }, { as: 'owner' });
  await op('availability.save', { staff: S.Chloe, weekly: { 1: [], 2: [{ from: '16:00', to: '24:00' }], 3: [{ from: '16:00', to: '24:00' }] } }, { as: 'owner' });
  await op('availability.save', { staff: S.Gita, weekly: { 1: [], 2: [], 3: [{ from: '17:00', to: '23:00' }], 4: [{ from: '17:00', to: '23:00' }] } }, { as: 'owner' });
  const off = await op('time-off.request', { staff: S.Farid, from: D(next, 6), to: D(next, 6), kind: 'personal' }, { as: 'owner' });
  await op('time-off.request', { staff: S.Hana, from: D(next, 14), to: D(next, 18), kind: 'holiday', note: 'Family wedding in Ipoh' }, { as: 'owner' });
  await op('time-off.approve', { request: off.id }, { as: 'owner' });
  await op('labour.save', { outlet: my, clock: { lat: 3.13, lng: 101.67, radius_m: 46 } }, { as: 'owner' });
  const kiosk = await api.device('kiosk', { name: 'Back door clock' });
  await api.unlock('kiosk', S.Ben, '4821');
  await op('swaps.ask', { kind: 'give_away', shift: ids.nBen2, to_staff: S.Dan, note: 'Exam that day' }, { as: 'device:kiosk' });
  await op('devices.lock', {}, { as: 'device:kiosk' });
  const openShift = (await op('schedule.week', { outlet: my, week: next }, { as: 'owner' })).shifts.find((x) => x.staff === '');
  await api.unlock('kiosk', S.Ivan, '2698');
  if (openShift !== undefined) await op('swaps.ask', { kind: 'pick_up', shift: openShift.id }, { as: 'device:kiosk' }).catch(() => null);
  await op('devices.lock', {}, { as: 'device:kiosk' });
  return { api, my, today, thisWeek, next, last, S, ids, kiosk, run };
}
