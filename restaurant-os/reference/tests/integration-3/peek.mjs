// node peek.mjs <app dir> <port> <op> [json params] [as]: one op's answer (outlet "first" = the first outlet).
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const [appDir, port, name, json, as] = process.argv.slice(2);
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port: Number(port), app: appDir });
const p = JSON.parse(json || '{}');
if (p.outlet === 'first') p.outlet = (await api.op('outlets.list', {}, { as: 'owner' }))[0].id;
const r = await api.call(name, p, { as: as || 'owner' });
console.log(r.status, JSON.stringify(r.body, null, 1).slice(0, 4000));
