// The rest of the kernel's write ops (members, PINs, roles, staff, devices,
// settings, notifications, questions, proposals withdraw, Activity revert),
// on a freshly reset database. Needs the scratch-only test ops.
//   node more.mjs <app dir> <port>
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { t, done } from './harness.mjs';

const [appDir, portArg] = process.argv.slice(2);
const { client, DEMO } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port: Number(portArg || 3241), app: appDir });
const no5xx = [];
const call = async (name, params, o) => {
  const r = await api.call(name, params, o);
  if (r.status >= 500) no5xx.push(name + ' ' + JSON.stringify(r.body));
  return r;
};

const s = await api.setup({ outlet: { name: 'Shibuya', country: 'JP', region: '13' } });
const outlet = s.outlet.id;
t('JP outlet: inclusive, 10% eaten in and 8% takeaway, JPY, legend', s.outlet.tax_mode === 'inclusive' && s.outlet.currency === 'JPY' && s.outlet.tax_rates.some((r) => r.class_code === 'food' && r.mode === 'takeaway' && r.rate_bp === 800) && s.outlet.receipt.legends.length === 1, s.outlet.tax_rates);
const jp = await api.op('countries.get', { code: 'JP' }, { as: 'owner' });
t('countries.get: JP restaurant block verified with sources', jp.restaurant.verified === true && jp.restaurant.sources.length > 0 && jp.problems.length === 0, jp.restaurant.verified);
for (const cc of ['US', 'MY', 'DE', 'GB', 'IN', 'BR', 'SA', 'AE', 'SG', 'AU']) {
  const c = await api.op('countries.get', { code: cc }, { as: 'owner' });
  t('countries.get ' + cc + ': restaurant block with no problems', c.restaurant && c.problems.length === 0 && c.restaurant.tenders.length >= 2, c.problems);
}

// members, PIN, roles
const inv = await api.op('members.invite', { email: 'amy@r.test', name: 'Amy', role: 'manager' }, { as: 'owner', pin: true });
await api.op('auth.accept-invite', { email: 'amy@r.test', code: inv.code, password: 'amy-pass-12' }, { as: 'anon' });
const amy = { email: 'amy@r.test', password: 'amy-pass-12' };
t('pin.status before a PIN', (await api.op('pin.status', {}, { as: amy })).has_pin === false);
await api.op('pin.set', { password: 'amy-pass-12', new_pin: '246813' }, { as: amy });
t('pin.set and pin.verify', (await api.op('pin.verify', { pin: '246813' }, { as: amy })).ok === true && (await api.op('pin.verify', { pin: '111222' }, { as: amy })).ok === false);
await api.op('pin.change', { current_pin: '246813', new_pin: '975310' }, { as: amy });
t('pin.change', (await api.op('pin.verify', { pin: '975310' }, { as: amy })).ok === true);
const upd = await call('members.update', { member: 'amy@r.test', outlets: [outlet], name: 'Amy Lee' }, { as: 'owner', pin: true });
t('members.update (PIN)', upd.status === 200 && upd.body.name === 'Amy Lee' && upd.body.outlets[0] === outlet, upd.body);
t('a manager cannot give the Owner role', (await call('members.update', { member: 'amy@r.test', role: 'owner' }, { as: amy, pin: '975310' })).status === 403);
t('members.disable and enable', (await call('members.disable', { member: 'amy@r.test' }, { as: 'owner', pin: true })).body.status === 'disabled' && (await call('members.enable', { member: 'amy@r.test' }, { as: 'owner', pin: true })).body.status === 'active');
t('members.reset answers a new code', /-/.test((await api.op('members.reset', { member: 'amy@r.test' }, { as: 'owner', pin: true })).code));
await api.op('pin.reset', { member: 'amy@r.test' }, { as: 'owner', pin: true });
t('the last owner cannot be disabled', (await call('members.disable', { member: DEMO.owner }, { as: 'owner', pin: true })).status === 409);
const list = await api.op('members.list', {}, { as: 'owner' });
t('members.list with counts', list.total >= 2 && list.counts.active >= 1, list.counts);
const role = await api.op('roles.add', { name: 'Shift lead', levels: { register: 'edit', service: 'edit', kitchen: 'view' }, devices: ['register', 'handheld'], limits: { discount_pct_max: 20, approve: true, void_after_fire: true }, lands_on: '#/register', rank: 60 }, { as: 'owner', pin: true });
t('roles.add with levels, devices and limits', role.code === 'shift_lead' && role.limits.discount_pct_max === 20 && role.devices.length === 2, role);
const ru = await api.op('roles.update', { role: 'shift_lead', limits: { refund: true } }, { as: 'owner', pin: true });
t('roles.update merges limits', ru.limits.refund === true && ru.limits.discount_pct_max === 20, ru.limits);
t('the Owner role cannot change', (await call('roles.update', { role: 'owner', name: 'Boss' }, { as: 'owner', pin: true })).status === 409);
t('built-in roles cannot be deleted', (await call('roles.delete', { role: 'cook' }, { as: 'owner', pin: true })).status === 409);
t('roles.delete a custom role', (await call('roles.delete', { role: 'shift_lead' }, { as: 'owner', pin: true })).status === 200);

// staff
const st = await api.op('staff.add', { name: 'Ken Sato', role: 'cashier', phone: '090', colour: 3, pay: { type: 'hourly', rate_minor: 1200, currency: 'JPY' } }, { as: 'owner' });
t('staff.add with pay and colour', st.colour === 3 && st.pay.rate_minor === 1200, st);
const su = await api.op('staff.update', { staff: st.id, display_name: 'Ken', training: true }, { as: 'owner' });
t('staff.update', su.display_name === 'Ken' && su.training === true);
t('staff.archive then restore', (await api.op('staff.archive', { staff: st.id }, { as: 'owner' })).active === false && (await api.op('staff.restore', { staff: st.id }, { as: 'owner' })).active === true);
t('staff.get by name', (await api.op('staff.get', { staff: 'Ken Sato' }, { as: 'owner' })).id === st.id);
t('a manager without team full sees no pay', !('pay' in (await api.op('staff.get', { staff: st.id }, { as: { email: 'amy@r.test', password: 'amy-pass-12' } }))));

// devices
const d = await api.op('devices.add', { outlet, name: 'Pass', kind: 'expo' }, { as: 'owner' });
const code2 = await api.op('devices.code', { device: d.device.id }, { as: 'owner' });
t('devices.code makes a new code (the old one stops)', code2.code !== d.code && (await call('devices.pair', { code: d.code }, { as: 'anon' })).status === 400);
const p = await api.op('devices.pair', { code: code2.code }, { as: 'anon' });
const du = await api.op('devices.update', { device: d.device.id, name: 'The pass', prefs: { text_size: 'large', auto_lock_min: 0 } }, { as: 'owner' });
t('devices.update name and prefs', du.name === 'The pass' && du.prefs.text_size === 'large', du);
const dp = await api.op('devices.prefs', { prefs: { theme: 'dark' } }, { as: { device: p.device_token } });
t('devices.prefs on the device', dp.prefs.theme === 'dark');
t('bad prefs are refused', (await call('devices.prefs', { prefs: { colour: 'red' } }, { as: { device: p.device_token } })).status === 400);
const expoShell = await api.op('app.shell', {}, { as: { device: p.device_token } });
t('an expo screen without a person has kitchen edit', expoShell.who.kind === 'device' && expoShell.who.staff === null);
await api.op('devices.unpair', {}, { as: { device: p.device_token } });
t('devices.unpair: the token stops', (await call('app.shell', {}, { as: { device: p.device_token } })).status === 401);
t('a stale device token does not block pairing again', (await call('devices.pair', { code: (await api.op('devices.code', { device: d.device.id }, { as: 'owner' })).code }, { as: { device: p.device_token } })).status === 200);

// settings
t('settings.automatic with no switches yet is refused', (await call('settings.automatic', { key: 'anything', on: true }, { as: 'owner' })).status === 400);
const g = await api.op('settings.guards', { max_price_change_pct: 15, min_margin_pct: 60, po_ceiling_minor: { [outlet]: 50000 } }, { as: 'owner' });
t('settings.guards', g.guards.max_price_change_pct === 15 && g.guards.min_margin_pct === 60 && g.guards.po_ceiling_minor[outlet] === 50000, g.guards);
const g2 = await api.op('settings.guards', { min_margin_pct: '' }, { as: 'owner' });
t('a guard can be cleared', g2.guards.min_margin_pct === null);
const set = await api.op('settings.update', { business_name: 'Sato Izakaya', service_style: 'tables', public_base_url: 'https://order.example.com', agent_sees_pay: true }, { as: 'owner' });
t('settings.update', set.business_name === 'Sato Izakaya' && set.service_style === 'tables' && set.agent_sees_pay === true);
t('the agent sees pay once allowed', 'pay' in (await api.op('staff.get', { staff: st.id }, { as: 'agent' })));
t('bad public address refused', (await call('settings.update', { public_base_url: 'javascript:alert(1)' }, { as: 'owner' })).status === 400);
t('settings.autonomy refuses an unknown kind', (await call('settings.autonomy', { kind: 'people', mode: 'auto' }, { as: 'owner' })).status === 400);

// questions, proposals, notifications, revert
const q = (await api.op('questions.ask', { question: 'What is our tax mode?' }, { as: 'owner' })).question;
const qc = await api.op('questions.cancel', { question: q.id }, { as: 'owner' });
t('questions.cancel closes the ask', qc.question.status === 'cancelled' && qc.question.ask.outcome === 'cancelled');
t('the agent cannot answer a cancelled question', (await call('questions.answer', { question: q.id, answer: 'x' }, { as: 'agent' })).status === 409);
const ql = await api.op('questions.list', { status: 'all' }, { as: 'agent' });
t('questions.list for the agent', ql.total >= 1);
const pr = await api.op('test.set-phone', { outlet, phone: '03' }, { as: 'agent' });
t('proposals.withdraw by the agent', (await api.op('proposals.withdraw', { proposal: pr.proposal }, { as: 'agent' })).proposal.status === 'withdrawn');
const note = await api.op('test.note', { outlet, text: 'Thank you, see you soon' }, { as: 'agent' });
t('the agent writes a draft directly', note.footer.indexOf('Thank you, see you soon') >= 0);
const acts = await api.op('audit.list', { actor: 'agent', op: 'test.note' }, { as: 'owner' });
t('its activity row is revertible', acts.entries.length === 1 && acts.entries[0].revertible === true, acts.entries);
const rv = await api.op('audit.revert', { entry: acts.entries[0].id }, { as: 'owner' });
const after = await api.op('outlets.get', { outlet }, { as: 'owner' });
t('audit.revert puts it back once', rv.reverted_at !== '' && after.receipt.footer.indexOf('Thank you, see you soon') < 0 && (await call('audit.revert', { entry: acts.entries[0].id }, { as: 'owner' })).status === 409);
await api.op('test.set-phone', { outlet, phone: '05' }, { as: 'agent' });
const nl = await api.op('notifications.list', {}, { as: 'owner' });
if (nl.notifications.length > 0) await api.op('notifications.read', { notification: nl.notifications[0].id }, { as: 'owner' });
const ra = await api.op('notifications.read-all', {}, { as: 'owner' });
t('notifications read and read-all', ra.updated >= 0 && (await api.op('notifications.list', { unread: true }, { as: 'owner' })).unread === 0);
for (const v of ['for_you', 'agent', 'alerts', 'done']) {
  const ib = await api.op('inbox.list', { view: v }, { as: 'owner' });
  t('inbox.list ' + v, ib.view === v && Array.isArray(ib.sections) && ib.sections.every((x) => x.key && x.label && Array.isArray(x.items)), ib);
}
const ibAgent = await api.op('inbox.list', { view: 'agent' }, { as: 'agent' });
t('inbox.list for the agent', Array.isArray(ibAgent.sections));
const so = await api.op('members.signout', {}, { as: 'owner' });
t('members.signout answers a fresh token for yourself', so.token !== '');
api.setToken(DEMO.owner, so.token);
const cp = await api.op('auth.change-password', { current: DEMO.password, next: 'owner-pass-77' }, { as: 'owner' });
api.setToken(DEMO.owner, cp.token);
t('auth.change-password', !!cp.token && (await call('auth.me', {}, { as: 'owner' })).status === 200);
t('auth.refresh', !!(await api.op('auth.refresh', {}, { as: 'owner' })).token);
t('auth.update-profile', (await api.op('auth.update-profile', { name: 'Aisha R.', prefs: { theme: 'dark' } }, { as: 'owner' })).name === 'Aisha R.');
t('auth.logout', (await call('auth.logout', {}, { as: 'owner' })).status === 200);
t('imports.list', Array.isArray((await api.op('imports.list', {}, { as: 'owner' })).imports));
t('approve.rules', (await api.op('approve.rules', {}, { as: 'owner' })).length === 9);
t('no 5xx in this run', no5xx.length === 0, no5xx);

done('more');
