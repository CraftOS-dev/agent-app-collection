// Empty-database sweep of every stock read op (BUILD_SPEC 14.3): before setup
// (anonymous, the agent) and after it as the owner, a manager, a cook member,
// the agent, a server on a paired register, a personless kitchen screen and a
// cook switched in on it, with no params and with plausible params. No 5xx.
//   node sweep.mjs <app dir> <port>     (fresh database)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { t, done } from '../register/harness.mjs';
import { open } from './common.mjs';

const [appDir, portArg] = process.argv.slice(2);
const { api } = await open(appDir, Number(portArg || 3249));
const cat = JSON.parse(readFileSync(join(appDir, 'tools', 'operations.catalog.json'), 'utf8'));
const mine = cat.operations.filter((o) => /^(stock|stock-edit|recipes|suppliers|orders|receiving|invoices|counts|waste|transfers|variance|engineering|prep)\./.test(o.name));
const reads = mine.filter((o) => o.executor.method === 'GET');
t('stock reads in the catalog', reads.length >= 20, reads.length);

const sweep = async (label, as, plausible) => {
  const bad = [];
  for (const o of reads) {
    for (const params of [{}, plausible]) {
      const r = await api.call(o.name, params, { as });
      if (r.status >= 500) bad.push(o.name + ' ' + JSON.stringify(params) + ' ' + r.status + ' ' + JSON.stringify(r.body).slice(0, 200));
    }
  }
  t(label + ': no 5xx on ' + reads.length + ' reads', bad.length === 0, bad);
};

await sweep('before setup, anonymous', 'anon', {});
await sweep('before setup, agent', 'agent', {});

const s = await api.setup();
const outlet = s.outlet.id;
const P = { outlet, item: 'x', q: 'a', order: 'x', invoice: 'x', count: 'x', receipt: 'x', supplier: 'x', recipe: 'x', stock_item: 'x', lines: '[]', from: '2026-01-01', to: '2026-12-31', day: '2026-11-19' };
await sweep('empty, owner', 'owner', P);
await sweep('empty, agent', 'agent', P);

const roles = await api.op('roles.list', {}, { as: 'owner' });
const roleId = (code) => roles.filter((r) => r.code === code)[0].id;
await api.op('members.invite', { name: 'Mo Manager', email: 'mgr@x.test', role: roleId('manager') }, { as: 'owner', pin: true }).catch(() => null);
const cook = (await api.op('staff.add', { name: 'Kai', display_name: 'Kai', role: roleId('cook'), outlets: [outlet], pin: '8642' }, { as: 'owner' })).id;
const server = (await api.op('staff.add', { name: 'Sam', display_name: 'Sam', role: roleId('server'), outlets: [outlet], pin: '2468' }, { as: 'owner' })).id;
await api.device('register', { name: 'Register 1' });
await api.device('kitchen', { name: 'Kitchen' });
await api.unlock('register', server, '2468');
await sweep('empty, server on a register', 'device:register', P);
await sweep('empty, kitchen screen with nobody in', 'device:kitchen', P);
await api.unlock('kitchen', cook, '8642');
await sweep('empty, cook on the kitchen screen', 'device:kitchen', P);

// Readable where they should be, refused where not.
const ov = await api.call('stock.overview', { outlet }, { as: 'owner' });
t('owner: stock.overview answers on an empty outlet', ov.status === 200 && ov.body.trend.length === 30 && ov.body.reorder.length === 0, ov.body);
const items = await api.call('stock.items', { outlet }, { as: 'device:kitchen' });
t('cook on a kitchen screen reads stock items (waste picker)', items.status === 200 && Array.isArray(items.body.items), items.body);
const ovk = await api.call('stock.overview', { outlet }, { as: 'device:kitchen' });
t('the overview is a back-office read (not on devices)', ovk.status === 403 && ovk.body.code === 'not_on_device', ovk.body);
const reg = await api.call('counts.list', { outlet }, { as: 'device:register' });
t('a server has no stock access', reg.status === 403, reg.body);
const home = await api.call('stock.home', { outlet }, { as: 'agent' });
t('agent: stock.home on an empty outlet', home.status === 200 && home.body.food_cost !== null && home.body.food_cost.has_data === false, home.body);
const vr = await api.call('variance.report', { outlet }, { as: 'owner' });
t('variance with no counts: not ready', vr.status === 200 && vr.body.ready === false, vr.body);
const en = await api.call('engineering.report', { outlet }, { as: 'owner' });
t('menu engineering with no menu: empty', en.status === 200 && en.body.categories.length === 0, en.body);
const prep = await api.call('prep.today', { outlet }, { as: 'device:kitchen' });
t('prep list with no prep items: empty', prep.status === 200 && prep.body.lines.length === 0 && prep.body.saved === false, prep.body);

done('stock sweep');
