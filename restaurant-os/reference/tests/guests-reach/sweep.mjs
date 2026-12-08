// Every guests and reach operation called with no params and with plausible
// params, before setup (anonymous, agent) and on an empty outlet as the
// owner, the agent and a server on a paired register: never a 5xx.
//   node sweep.mjs <app dir> <port> [--after]   (--after: setup already done)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { t, done } from './harness.mjs';

const [appDir, portArg, flag] = process.argv.slice(2);
const port = Number(portArg || 3248);
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port, app: appDir });
const cat = JSON.parse(readFileSync(join(appDir, 'tools', 'operations.catalog.json'), 'utf8')).operations;
const GROUPS = ['guests', 'consent', 'loyalty', 'messages', 'feedback', 'reviews', 'campaigns', 'journeys', 'reach', 'catering'];
const mine = cat.map((o) => o.name).filter((n) => GROUPS.includes(n.split('.')[0]));
console.log('ops:', mine.length);
const plausible = { guest: 'abcdefghijklmno', check: 'abcdefghijklmno', feedback: 'abcdefghijklmno', review: 'abcdefghijklmno', source: 'abcdefghijklmno', campaign: 'abcdefghijklmno', lead: 'abcdefghijklmno', token: 'x'.repeat(24), outlet: 'zzz', q: 'ana', key: 'birthday', channel: 'sms', text: 'Hi', purpose: 'marketing', to: '+60123456789', message: 'abcdefghijklmno', keep: 'abcdefghijklmno', merge: 'abcdefghijklmno', audience: '{"preset":"regulars"}', items: '[]', status: 'all', segment: 'regulars', filter: 'low' };
const fives = [];
async function sweep(as, label) {
  let n = 0;
  for (const name of mine) {
    const spec = cat.find((o) => o.name === name);
    const params = {};
    for (const k of Object.keys(spec.input?.properties ?? spec.params ?? {})) if (plausible[k] !== undefined) params[k] = plausible[k];
    for (const p of [{}, params]) {
      const r = await api.call(name, p, { as });
      n++;
      if (r.status >= 500) fives.push(label + ' ' + name + ' ' + JSON.stringify(p) + ' -> ' + r.status + ' ' + JSON.stringify(r.body).slice(0, 200));
    }
  }
  return n;
}
if (flag !== '--after') {
  t('before setup, anonymous: no 5xx', (await sweep('anon', 'anon')) > 0 && fives.length === 0, fives.slice(0, 5));
  t('before setup, agent: no 5xx', (await sweep('agent', 'agent')) > 0 && fives.length === 0, fives.slice(0, 5));
  await api.setup();
}
for (const who of ['owner', 'agent']) {
  const before = fives.length;
  await sweep(who, who);
  t('empty outlet, ' + who + ': no 5xx', fives.length === before, fives.slice(before, before + 5));
}
const staff = await api.op('staff.add', { name: 'Sam Server', role: 'server', pin: '2468' }, { as: 'owner' });
await api.device('register');
const u = await api.unlock('register', staff.id, '2468');
t('a server switched in on a register', u.status === 200, u.body);
const before = fives.length;
await sweep('device:register', 'server');
t('empty outlet, server on a register: no 5xx', fives.length === before, fives.slice(before, before + 5));
done('sweep');
