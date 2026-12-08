// Empty-database sweep (BUILD_SPEC 14.3): every read op, with no params and
// with plausible params, as nobody, the agent, the owner and a server switched
// in on a paired register, before and after setup. Nothing may answer 5xx.
//   node sweep.mjs <app dir> <port>   (on a freshly reset database)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { t, done } from './harness.mjs';

const [appDir, portArg] = process.argv.slice(2);
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port: Number(portArg || 3241), app: appDir });
const catalog = JSON.parse(readFileSync(join(appDir, 'tools', 'operations.catalog.json'), 'utf8')).operations.filter((o) => !o.system);
const reads = catalog.filter((o) => o.executor.method === 'GET');
console.log(reads.length + ' read ops');

const fx = {};
function paramsFor(op) {
  const p = {};
  for (const k of Object.keys(op.params || {})) {
    if (k === 'outlet') p.outlet = fx.outlet || 'nowhere';
    else if (k === 'staff') p.staff = fx.staff || 'nobody';
    else if (k === 'member') p.member = fx.member || 'nobody@example.com';
    else if (k === 'code') p.code = 'MY';
    else if (k === 'q') p.q = 'ba';
    else if (k === 'what') p.what = 'audit';
    else if (k === 'topic') p.topic = 'kernel';
    else if (k === 'device') p.device = fx.device || 'nodevice';
    else if (k === 'proposal') p.proposal = 'aaaaaaaaaaaaaaa';
    else if (k === 'question') p.question = 'aaaaaaaaaaaaaaa';
    else if (k === 'rule') p.rule = 'void_fired';
    else if (k === 'list') p.list = 'jp';
    else if (k === 'day' || k === 'from') p[k] = '2026-12-01';
    else if (k === 'to') p.to = '2027-01-31';
  }
  return p;
}

async function sweep(label, as) {
  let n = 0;
  const bad = [];
  for (const op of reads) {
    for (const params of [{}, paramsFor(op)]) {
      const r = await api.call(op.name, params, { as });
      n++;
      if (r.status >= 500) bad.push(op.name + ' ' + r.status + ' ' + JSON.stringify(r.body).slice(0, 200));
    }
  }
  t(label + ': ' + n + ' read calls, no 5xx', bad.length === 0, bad);
}

// Before setup: nobody has an account.
const st = await api.op('setup.status', {}, { as: 'anon' });
t('setup needed on an empty database', st.needed === true, st);
await sweep('empty, anon', 'anon');
await sweep('empty, agent', 'agent');

// After setup: a business with one outlet and nothing else.
const s = await api.setup();
fx.outlet = s.outlet.id;
fx.member = s.member.id;
fx.staff = s.staff.id;
await sweep('after setup, owner', 'owner');
await sweep('after setup, agent', 'agent');
const server = await api.op('staff.add', { name: 'Ben Server', role: 'server', pin: '4821' }, { as: 'owner' });
const reg = await api.device('register');
fx.device = reg.id;
const un = await api.unlock('register', server.id, '4821');
t('server switched in on the register', un.status === 200, un.body);
await sweep('after setup, server on a register', 'device:register');
await sweep('after setup, register locked', { device: reg.token });

done('sweep');
