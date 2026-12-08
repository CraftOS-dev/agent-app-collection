import { api } from './common.mjs';
const a = await api();
const [,, , , what, ...rest] = process.argv;
const p = rest[0] ? JSON.parse(rest[0]) : {};
const r = await a.call(what, p, { as: rest[1] ?? 'owner' });
console.log(r.status, JSON.stringify(r.body, null, 1).slice(0, Number(rest[2] ?? 6000)));
