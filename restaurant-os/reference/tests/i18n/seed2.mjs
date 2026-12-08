// Live state on top of seed.mjs: open fired checks, bookings, a waitlist party, feedback, an 86, devices.
//   node seed2.mjs [port] [app dir]
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const HERE = 'C:/Users/zfoong/AppData/Local/Temp/claude/c--Users-zfoong-Desktop-agent-code-git-living-ui-marketplace/0785e98b-ce8d-485e-8078-009e8b26417f/scratchpad/ros/i18n';
const PORT = Number(process.argv[2] ?? 3257);
const APP = process.argv[3] ?? process.env.RO_APP ?? HERE + '/app';
const STATE = process.env.RO_STATE ?? HERE + '/seed-state.json';
const { client } = await import(pathToFileURL(APP + '/tools/dev/api.mjs').href);
const api = client({ port: PORT, app: APP });
const st = JSON.parse(readFileSync(STATE, 'utf8'));
const O = { as: 'owner' };
const log = (...a) => console.log('[seed2]', ...a);
const tok = await api.call('auth.login', { email: 'owner@restaurant.test', password: 'demo-pass-1' }, { as: 'anon' });
api.setToken('owner@restaurant.test', tok.body.token);

if (st.reg) api.devices.set('register', Object.assign({}, st.reg, { session: '' }));
await api.device('register');
await api.unlock('register', st.staff['Mei Ling'].id, st.staff['Mei Ling'].pin);
const D = { as: 'device:register' };
const cur = await api.call('shifts.current', { outlet: st.outlet }, D);
if (!(cur.body && cur.body.shift && cur.body.shift.status === 'open')) await api.op('shifts.open', { outlet: st.outlet, float: JSON.stringify({ 5000: 2, 1000: 5 }) }, D);
const it = st.items;
const names = Object.keys(it);
const open = [
  ['T1', 2, ['Rendang Daging', 'Roti Canai', 'Teh Tarik']],
  ['T3', 4, ['Ayam Masak Merah', 'Kari Kepala Ikan', 'Satay Ayam (6 sticks)', 'Kopi O', 'Sirap Bandung']],
  ['T6', 3, ['Sambal Udang', 'Sayur Lodeh', 'Limau Ais']],
];
for (const [label, covers, items] of open) {
  const c = await api.op('checks.open', { outlet: st.outlet, mode: 'dine_in', table: st.tables[label], covers, lines: JSON.stringify(items.map((n, i) => ({ item: it[n], qty: 1, seat: (i % covers) + 1 }))) }, D);
  await api.op('checks.fire', { check: (c.check ?? c).id }, D);
}
const ta = await api.op('checks.open', { outlet: st.outlet, mode: 'takeaway', name: 'Hafiz', lines: JSON.stringify([{ item: it['Popiah Basah'], qty: 2 }]) }, D);
log('open checks', open.length + 1, (ta.check ?? ta).id);
const sh = await api.op('app.shell', {}, O);
const today = sh.today;
const add = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
for (const [day, time, party, name, phone] of [[add(today, 1), '12:30', 4, 'Siti Aminah', '0123456001'], [add(today, 1), '19:00', 2, 'Jason Wong', '0167788002'], [add(today, 2), '20:00', 6, 'Priya Nair', '0198812003']]) {
  const r = await api.call('bookings.create', { outlet: st.outlet, day, time, party, name, phone }, O);
  log('booking', day, time, r.status, r.status !== 200 ? JSON.stringify(r.body).slice(0, 160) : '');
}
const w = await api.call('waitlist.add', { outlet: st.outlet, name: 'Lim family', party: 3, phone: '0123334444', quote_min: 20 }, O);
log('waitlist', w.status);
const fb = await api.call('feedback.list', { outlet: st.outlet }, O);
const rows = fb.body && (fb.body.feedback ?? fb.body.items ?? fb.body);
log('feedback rows', Array.isArray(rows) ? rows.length : JSON.stringify(fb.body).slice(0, 200));
if (Array.isArray(rows) && rows.length >= 2) {
  st.feedback_token = rows[0].token ?? '';
  for (const [i, score, comment] of [[0, 5, 'Rendang was perfect, friendly service.'], [1, 2, 'Waited 40 minutes for the mains.']]) {
    const r = await api.call('feedback.answer', { token: rows[i].token, score, comment }, { as: 'anon' });
    log('feedback answer', r.status, r.status !== 200 ? JSON.stringify(r.body).slice(0, 160) : '');
  }
}
const e = await api.call('eighty-six.set', { item: it['Rojak Buah'], outlet: st.outlet, until: 'end_of_day' }, O);
log('86', e.status, e.status !== 200 ? JSON.stringify(e.body).slice(0, 200) : '');
const st2 = await api.op('stations.list', { outlet: st.outlet }, O);
const prep = (st2.stations ?? st2).find((x) => x.kind === 'prep');
const devs = {};
for (const [kind, name, extra] of [['kitchen', 'Kitchen screen', { station: prep ? prep.id : '' }], ['expo', 'Expo', {}], ['board', 'Order board', {}], ['display', 'Customer display', {}], ['host', 'Host stand', {}], ['kiosk', 'Time clock', {}], ['handheld', 'Handheld 1', {}]]) {
  const a = await api.call('devices.add', { outlet: st.outlet, name, kind, ...extra }, O);
  if (a.status !== 200) { log('device', kind, a.status, JSON.stringify(a.body).slice(0, 160)); continue; }
  const p = await api.call('devices.pair', { code: a.body.code }, { as: 'anon' });
  devs[kind] = p.body.device_token;
}
devs.register = st.reg.token;
st.devtokens = devs;
writeFileSync(STATE, JSON.stringify(st, null, 1));
log('devices', Object.keys(devs).join(','));
