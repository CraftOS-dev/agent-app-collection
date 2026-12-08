/**
 * Empty-database sweep (BUILD_SPEC 14.3): every menu read op as the owner, a
 * server on a paired register, a personless kitchen screen and your AI
 * agent, with no params and with plausible params. No answer may be a 5xx.
 * Run on a fresh database: reset, serve.sh <app> 3243, node tests/sweep.mjs.
 */
import { api, t, done, menuReads } from './harness.mjs';

const status0 = await api.op('app.status', {}, { as: 'anon' });
if (status0.setup_needed) {
  // Before setup: reads answer 401 or 409 (no outlet), never 5xx.
  for (const name of menuReads()) {
    for (const as of ['anon', 'agent']) {
      const r = await api.call(name, {}, { as });
      t(`before setup ${name} as ${as} not 5xx`, r.status < 500, r.body);
    }
  }
  await api.setup();
}
const server = await api.op('staff.add', { name: 'Sam Server', role: 'server', pin: '2468' }, { as: 'owner' });
const st = await api.op('stations.list', {}, { as: 'owner' });
await api.device('register');
const un = await api.unlock('register', server.id, '2468');
t('server switched in on the register', un.status === 200, un.body);
await api.device('kitchen', { station: st.stations[0].id });

const plausible = { item: 'aaaaaaaaaaaaaaa', import: 'aaaaaaaaaaaaaaa', mods: '[]', mode: 'takeaway', channel: 'delivery', at: '2026-11-19T10:00:00Z', status: 'all', with_items: 'true', q: 'tea', all: 'true' };
const who = ['owner', 'agent', 'device:register', 'device:kitchen'];
let calls = 0;
for (const name of menuReads()) {
  for (const as of who) {
    for (const params of [{}, plausible]) {
      const spec = {};
      // Send only the params the op takes.
      const r0 = await api.call(name, {}, { as });
      calls++;
      t(`${name} as ${as} (no params) not 5xx`, r0.status < 500, r0.body);
      if (params === plausible) {
        const cat = await api.call(name, { __probe: 1 }, { as });
        const takes = cat.body && cat.body.message ? String(cat.body.message).split('It takes: ')[1] || '' : '';
        for (const k of takes.replace(/\.$/, '').split(', ')) if (plausible[k] !== undefined) spec[k] = plausible[k];
        const r1 = await api.call(name, spec, { as });
        calls++;
        t(`${name} as ${as} ${JSON.stringify(spec)} not 5xx`, r1.status < 500, r1.body);
      }
    }
  }
}
// Device answers: back-office reads refused on a device, device reads served.
const g = await api.call('menu.grid', {}, { as: 'device:register' });
t('menu.grid on the register answers 200', g.status === 200 && Array.isArray(g.body.items), g.body);
const s = await api.call('menu.state', {}, { as: 'device:register' });
t('menu.state on a device answers 403 not_on_device', s.status === 403 && s.body.code === 'not_on_device', s.body);
const k = await api.call('eighty-six.list', {}, { as: 'device:kitchen' });
t('eighty-six.list on a personless kitchen screen answers 200', k.status === 200, k.body);
console.log('calls', calls);
done('sweep');
