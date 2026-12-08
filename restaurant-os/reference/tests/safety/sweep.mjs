// Safety builder: every safety operation on an empty database (node sweep.mjs <app dir> <port>, on a fresh database):
// before setup (anonymous, your AI agent), then on an empty outlet as the owner, a manager, a cook (member),
// a cook switched in on a kitchen screen, a kitchen screen nobody switched into, and the agent.
// Reads with no params and with plausible params, writes with no params: never a 5xx; reads by people answer 200.
import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const app = process.argv[2];
const port = Number(process.argv[3]);
const require = createRequire(import.meta.url);
const { client } = await import(pathToFileURL(join(app, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port, app });
const hooks = join(app, 'pb', 'pb_hooks');
const ops = readdirSync(hooks)
  .filter((n) => /^cat_safety_.*\.js$/.test(n))
  .flatMap((n) => require(join(hooks, n)));
const reads = ops.filter((o) => o.effect === 'read');
const writes = ops.filter((o) => o.effect !== 'read');
let pass = 0;
let failed = 0;
const t = (name, ok, info) => {
  if (ok) pass++;
  else failed++;
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '  ' + JSON.stringify(info).slice(0, 800)));
};

async function sweep(label, as, plausible, expectOk) {
  const bad = [];
  const notOk = [];
  for (const o of reads) {
    for (const p of [{}, plausible[o.name] ?? {}]) {
      const r = await api.call(o.name, p, { as });
      if (r.status >= 500) bad.push([o.name, r.status, r.body]);
      if (expectOk && o.agent !== 'deny' && Object.keys(p).length > 0 && r.status !== 200) notOk.push([o.name, r.status, r.body && r.body.code]);
    }
  }
  for (const o of writes) {
    const r = await api.call(o.name, {}, { as });
    if (r.status >= 500) bad.push([o.name, r.status, r.body]);
  }
  t(`${label}: ${reads.length} reads x2 and ${writes.length} writes, no 5xx`, bad.length === 0, bad);
  if (expectOk) t(`${label}: every read with plausible params answers 200`, notOk.length === 0, notOk);
}

await sweep('before setup, anonymous', 'anon', {}, false);
await sweep('before setup, your AI agent', 'agent', {}, false);
const s = await api.setup();
const outlet = s.outlet.id;
const cook = await api.op('staff.add', { name: 'Kumar Raj', display_name: 'Kumar', role: 'cook', pin: '7310' }, { as: 'owner' });
await api.op('auth.signup', { name: 'Siti Cook', email: 'siti@restaurant.test', password: 'siti-pass-1' }, { as: 'anon' });
const inv = await api.op('members.invite', { email: 'mona@restaurant.test', name: 'Mona Manager', role: 'manager' }, { as: 'owner', pin: true });
await api.op('auth.accept-invite', { email: 'mona@restaurant.test', code: inv.code, password: 'mona-pass-1' }, { as: 'anon' });
await api.device('kitchen');
const today = (await api.op('safety.today', {}, { as: 'owner' })).day;
const P = {
  'safety.today': { outlet },
  'safety.rules': { country: 'GB' },
  'safety.settings': { outlet },
  'safety.records': { outlet, from: today, to: today },
  'safety.export': { outlet, what: 'runs' },
  'checklists.list': { outlet, status: 'all' },
  'checklists.starters': { outlet },
  'runs.list': { outlet, from: today, to: today },
  'temps.points': { outlet, all: true },
  'temps.logs': { outlet, from: today, to: today },
  'labels.shelf-lives': { outlet, with_life: true },
  'labels.list': { outlet, limit: 5 },
  'haccp.get': { outlet },
  'haccp.history': { outlet },
  'haccp.context': { outlet },
  'certificates.list': { outlet, state: 'soon' },
  'allergens.matrix': { outlet, drafts: true },
  'allergens.export': { outlet },
};
await sweep('empty outlet, owner', 'owner', P, true);
await sweep('empty outlet, manager', { email: 'mona@restaurant.test', password: 'mona-pass-1' }, P, true);
await sweep('empty outlet, cook member', { email: 'siti@restaurant.test', password: 'siti-pass-1' }, Object.fromEntries(Object.entries(P).filter(([k]) => !['safety.export', 'haccp.history', 'haccp.context', 'checklists.starters'].includes(k))), true);
await sweep('empty outlet, your AI agent', 'agent', Object.fromEntries(Object.entries(P).filter(([k]) => !['safety.export', 'allergens.export'].includes(k))), true);
const locked = await api.call('safety.today', {}, { as: 'device:kitchen' });
t('a kitchen screen with nobody in: device_locked', locked.status === 401 && locked.body.code === 'device_locked', locked.body);
await sweep('kitchen screen, nobody in', 'device:kitchen', P, false);
await api.unlock('kitchen', cook.id, '7310');
const dev = Object.fromEntries(Object.entries(P).filter(([k]) => ops.find((o) => o.name === k)?.device === true));
await sweep('kitchen screen, cook switched in', 'device:kitchen', dev, true);
console.log(`\n${pass} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
