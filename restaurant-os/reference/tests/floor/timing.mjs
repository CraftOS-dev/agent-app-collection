// Server time of the floor's reads over a busy floor (Server-Timing, medians of 20).
//   node timing.mjs <app dir> <port>   (on a freshly reset database)
import { seed } from './seed.mjs';
const [appDir, portArg] = process.argv.slice(2);
const port = Number(portArg || 3259);
const { api } = await seed(appDir, port);
for (const [name, params] of [['floor.live', {}], ['floor.items', {}], ['tables.suggest', { covers: 4 }], ['tables.list', {}]]) {
  const ms = [];
  for (let i = 0; i < 20; i++) {
    const r = await api.call(name, params, { as: 'owner' });
    ms.push(Number(/dur=([\d.]+)/.exec(r.headers.get('server-timing') || '')?.[1] ?? NaN));
  }
  ms.sort((a, b) => a - b);
  console.log(name.padEnd(16), 'median', ms[10], 'ms', 'max', ms[19], 'ms');
}
