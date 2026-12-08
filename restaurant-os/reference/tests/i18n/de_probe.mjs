// Why the German e2e runs stop at the register: on a fresh database, a German outlet's register
// state says fiscal blocked (the fiscal builder's TSE gate), whatever the language.
//   node de_probe.mjs <app dir> <port>
import { pathToFileURL } from 'node:url';
const [APP, PORT] = process.argv.slice(2);
const { client } = await import(pathToFileURL(APP + '/tools/dev/api.mjs').href);
const api = client({ port: Number(PORT), app: APP });
const r = await api.call('setup.complete', {
  business_name: 'Kiez Kantine', service_style: 'both',
  outlet: JSON.stringify({ name: 'Kreuzberg', country: 'DE', city: 'Berlin' }),
  owner: JSON.stringify({ name: 'Ada', email: 'owner@restaurant.test', password: 'demo-pass-1' }), pin: '135792',
}, { as: 'anon' });
if (r.status !== 200) { console.log('setup', r.status, JSON.stringify(r.body).slice(0, 300)); process.exit(1); }
api.setToken('owner@restaurant.test', r.body.token);
const sh = await api.op('app.shell', {}, { as: 'owner' });
const st = await api.call('register.state', { outlet: sh.outlet }, { as: 'owner' });
const f = st.body && st.body.fiscal;
console.log('outlet language', sh.outlets[0].language, 'locale', sh.outlets[0].locale);
console.log('register.state fiscal', JSON.stringify(f ? { blocked: f.blocked, required: f.required, kind: f.kind, pack: f.pack } : st.body).slice(0, 300));
