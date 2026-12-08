// Empty-database sweep of the register's read ops (BUILD_SPEC 14.3): before
// setup (anon, agent), then on an empty outlet as the owner, a server on a
// paired register, a cook on a kitchen device and the agent, with no params
// and with plausible ones. No call may answer 5xx; the refusals must be the
// right ones.
//   node sweep.mjs <app dir> <port>      (on a freshly reset database)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { t, done } from './harness.mjs';

const [appDir, portArg] = process.argv.slice(2);
const port = Number(portArg || 3244);
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port, app: appDir });
const cat = JSON.parse(readFileSync(join(appDir, 'tools', 'operations.catalog.json'), 'utf8'));
const GROUPS = ['register', 'checks', 'sales', 'shifts', 'days', 'exceptions', 'discounts'];
const reads = cat.operations.filter((o) => o.executor.method === 'GET' && GROUPS.indexOf(o.name.split('.')[0]) >= 0).map((o) => o.name);
t('register read ops found', reads.length >= 20, reads.length);

const bad = [];
async function sweep(label, as, params) {
  for (const name of reads) {
    const r = await api.call(name, params(name), { as });
    if (r.status >= 500) bad.push(label + ' ' + name + ' ' + r.status + ' ' + JSON.stringify(r.body).slice(0, 200));
  }
}

await sweep('before setup anon', 'anon', () => ({}));
await sweep('before setup agent', 'agent', () => ({}));
t('before setup: no 5xx', bad.length === 0, bad);

const s = await api.setup();
const outlet = s.outlet.id;
const roles = await api.op('roles.list', {}, { as: 'owner' });
const roleId = (code) => roles.filter((r) => r.code === code)[0].id;
const server = (await api.op('staff.add', { name: 'Sam', role: roleId('server'), pin: '2468' }, { as: 'owner' })).id;
const cook = (await api.op('staff.add', { name: 'Kai', role: roleId('cook'), pin: '8642' }, { as: 'owner' })).id;
await api.device('register');
await api.device('kitchen');
await api.unlock('register', server, '2468');
await api.unlock('kitchen', cook, '8642');

const plausible = (name) => ({ outlet, check: 'abcdefghijklmno', sale: 'abcdefghijklmno', shift: 'abcdefghijklmno', day: name === 'days.get' ? '2026-01-01' : undefined, exception: 'abcdefghijklmno', number: 1, token: 'abcdefghijklmnopqrstu', q: 'T1' });
for (const [label, as] of [
  ['owner', 'owner'],
  ['server on a register', 'device:register'],
  ['cook on a kitchen screen', 'device:kitchen'],
  ['agent', 'agent'],
]) {
  await sweep(label + ' (no params)', as, () => ({}));
  await sweep(label + ' (plausible params)', as, plausible);
}
t('empty outlet: no 5xx for any role', bad.length === 0, bad);

const st = await api.op('register.state', {}, { as: 'device:register' });
t('register.state on an empty outlet: empty menu, no checks, no shift', st.menu.items.length === 0 && st.checks.length === 0 && st.shift === null && st.tables.length === 0, { items: st.menu.items.length });
const cookState = await api.call('register.state', {}, { as: 'device:kitchen' });
t('a cook may not open the register', cookState.status === 403, cookState.body);
const cookSales = await api.call('sales.list', {}, { as: 'device:kitchen' });
t('a cook may not list sales', cookSales.status === 403, cookSales.body);
const serverX = await api.call('shifts.x', {}, { as: 'device:register' });
t('a server may not read an X report', serverX.status === 403, serverX.body);
const day = await api.op('days.current', { outlet }, { as: 'owner' });
t('days.current on an empty outlet: zeros, nothing blocks', day.summary.sales === 0 && day.summary.total_minor === 0 && day.blockers.length === 0, day.summary);
const ver = await api.op('sales.verify', { outlet }, { as: 'agent' });
t('sales.verify on no sales: ok', ver.ok === true && ver.sales === 0, ver);
const ex = await api.op('exceptions.list', { outlet }, { as: 'agent' });
t('exceptions.list empty', ex.exceptions.length === 0, ex);
const closeEmpty = await api.op('days.close', { outlet }, { as: 'owner' });
t('an empty day closes with zero figures', closeEmpty.status === 'closed' && closeEmpty.summary.sales === 0, closeEmpty.summary);

done('register sweep');
