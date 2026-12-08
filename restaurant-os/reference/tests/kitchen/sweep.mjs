// Empty-database sweep of every kitchen read (BUILD_SPEC 14.3): before setup
// (anonymous, the agent), then on an empty outlet as the owner, a kitchen
// screen with nobody in, an expo, a board, a server on a register and the
// agent; with no params and plausible ones. No 5xx anywhere.
//   node sweep.mjs <app dir> <port>   (on a reset database)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { api, APP_DIR } from './common.mjs';
import { t, done } from './harness.mjs';

const a = await api();
const cat = JSON.parse(readFileSync(join(APP_DIR, 'tools', 'operations.catalog.json'), 'utf8'));
const reads = cat.operations.filter((o) => (o.name.startsWith('kitchen.') || o.name.startsWith('board.')) && o.executor.method === 'GET').map((o) => o.name);
const writes = cat.operations.filter((o) => (o.name.startsWith('kitchen.') || o.name.startsWith('board.')) && o.executor.method === 'POST').map((o) => o.name);
t('the kitchen declares its reads and writes', reads.length === 9 && writes.length === 9, { reads, writes });

const five = [];
async function sweep(label, as, extra) {
  for (const n of reads) {
    for (const p of [{}, extra]) {
      const r = await a.call(n, p, { as });
      if (r.status >= 500) five.push({ label, n, p, body: r.body });
    }
  }
  for (const n of writes) {
    const r = await a.call(n, {}, { as });
    if (r.status >= 500) five.push({ label, n, body: r.body });
  }
}

await sweep('before setup, anonymous', 'anon', { station: 'x', ticket: 'x', check: 'x' });
await sweep('before setup, agent', 'agent', { station: 'x', ticket: 'x', check: 'x' });
const s = await a.setup();
const outlet = s.outlet.id;
const st = await a.op('stations.list', { outlet }, { as: 'owner' });
const grill = st.stations[0].id;
const plausible = { outlet, station: grill, view: 'expo', ticket: 'aaaaaaaaaaaaaaa', check: 'aaaaaaaaaaaaaaa', from: '2026-01-01', to: '2026-01-31' };
await a.device('kitchen', { station: grill });
await a.device('expo');
await a.device('board');
await a.device('register');
const srv = await a.op('staff.add', { name: 'Sam', role: 'server', pin: '2468' }, { as: 'owner' });
await a.unlock('register', srv.id, '2468');
for (const [label, as] of [
  ['owner', 'owner'],
  ['kitchen screen (nobody in)', 'device:kitchen'],
  ['expo', 'device:expo'],
  ['board', 'device:board'],
  ['server on a register', 'device:register'],
  ['agent', 'agent'],
]) await sweep(label, as, plausible);
t('no 5xx on an empty database', five.length === 0, five.slice(0, 5));

// An empty kitchen reads as empty, not as an error.
const b = await a.op('kitchen.board', { station: grill }, { as: 'device:kitchen' });
t('empty station: no tickets, zero counts', b.tickets.length === 0 && b.counts.open === 0 && b.all_day.items.length === 0 && b.thresholds.amber_min === 8);
const e = await a.op('kitchen.board', { view: 'expo' }, { as: 'device:expo' });
t('empty expo: no orders', e.orders.length === 0);
const o = await a.op('board.orders', {}, { as: 'device:board' });
t('empty order board', o.preparing.length === 0 && o.ready.length === 0 && o.dwell_min === 5);
const ov = await a.op('kitchen.overview', {}, { as: 'owner' });
t('empty overview: every station at zero', ov.stations.length === 2 && ov.stations.every((x) => x.open === 0 && x.avg_secs === 0) && ov.stations[0].screens === 1);
const tm = await a.op('kitchen.times', {}, { as: 'agent' });
t('empty ticket times', tm.tickets === 0 && tm.stations.length === 0);
const bd = await a.call('kitchen.board', { station: grill }, { as: 'device:board' });
t('a board screen may read the kitchen', bd.status === 200);
const wr = await a.call('kitchen.times', { from: '2026-01-01', to: '2026-12-31' }, { as: 'owner' });
t('times refuse more than 92 days', wr.status === 400);
done('kitchen sweep');
