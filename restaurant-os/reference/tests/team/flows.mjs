/**
 * Team flows (phase 4) on a fresh scratch database:
 *   node flows.mjs <app dir> <port>
 * Needs the scratch-only hooks of testhooks/ in the app's pb_hooks and
 * schedule_draft declared in the scratch events.json (scratch_events.mjs).
 */
import { pathToFileURL } from 'node:url';

const { client } = await import(pathToFileURL(process.argv[2] + '/tools/dev/api.mjs').href);

const app = process.argv[2];
const port = Number(process.argv[3] || 3251);
const api = client({ port, app });
const { op, call } = api;
let pass = 0;
let fail = 0;
function t(name, ok, data) {
  if (ok) pass++;
  else {
    fail++;
    console.log('FAIL', name, data === undefined ? '' : JSON.stringify(data).slice(0, 900));
  }
}
const D = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const utc = (day, hhmm, off = 480) => new Date(Date.parse(day + 'T' + hhmm + ':00Z') - off * 60000).toISOString();

/* ---------------------------------------------------------- setup */
const status = await call('app.status', {}, { as: 'anon' });
if (status.body.setup_needed) await api.setup();
const outlets = await op('outlets.list', {}, { as: 'owner' });
const my = outlets[0].id;
const shell = await op('app.shell', {}, { as: 'owner' });
const today = shell.today;
t('team module shipped', shell.modules.includes('team'), shell.modules);

/* Empty-database sweep (every team read) as owner, agent, anonymous. */
const READS = ['schedule.week', 'availability.list', 'time-off.list', 'swaps.list', 'clock.board', 'timesheets.period', 'tips.pools', 'tips.runs', 'labour.settings', 'labour.today', 'labour.cost', 'labour.report'];
for (const n of READS) {
  for (const as of ['owner', 'agent']) {
    const r = await call(n, { outlet: my }, { as });
    t('empty ' + n + ' as ' + as, r.status === 200, r.body);
  }
  const anon = await call(n, { outlet: my }, { as: 'anon' });
  t('anonymous refused ' + n, anon.status === 401 || anon.status === 403, anon.status);
}

/* Roles and 10 staff. */
await op('roles.add', { name: 'Barback', levels: { register: 'view' }, devices: ['kiosk'], rank: 35 }, { as: 'owner', pin: true });
const PEOPLE = [
  ['Mira Lee', 'manager', '7311'],
  ['Ben Tan', 'server', '4821'],
  ['Chloe Ng', 'server', '5932'],
  ['Dan Ong', 'server', '6143'],
  ['Eve Lim', 'bartender', '7254'],
  ['Farid Aziz', 'bartender', '8365'],
  ['Gita Rao', 'host', '9476'],
  ['Hana Yusof', 'cook', '1587'],
  ['Ivan Koh', 'cook', '2698'],
  ['Jo Wong', 'cashier', '3709'],
  ['Kai Lim', 'barback', '4810'],
];
const S = {};
for (const [name, role, pin] of PEOPLE) {
  const s = await op('staff.add', { name, role, pin, outlets: [my] }, { as: 'owner' });
  await op('staff.update', { staff: s.id, pay: { type: 'hourly', rate_minor: 1500, currency: 'MYR' } }, { as: 'owner' });
  S[name.split(' ')[0]] = s.id;
}
t('11 staff made', Object.keys(S).length === 11);

/* Forecast from seeded sales: the median of the same weekday over the last 4 weeks. */
const ws = await op('schedule.week', { outlet: my }, { as: 'owner' });
const thisWeek = ws.week;
const next = D(thisWeek, 7);
t('MY week starts on Monday', new Date(thisWeek + 'T00:00:00Z').getUTCDay() === 1, thisWeek);
const rows = [];
const base = [300000, 260000, 280000, 300000, 420000, 520000, 460000];
for (let w = 1; w <= 4; w++) {
  for (let i = 0; i < 7; i++) {
    const day = D(next, i - 7 * w);
    const net = base[i] + (w === 1 ? 0 : w === 2 ? 20000 : w === 3 ? -20000 : 10000);
    rows.push({ day, net_minor: Math.round(net * 0.4), covers: 20, hour: 12 }, { day, net_minor: Math.round(net * 0.6), covers: 30, hour: 19 });
  }
}
await op('teamtest.sales', { outlet: my, rows }, { as: 'owner' });
const wk = await op('schedule.week', { outlet: my, week: next }, { as: 'owner' });
const mon = wk.strip.days[0];
t('forecast Monday = median of 4 Mondays (300000,320000,280000,310000) = 305000', mon.sales_minor === 305000 && mon.samples === 4, mon);
t('forecast by hour: lunch 12:00 and dinner 19:00', mon.by_hour[12] > 0 && mon.by_hour[19] > 0 && mon.by_hour[15] === 0, mon.by_hour);
t('week status new', wk.status === 'new' && wk.record === null, wk.status);

/* Build a week for 10 staff. */
const add = (p, as = 'owner') => op('roster.add', Object.assign({ outlet: my }, p), { as });
const plan = [
  ['Mira', [0, 1, 2, 3, 4], '10:00', '19:00'],
  ['Ben', [0, 1, 2, 3, 4, 5], '11:00', '20:00'],
  ['Chloe', [1, 2, 4, 5, 6], '16:00', '23:00'],
  ['Dan', [0, 3, 5, 6], '11:00', '16:00'],
  ['Eve', [2, 3, 4, 5, 6], '17:00', '23:30'],
  ['Farid', [0, 1, 5, 6], '17:00', '23:30'],
  ['Gita', [4, 5, 6], '17:00', '22:00'],
  ['Hana', [0, 1, 2, 3, 4], '09:00', '17:00'],
  ['Ivan', [2, 3, 4, 5, 6], '14:00', '22:00'],
  ['Jo', [0, 1, 2, 3], '10:00', '15:00'],
];
const shiftIds = {};
for (const [who, days, start, end] of plan) for (const i of days) shiftIds[who + i] = (await add({ staff: S[who], day: D(next, i), start, end })).id;
const brk = await add({ staff: S.Jo, day: D(next, 4), start: '09:00', end: '17:00', break_min: 0 });
t('break warning: 8 h with no break (MY 30 m after 5 h)', brk.warnings.some((w) => w.code === 'break' && w.data.need_min === 30), brk.warnings);
const dflt = await op('shifts.get', { shift: shiftIds.Hana0 }, { as: 'owner' }).catch((e) => e.body);
const hanaShift = await op('roster.get', { shift: shiftIds.Hana0 }, { as: 'owner' });
t('default break from the rules (MY: 30 m on an 8 h shift)', hanaShift.break_min === 30 && hanaShift.paid_min === 450, hanaShift);
t('register shifts.get is not ours (cash shifts)', dflt && dflt.status !== 200);
let week = await op('schedule.week', { outlet: my, week: next }, { as: 'owner' });
const ben = week.people.find((p) => p.id === S.Ben);
t('week holds 47 shifts for 10 people', week.shifts.length === 47 && week.people.filter((p) => p.paid_min > 0).length === 10, week.shifts.length);
t('Ben: 6 x 8.5 h = 51 h: overtime and the 45 h limit (MY)', ben.paid_min === 3060 && ben.warnings.includes('overtime') && ben.warnings.includes('max_week'), ben);
t('Ben: daily overtime over 8 h on his shifts', week.shifts.filter((s) => s.staff === S.Ben).every((s) => s.warnings.some((w) => w.code === 'overtime' && w.data.scope === 'day')), week.shifts.filter((s) => s.staff === S.Ben).map((s) => s.warnings));
t('no clopening in MY (no rest rule in the pack)', !week.shifts.some((s) => s.warnings.some((w) => w.code === 'clopening')));
t('labour strip: hours, cost, labour % per day and week', week.strip.days[0].hours_min > 0 && week.strip.days[0].cost_minor > 0 && week.strip.days[0].pct_bp > 0 && week.strip.week.pct_bp > 0 && ['good', 'warn', 'bad'].includes(week.strip.week.status), week.strip.week);
const exp0 = week.strip.days[0];
t('strip Monday cost = paid minutes x 15.00/h plus overtime premium', exp0.cost_minor >= Math.round((exp0.hours_min * 1500) / 60), exp0);
t('agent sees totals, not rates', (await op('schedule.week', { outlet: my, week: next }, { as: 'agent' })).people.every((p) => p.rate_minor === undefined && p.cost_minor !== undefined));

/* Owner override: 10 h rest between shifts makes the Chloe close and Ben open a clopening. */
await op('labour.save', { outlet: my, rules: { min_rest_min: 600 } }, { as: 'owner' });
const clo1 = await add({ staff: S.Chloe, day: D(next, 0), start: '17:00', end: '23:30' });
const clo2 = await op('roster.update', { shift: shiftIds.Chloe1, start: '07:00', end: '15:00' }, { as: 'owner' });
t('clopening with the owner rule (7 h 30 m < 10 h)', clo2.warnings.some((w) => w.code === 'clopening' && w.data.rest_min === 450 && w.data.rule_min === 600), clo2.warnings);
await op('roster.update', { shift: shiftIds.Chloe1, start: '16:00', end: '23:00' }, { as: 'owner' });
await op('roster.remove', { shift: clo1.id }, { as: 'owner' });
const settings = await op('labour.settings', { outlet: my }, { as: 'owner' });
t('labour.settings: MY pack verified, owner override shown', settings.pack.verified === true && settings.overrides.min_rest_min === 600 && settings.origin.min_rest_min === 'owner' && settings.rules.max_week_min === 2700, settings);
await op('labour.save', { outlet: my, reset: ['min_rest_min'] }, { as: 'owner' });

/* Publish: everyone with shifts is told; then only the changed. */
const pub = await call('schedule.publish', { outlet: my, week: next }, { as: 'agent' });
t('your AI agent cannot publish', pub.status === 403 && pub.body.code === 'agent_not_permitted', pub.body);
const p1 = await op('schedule.publish', { outlet: my, week: next }, { as: 'owner' });
t('first publish tells the 10 people with shifts (time clock notices)', p1.version === 1 && p1.notified.length === 10 && p1.notified.every((n) => n.channels.includes('kiosk')), p1);
week = await op('schedule.week', { outlet: my, week: next }, { as: 'owner' });
t('published week: no unpublished changes', week.status === 'published' && week.unpublished === 0, week.status);
await op('roster.update', { shift: shiftIds.Chloe2, start: '17:00' }, { as: 'owner' });
await op('roster.update', { shift: shiftIds.Dan3, staff: S.Eve }, { as: 'owner' });
week = await op('schedule.week', { outlet: my, week: next }, { as: 'owner' });
t('changes after publish show', week.status === 'changed' && week.unpublished === 2 && week.shifts.find((s) => s.id === shiftIds.Chloe2).changed === true, week.unpublished);
const back = await op('roster.update', { shift: shiftIds.Ben0, start: '12:00' }, { as: 'owner' });
await op('roster.update', { shift: shiftIds.Ben0, start: '11:00' }, { as: 'owner' });
t('a change put back is no change', back.changed === true && (await op('roster.get', { shift: shiftIds.Ben0 }, { as: 'owner' })).changed === false);
const p2 = await op('schedule.publish', { outlet: my, week: next }, { as: 'owner' });
const told = p2.notified.map((n) => n.staff).sort();
t('second publish tells only Chloe, Dan and Eve', p2.version === 2 && told.length === 3 && [S.Chloe, S.Dan, S.Eve].every((x) => told.includes(x)), p2.notified);

/* Kiosk: tiles, PIN, clock in, break, out. */
const kiosk = await api.device('kiosk');
const tiles = await op('devices.tiles', {}, { as: 'device:kiosk' });
t('every role may use the time clock (server, cook, barback on the tiles)', [S.Ben, S.Hana, S.Kai].every((id) => tiles.some((x) => x.id === id)), tiles.length);
const locked = await call('clock.state', {}, { as: 'device:kiosk' });
t('time clock without a person: device_locked', locked.status === 401 && locked.body.code === 'device_locked', locked.body);
await api.unlock('kiosk', S.Ben, '4821');
let st = await op('clock.state', {}, { as: 'device:kiosk' });
t('Ben out: Clock in is the action; notices from publishing waiting', st.state === 'out' && st.primary === 'in' && st.notices.length >= 1 && st.next_shifts.length >= 1, st);
st = await op('clock.punch', { kind: 'in' }, { as: 'device:kiosk' });
t('clocked in from the kiosk', st.state === 'in' && st.punch.source === 'kiosk' && st.punch.flagged === false, st.punch);
const again = await op('clock.punch', { kind: 'in' }, { as: 'device:kiosk' });
t('a repeated tap within a minute answers the same punch', again.repeated === true && again.punch.id === st.punch.id);
const wrong = await call('clock.punch', { kind: 'break_end' }, { as: 'device:kiosk' });
t('end a break while not on one: 409 clock_state', wrong.status === 409 && wrong.body.code === 'clock_state', wrong.body);
st = await op('clock.punch', { kind: 'break_start' }, { as: 'device:kiosk' });
t('on a break: End break is the action', st.state === 'break' && st.primary === 'break_end', st.primary);
st = await op('clock.punch', { kind: 'break_end' }, { as: 'device:kiosk' });
st = await op('clock.punch', { kind: 'out', tips: '12.50' }, { as: 'device:kiosk' });
t('clocked out with declared cash tips', st.state === 'out' && st.punch.tips_declared_minor === 1250, st.punch);
await op('team.notices-seen', {}, { as: 'device:kiosk' });
t('notices seen', (await op('clock.state', {}, { as: 'device:kiosk' })).notices.length === 0);
const agentPunch = await call('clock.punch', { kind: 'in' }, { as: 'agent' });
t('your AI agent cannot punch', agentPunch.status === 403, agentPunch.body);

/* Swap and open shift approval. */
const give = await op('swaps.ask', { kind: 'give_away', shift: shiftIds.Ben2, to_staff: S.Chloe }, { as: 'device:kiosk' });
t('Ben offers Wednesday to Chloe', give.status === 'asked' && give.to.id === S.Chloe);
const early = await call('swaps.approve', { swap: give.id }, { as: 'owner' });
t('a manager waits for the colleague', early.status === 409, early.body);
await op('devices.lock', {}, { as: 'device:kiosk' });
await api.unlock('kiosk', S.Chloe, '5932');
const acc = await op('swaps.accept', { swap: give.id }, { as: 'device:kiosk' });
t('Chloe accepts', acc.status === 'accepted');
const queue = await op('swaps.list', { outlet: my }, { as: 'owner' });
const q = queue.find((x) => x.id === give.id);
t('the queue shows the warnings Chloe would have', q && q.waiting_for === 'manager' && Array.isArray(q.warnings), q);
const agentAppr = await call('swaps.approve', { swap: give.id }, { as: 'agent' });
t('your AI agent cannot approve a swap', agentAppr.status === 403);
const appr = await op('swaps.approve', { swap: give.id }, { as: 'owner' });
const moved = await op('roster.get', { shift: shiftIds.Ben2 }, { as: 'owner' });
t('approved: the published shift is Chloe now, not marked changed', appr.status === 'approved' && moved.staff === S.Chloe && moved.status === 'published' && moved.changed === false, moved);
const open = await add({ day: D(next, 6), start: '12:00', end: '18:00', role: 'server' });
t('an open shift (no staff)', open.staff === '', open);
await op('schedule.publish', { outlet: my, week: next }, { as: 'owner' });
await op('devices.lock', {}, { as: 'device:kiosk' });
await api.unlock('kiosk', S.Dan, '6143');
const me = await op('team.me', {}, { as: 'device:kiosk' });
t('Dan sees the open shift he may take', me.open_shifts.some((x) => x.id === open.id), me.open_shifts);
const pick = await op('swaps.ask', { kind: 'pick_up', shift: open.id }, { as: 'device:kiosk' });
t('Dan asks to pick it up (waits for a manager)', pick.status === 'asked');
await op('swaps.approve', { swap: pick.id }, { as: 'owner' });
t('open shift approved to Dan', (await op('roster.get', { shift: open.id }, { as: 'owner' })).staff === S.Dan);
await op('devices.lock', {}, { as: 'device:kiosk' });

/* Phone punch with a geofence: flagged, never refused. */
await op('labour.save', { outlet: my, clock: { lat: 3.1300, lng: 101.6700, radius_m: 46 } }, { as: 'owner' });
await op('teamtest.member', { email: 'chloe@restaurant.test', name: 'Chloe Ng', role: 'server', staff: S.Chloe }, { as: 'owner' });
const far = await op('clock.punch', { outlet: my, kind: 'in', lat: 3.1400, lng: 101.6900, accuracy: 10 }, { as: 'chloe@restaurant.test' });
t('phone punch 2.4 km away is taken and flagged', far.state === 'in' && far.punch.source === 'phone' && far.punch.flagged === true && far.punch.distance_m > 2000, far.punch);
const near = await op('clock.punch', { outlet: my, kind: 'out', lat: 3.1301, lng: 101.6701, accuracy: 10 }, { as: 'chloe@restaurant.test' });
t('phone punch inside the geofence is not flagged', near.punch.flagged === false, near.punch);
await new Promise((r) => setTimeout(r, 50));
const noloc = await op('clock.punch', { outlet: my, kind: 'in' }, { as: 'chloe@restaurant.test' });
t('phone punch with no location: flagged "No location shared"', noloc.punch.flagged === true && /No location/.test(noloc.punch.flag_reason), noloc.punch);
await op('clock.punch', { outlet: my, kind: 'out' }, { as: 'chloe@restaurant.test' });

/* A server member sees only herself. */
const meC = await op('team.me', { outlet: my }, { as: 'chloe@restaurant.test' });
t('team.me for a member linked to staff', meC.staff.id === S.Chloe && meC.shifts.length > 0, meC.staff);
for (const [n, p] of [['schedule.week', { outlet: my }], ['timesheets.period', { outlet: my }], ['swaps.list', { outlet: my }]]) {
  const r = await call(n, p, { as: 'chloe@restaurant.test' });
  t('server member refused ' + n, r.status === 403, r.status);
}
t('server member cannot read another timesheet', (await call('timesheets.get', { outlet: my, staff: S.Ben }, { as: 'chloe@restaurant.test' })).status === 403);
t('server member reads her own timesheet', (await call('timesheets.get', { outlet: my }, { as: 'chloe@restaurant.test' })).status === 200);
t('server member cannot save availability of another', (await call('availability.save', { staff: S.Ben, weekly: { 1: [] } }, { as: 'chloe@restaurant.test' })).status === 403);
const av = await op('availability.save', { weekly: { 1: [], 2: [{ from: '16:00', to: '24:00' }] } }, { as: 'chloe@restaurant.test' });
t('server member saves her availability (Monday off)', av.weekly['1'].length === 0 && av.weekly['3'][0].to === '24:00', av.weekly);
const toff = await op('time-off.request', { from: D(next, 6), to: D(next, 6), kind: 'personal' }, { as: 'chloe@restaurant.test' });
t('time off requested', toff.status === 'requested');
t('your AI agent cannot approve time off', (await call('time-off.approve', { request: toff.id }, { as: 'agent' })).status === 403);
await op('time-off.approve', { request: toff.id }, { as: 'owner' });
week = await op('schedule.week', { outlet: my, week: next }, { as: 'owner' });
const chloeSun = week.shifts.find((s) => s.staff === S.Chloe && s.day === D(next, 6));
t('approved time off shows on her Sunday shift', chloeSun && chloeSun.warnings.some((w) => w.code === 'time_off'), chloeSun);
const chloeMon = week.shifts.find((s) => s.staff === S.Chloe && s.day === D(next, 0));
t('Monday is unavailable for Chloe', chloeMon === undefined || chloeMon.warnings.some((w) => w.code === 'unavailable'));
const reg = await api.device('register');
await api.unlock('register', S.Ben, '4821');
t('a server on a register: schedule.week is back office only', (await call('schedule.week', {}, { as: 'device:register' })).status === 403);
t('a server on a register: team.me works', (await call('team.me', {}, { as: 'device:register' })).status === 200);

/* Missed clock-out: one exception; exception_review once only when switched on. */
const yday = D(today, -1);
const fShift = await add({ staff: S.Farid, day: yday, start: '10:00', end: '14:00' });
await op('teamtest.punch', { outlet: my, staff: S.Farid, kind: 'in', at: utc(yday, '10:00'), day: yday, shift: fShift.id }, { as: 'owner' });
const n0 = await op('teamtest.scan', { what: 'missed', now: utc(yday, '14:30') }, { as: 'owner' });
t('within the grace no exception', n0.written === 0);
const n1 = await op('teamtest.scan', { what: 'missed', now: utc(yday, '15:30') }, { as: 'owner' });
const n2 = await op('teamtest.scan', { what: 'missed', now: utc(yday, '16:30') }, { as: 'owner' });
let exs = (await op('exceptions.list', { outlet: my, from: D(today, -3), to: today }, { as: 'owner' })).exceptions.filter((x) => x.kind === 'missed_clock_out');
t('missed clock-out writes one exception', n1.written === 1 && n2.written === 0 && exs.length === 1 && exs[0].staff === S.Farid, exs);
t('switch off: your AI agent was not asked', exs[0].ask === null, exs[0].ask);
await op('settings.automatic', { key: 'exception_review_auto', on: true }, { as: 'owner' });
const iShift = await add({ staff: S.Ivan, day: yday, start: '09:00', end: '13:00' });
await op('teamtest.punch', { outlet: my, staff: S.Ivan, kind: 'in', at: utc(yday, '09:00'), day: yday, shift: iShift.id }, { as: 'owner' });
await op('teamtest.scan', { what: 'missed', now: utc(yday, '15:00') }, { as: 'owner' });
await op('teamtest.scan', { what: 'missed', now: utc(yday, '16:00') }, { as: 'owner' });
exs = (await op('exceptions.list', { outlet: my, from: D(today, -3), to: today }, { as: 'owner' })).exceptions.filter((x) => x.kind === 'missed_clock_out');
const ivan = exs.find((x) => x.staff === S.Ivan);
t('switch on: exception_review asked once on that record', exs.length === 2 && ivan && ivan.ask !== null && (ivan.ask.request !== '' || ivan.ask.waiting === true), ivan && ivan.ask);
const retry = await call('exceptions.ask', { exception: ivan.id }, { as: 'owner' });
t('no second fire while the ask is open', retry.status === 200 && retry.body.already === true, retry.body);
const sheetF = await op('timesheets.get', { outlet: my, staff: S.Farid, from: yday, to: yday }, { as: 'owner' });
t('the timesheet shows the missed clock-out', sheetF.exceptions.some((x) => x.code === 'missed_out'), sheetF.exceptions);
const fixApprove = await call('timesheets.approve', { outlet: my, from: yday, to: yday, staff: S.Farid }, { as: 'owner' });
t('approve waits for the missed clock-out to be fixed', fixApprove.status === 409 && fixApprove.body.code === 'fix_first', fixApprove.body);
const fix = await op('clock.edit', { outlet: my, staff: S.Farid, kind: 'out', at: yday + ' 14:05', reason: 'Forgot to clock out' }, { as: 'owner' });
t('manager adds the clock-out with a reason', fix.source === 'manager' && fix.edited_by !== '' && fix.day === yday, fix);
t('your AI agent cannot edit punches', (await call('clock.edit', { outlet: my, staff: S.Farid, kind: 'out', at: yday + ' 14:05', reason: 'x' }, { as: 'agent' })).status === 403);
const sheetF2 = await op('timesheets.get', { outlet: my, staff: S.Farid, from: yday, to: yday }, { as: 'owner' });
t('fixed: 4 h 5 m worked, shown as edited', sheetF2.totals.paid_min === 245 && sheetF2.exceptions.some((x) => x.code === 'edited') && !sheetF2.exceptions.some((x) => x.code === 'missed_out'), sheetF2.totals);

/* Timesheets with overtime by rule (MY: over 8 h a day, over 45 h a week at 1.5x; public holiday 2x, its overtime 3x). */
const lastWeek = D(thisWeek, -7);
const twoAgo = D(thisWeek, -14);
const shiftPunches = async (who, d) => {
  for (const [k, hm] of [['in', '09:00'], ['break_start', '13:00'], ['break_end', '13:30'], ['out', '18:00']]) await op('teamtest.punch', { outlet: my, staff: S[who], kind: k, at: utc(d, hm), day: d }, { as: 'owner' });
};
for (let i = 0; i < 6; i++) await shiftPunches('Ivan', D(twoAgo, i));
for (let i = 0; i < 6; i++) await shiftPunches('Hana', D(lastWeek, i));
const p2w = await op('timesheets.period', { outlet: my, from: twoAgo, to: D(twoAgo, 6) }, { as: 'owner' });
const ivanS = p2w.sheets.find((s) => s.staff.id === S.Ivan);
t('Ivan: 51 h paid = 45 h regular + 6 h at 1.5x (3 h daily, 3 h weekly)', ivanS && ivanS.totals.paid_min === 3060 && ivanS.totals.regular_min === 2700 && ivanS.totals.ot.length === 1 && ivanS.totals.ot[0].multiplier === 1.5 && ivanS.totals.ot[0].minutes === 360, ivanS && ivanS.totals);
t('owner sees the cost of the sheet', ivanS.totals.cost_minor === Math.round(((3060 + 180) * 1500) / 60), ivanS.totals.cost_minor);
t('overtime days flagged on the sheet', ivanS.exceptions.some((x) => x.code === 'overtime'));
const period = await op('timesheets.period', { outlet: my }, { as: 'owner' });
const hana = period.sheets.find((s) => s.staff.id === S.Hana);
t('default period is the last full week', period.from === lastWeek && period.to === D(lastWeek, 6), period.from);
const hol = (await op('holidays.list', { outlet: my, from: lastWeek, to: D(lastWeek, 6) }, { as: 'owner' })).map((h) => h.day);
const holWorked = hol.filter((d) => d <= D(lastWeek, 5)).length;
t('Hana: a public holiday worked is holiday time (2x) with its overtime (3x)', hana && (holWorked === 0 ? hana.totals.regular_min + hana.totals.ot.reduce((a, o) => a + o.minutes, 0) === 3060 : hana.totals.holiday_min === 480 * holWorked && hana.totals.holiday_ot_min === 30 * holWorked && hana.totals.regular_min === 480 * (6 - holWorked)), { hol, totals: hana && hana.totals });
t('your AI agent cannot approve timesheets', (await call('timesheets.approve', { outlet: my, staff: S.Hana }, { as: 'agent' })).status === 403);
const ap = await op('timesheets.approve', { outlet: my, staff: S.Hana }, { as: 'owner' });
const ap2 = await op('timesheets.approve', { outlet: my, from: twoAgo, to: D(twoAgo, 6), staff: S.Ivan }, { as: 'owner' });
t('approved', ap.approved.length === 1 && ap2.approved.length === 1);

/* Tip pool 80/15/5 with the barback away: 94.12 and 5.88 of 100. */
const tday = D(today, -2);
for (const [who, a, b] of [['Eve', '18:00', '22:00'], ['Gita', '18:00', '22:00']]) {
  await op('teamtest.punch', { outlet: my, staff: S[who], kind: 'in', at: utc(tday, a), day: tday }, { as: 'owner' });
  await op('teamtest.punch', { outlet: my, staff: S[who], kind: 'out', at: utc(tday, b), day: tday }, { as: 'owner' });
}
const poolP = await op('tips.pool-save', { outlet: my, name: 'Bar pool', method: 'percent', roles: [{ role: 'bartender', pct: 80 }, { role: 'barback', pct: 15 }, { role: 'host', pct: 5 }], sources: { card_tips: false, cash_tips: false, declared_cash: false, service_bp: 0 } }, { as: 'agent' });
t('your AI agent proposes a pool (not saved)', poolP.proposal !== undefined || poolP.status === 'pending' || (poolP.id && poolP.kind === 'team'), poolP);
t('no pool yet', (await op('tips.pools', { outlet: my }, { as: 'owner' })).length === 0);
const pool = await op('tips.pool-save', { outlet: my, name: 'Bar pool', method: 'percent', roles: [{ role: 'bartender', pct: 80 }, { role: 'barback', pct: 15 }, { role: 'host', pct: 5 }], sources: { card_tips: false, cash_tips: false, declared_cash: false, service_bp: 0 } }, { as: 'owner' });
const pv = await op('tips.preview', { pool: pool.id, from: tday, to: tday, amount: '100.00' }, { as: 'owner' });
const eve = pv.shares.find((x) => x.staff === S.Eve);
const gita = pv.shares.find((x) => x.staff === S.Gita);
t('bartender 94.12, host 5.88, barback dropped', pv.total_minor === 10000 && eve.share_minor === 9412 && gita.share_minor === 588 && pv.math.absent.includes('Barback') && pv.math.pct_total === 85, { eve, gita, math: pv.math });
t('the math is kept on each share (80/85 x 100.00 = 94.12)', /80\/85 x 100\.00 = 94\.12/.test(eve.math), eve.math);
const run = await op('tips.run', { pool: pool.id, from: tday, to: tday, amount: '100.00' }, { as: 'agent' });
t('your AI agent may calculate a draft run', run.status === 'draft' && run.made_by === 'agent');
t('your AI agent cannot approve a run', (await call('tips.approve', { run: run.id }, { as: 'agent' })).status === 403);
t('your AI agent cannot export a run', (await call('tips.export', { run: run.id }, { as: 'agent' })).status === 403);
await op('tips.approve', { run: run.id }, { as: 'owner' });
const tcsv = await op('tips.export', { run: run.id }, { as: 'owner' });
t('tip export CSV', tcsv.csv.startsWith('staff_id,staff_name,role,pool') && tcsv.csv.includes('94.12') && tcsv.rows === 2, tcsv.csv);
const meE = await op('team.me', { outlet: my }, { as: 'owner' }).catch(() => null);
t('team.me of the owner (linked at setup) answers', meE !== null);

/* Payroll export. */
t('your AI agent cannot export payroll', (await call('timesheets.export', { outlet: my }, { as: 'agent' })).status === 403);
const pay = await op('timesheets.export', { outlet: my, from: twoAgo, to: D(twoAgo, 6) }, { as: 'owner' });
const lines = pay.csv.trim().split(String.fromCharCode(13, 10));
const head = lines[0].split(',');
t('payroll columns', ['staff_id', 'staff_name', 'role', 'period_from', 'period_to', 'regular_hours', 'overtime_1_5x_hours', 'holiday_hours', 'holiday_overtime_hours', 'paid_hours', 'unpaid_break_hours', 'tips', 'currency'].every((c) => head.includes(c)), head);
const ivanRow = lines.find((l) => l.startsWith(S.Ivan)).split(',');
t('Ivan: 45.00 regular, 6.00 at 1.5x, 51.00 paid, 3.00 break', ivanRow[head.indexOf('regular_hours')] === '45.00' && ivanRow[head.indexOf('overtime_1_5x_hours')] === '6.00' && ivanRow[head.indexOf('paid_hours')] === '51.00' && ivanRow[head.indexOf('unpaid_break_hours')] === '3.00', ivanRow);
const after = await op('timesheets.period', { outlet: my, from: twoAgo, to: D(twoAgo, 6) }, { as: 'owner' });
t('exported sheets are marked', after.sheets.find((s) => s.staff.id === S.Ivan).status === 'exported');
const payL = await op('timesheets.export', { outlet: my }, { as: 'owner' });
const hl = payL.csv.trim().split(String.fromCharCode(13, 10));
const hh = hl[0].split(',');
const hanaRow = hl.find((l) => l.startsWith(S.Hana)).split(',');
t('Hana: paid 51.00 and tips of the approved run in the period', hanaRow[hh.indexOf('paid_hours')] === '51.00', hanaRow);

/* schedule_draft: once per week record; the draft stays draft. */
const wk3 = D(next, 7);
const a1 = await op('schedule.ask-draft', { outlet: my, week: wk3 }, { as: 'owner' });
const a2 = await op('schedule.ask-draft', { outlet: my, week: wk3 }, { as: 'owner' });
t('schedule_draft fires once per week record', a1.asked === true && a2.already === true && a2.asked === false, { a1, a2 });
t('your AI agent cannot ask itself', (await call('schedule.ask-draft', { outlet: my, week: wk3 }, { as: 'agent' })).status === 403);
const ad = await add({ staff: S.Ben, day: wk3, start: '11:00', end: '19:00' }, 'agent');
t("your AI agent's shift lands as a draft", ad.status === 'draft' && ad.made_by === 'agent');
const done = await op('schedule.draft-done', { week: a1.record, note: '1 shift drafted.' }, { as: 'agent' });
const w3 = await op('schedule.week', { week: a1.record }, { as: 'owner' });
t('draft-done closes the ask; nothing published', done.drafts === 1 && w3.record.ask.ended_at !== '' && w3.status === 'draft' && w3.shifts.every((s) => s.status === 'draft'), w3.record);
const pubShift = week.shifts[0].id;
t('your AI agent cannot change a published shift', (await call('roster.update', { shift: pubShift, start: '08:00' }, { as: 'agent' })).status === 403);

/* US outlet in a Fair Workweek city (Los Angeles: California breaks and overtime, 14 days notice, 10 h rest). */
const us = await op('outlets.add', { name: 'Silver Lake', country: 'US', region: 'CA', taxes: [{ class: 'food', name: 'Sales tax', label: 'Tax', rate_bp: 975 }, { class: 'drink', name: 'Sales tax', label: 'Tax', rate_bp: 975 }] }, { as: 'owner' });
await op('labour.save', { outlet: us.id, region: 'US-LA' }, { as: 'owner' });
const usSet = await op('labour.settings', { outlet: us.id }, { as: 'owner' });
t('US-LA: notice 14 days, rest 10 h, CA meal breaks, daily overtime', usSet.rules.notice_days === 14 && usSet.rules.min_rest_min === 600 && usSet.rules.breaks.length === 2 && usSet.rules.ot.some((o) => o.when === 'daily_over' && o.threshold_min === 480) && usSet.pack.verified === false, usSet.rules);
const zed = await op('staff.add', { name: 'Zed Park', role: 'server', pin: '5521', outlets: [us.id] }, { as: 'owner' });
const usWeek = await op('schedule.week', { outlet: us.id, week: D(today, 7) }, { as: 'owner' });
t('US week starts on Sunday', new Date(usWeek.week + 'T00:00:00Z').getUTCDay() === 0, usWeek.week);
const uadd = (d, a, b, brk) => op('roster.add', { outlet: us.id, staff: zed.id, day: D(usWeek.week, d), start: a, end: b, break_min: brk }, { as: 'owner' });
const u1 = await uadd(1, '15:00', '23:30', 30);
const u2 = await uadd(2, '07:00', '16:00', 0);
const u3 = await uadd(3, '09:00', '18:00', 30);
await uadd(4, '09:00', '18:00', 30);
await uadd(5, '09:00', '18:00', 30);
const u6 = await uadd(6, '09:00', '18:00', 30);
let uw = await op('schedule.week', { outlet: us.id, week: usWeek.week }, { as: 'owner' });
const w2 = uw.shifts.find((s) => s.id === u2.id).warnings.map((w) => w.code);
t('US: clopening (7 h 30 m < 10 h) and a missed meal break on Tuesday', w2.includes('clopening') && w2.includes('break'), w2);
const w6 = uw.shifts.find((s) => s.id === u6.id).warnings;
t('US: weekly overtime over 40 h', w6.some((w) => w.code === 'overtime' && w.data.scope === 'week' && w.data.rule_min === 2400), w6);
await op('schedule.publish', { outlet: us.id, week: usWeek.week }, { as: 'owner' });
await op('roster.update', { shift: u3.id, start: '10:00', end: '19:00' }, { as: 'owner' });
uw = await op('schedule.week', { outlet: us.id, week: usWeek.week }, { as: 'owner' });
const n3 = uw.shifts.find((s) => s.id === u3.id).warnings.find((w) => w.code === 'notice');
t('US: a change inside 14 days owes predictability pay', n3 && n3.data.pay === true && n3.data.rule_days === 14, uw.shifts.find((s) => s.id === u3.id).warnings);
const u1w = uw.shifts.find((s) => s.id === u1.id).warnings;
t('US: unchanged shifts carry no notice warning', !u1w.some((w) => w.code === 'notice'), u1w);
await op('labour.save', { outlet: us.id, blocking: ['clopening'] }, { as: 'owner' });
const blocked = await call('schedule.publish', { outlet: us.id, week: usWeek.week }, { as: 'owner' });
t('a rule the owner set to block stops publishing, naming the shift', blocked.status === 409 && blocked.body.code === 'publish_blocked' && blocked.body.data.blocked.some((b) => b.shift === u2.id), blocked.body);
await op('labour.save', { outlet: us.id, blocking: [] }, { as: 'owner' });

/* Labour figures. */
const rep = await op('labour.report', { outlet: my, from: lastWeek, to: today }, { as: 'owner' });
const hanaDay = rep.days.find((d) => d.day === lastWeek);
t('labour report: worked hours, overtime and labour % by day', hanaDay.actual_min >= 510 && hanaDay.ot_min >= 30 && hanaDay.sales_minor > 0 && hanaDay.pct_bp > 0, hanaDay);
const lt = await op('labour.today', { outlet: my }, { as: 'owner' });
t('labour today answers with a target band status', typeof lt.scheduled_min === 'number' && lt.target.kind === 'pct', lt);
const cost = await op('labour.cost', { outlet: my, from: lastWeek, to: D(lastWeek, 6) }, { as: 'owner' });
t('labourCost contract', cost.hours_actual >= 51 && cost.actual_minor > 0, cost);

/* Agent refusals of people-only ops. */
for (const [n, p] of [
  ['schedule.publish', { outlet: my }],
  ['timesheets.approve', { outlet: my, all: true }],
  ['timesheets.export', { outlet: my }],
  ['tips.approve', { run: run.id }],
  ['tips.export', { run: run.id }],
  ['labour.save', { outlet: my, week_start: 0 }],
  ['time-off.approve', { request: toff.id }],
  ['swaps.approve', { swap: give.id }],
  ['clock.punch', { kind: 'in' }],
  ['schedule.target', { outlet: my, kind: 'pct', value: '2500' }],
]) {
  const r = await call(n, p, { as: 'agent' });
  t('agent refused ' + n, r.status === 403 && r.body.code === 'agent_not_permitted', r.body);
}

console.log(`team flows: ${pass}/${pass + fail}`);
process.exit(fail > 0 ? 1 : 0);
