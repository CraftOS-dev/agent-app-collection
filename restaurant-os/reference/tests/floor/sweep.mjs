// Empty-database sweep (BUILD_SPEC 14.3) of every read op of the app as
// nobody, the agent, the owner, a server on a paired register, a host stand
// and a kitchen screen: nothing answers 5xx.
//   node sweep.mjs <app dir> <port>   (on a freshly reset database)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { t, done } from './harness.mjs';

const [appDir, portArg] = process.argv.slice(2);
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port: Number(portArg || 3259), app: appDir });
const catalog = JSON.parse(readFileSync(join(appDir, 'tools', 'operations.catalog.json'), 'utf8')).operations.filter((o) => !o.system);
const reads = catalog.filter((o) => o.executor.method === 'GET');
const mine = reads.filter((o) => /^(floor|areas|tables|sections)\./.test(o.name));
console.log(reads.length + ' read ops, ' + mine.length + ' of the floor');

const fx = {};
function paramsFor(op) {
  const p = {};
  for (const k of Object.keys(op.params || {})) {
    if (k === 'outlet') p.outlet = fx.outlet || 'nowhere';
    else if (k === 'area') p.area = fx.area || 'Main';
    else if (k === 'table') p.table = fx.table || 'T1';
    else if (k === 'covers') p.covers = 4;
    else if (k === 'state') p.state = 'free';
    else if (k === 'staff') p.staff = fx.staff || 'nobody';
    else if (k === 'code') p.code = 'MY';
    else if (k === 'q') p.q = 'T1';
    else if (k === 'check') p.check = 'aaaaaaaaaaaaaaa';
    else if (k === 'what') p.what = 'audit';
    else if (k === 'topic') p.topic = 'floor';
    else if (k === 'rule') p.rule = 'void_fired';
    else if (k === 'day' || k === 'from') p[k] = '2026-12-01';
    else if (k === 'to') p.to = '2027-01-31';
  }
  return p;
}

async function sweep(label, as, ops) {
  let n = 0;
  const bad = [];
  for (const op of ops) {
    for (const params of [{}, paramsFor(op)]) {
      const r = await api.call(op.name, params, { as });
      n++;
      if (r.status >= 500) bad.push(op.name + ' ' + r.status + ' ' + JSON.stringify(r.body).slice(0, 200));
    }
  }
  t(label + ': ' + n + ' read calls, no 5xx', bad.length === 0, bad);
}

const st = await api.op('setup.status', {}, { as: 'anon' });
t('setup needed on an empty database', st.needed === true, st);
await sweep('empty, anon', 'anon', reads);
await sweep('empty, agent', 'agent', reads);

const s = await api.setup();
fx.outlet = s.outlet.id;
const ownerStaff = s.staff.id;

// A server and a host with PINs; a paired register and host stand.
const roles = await api.op('roles.list', {}, { as: 'owner' });
const roleId = (code) => roles.find((r) => r.code === code).id;
const server = await api.op('staff.add', { name: 'Ben Server', display_name: 'Ben', role: roleId('server'), pin: '4321' }, { as: 'owner' });
const server2 = await api.op('staff.add', { name: 'Cara Server', display_name: 'Cara', role: roleId('server'), pin: '4322' }, { as: 'owner' });
const host = await api.op('staff.add', { name: 'Hana Host', display_name: 'Hana', role: roleId('host'), pin: '4323' }, { as: 'owner' });
const cook = await api.op('staff.add', { name: 'Kai Cook', display_name: 'Kai', role: roleId('cook'), pin: '4324' }, { as: 'owner' });
fx.staff = server.id;
await api.device('register');
await api.device('host');
await api.device('kitchen');
t('server switches in on the register', (await api.unlock('register', server.id, '4321')).status === 200);
t('host switches in on the host stand', (await api.unlock('host', host.id, '4323')).status === 200);

// A fresh outlet: one area "Main", no tables, setup step not done.
const areas0 = await api.op('areas.list', {}, { as: 'owner' });
t('a fresh outlet has one area Main', areas0.length === 1 && areas0[0].name === 'Main' && areas0[0].tables === 0, areas0);
fx.area = areas0[0].id;
let shell = await api.op('app.shell', {}, { as: 'owner' });
let step = shell.business.setup.steps.find((x) => x.key === 'floor');
t('setup step floor listed and not done', step && step.done === false && step.to === '#/service/edit', shell.business.setup.steps);

await sweep('set up, owner', 'owner', reads);
await sweep('set up, agent', 'agent', reads);
await sweep('set up, server on register', 'device:register', mine);
await sweep('set up, host device', 'device:host', mine);
await sweep('set up, kitchen device', 'device:kitchen', mine);

void ownerStaff;
void cook;
void server2;
done('sweep');
