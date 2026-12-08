// feedback answers and an 86 (seed2 follow-up)
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const HERE = 'C:/Users/zfoong/AppData/Local/Temp/claude/c--Users-zfoong-Desktop-agent-code-git-living-ui-marketplace/0785e98b-ce8d-485e-8078-009e8b26417f/scratchpad/ros/i18n';
const PORT = Number(process.argv[2] ?? 3257);
const APP = process.argv[3] ?? process.env.RO_APP ?? HERE + '/app';
const STATE = process.env.RO_STATE ?? HERE + '/seed-state.json';
const { client } = await import(pathToFileURL(APP + '/tools/dev/api.mjs').href);
const api = client({ port: PORT, app: APP });
const st = JSON.parse(readFileSync(STATE, 'utf8'));
const tok = await api.call('auth.login', { email: 'owner@restaurant.test', password: 'demo-pass-1' }, { as: 'anon' });
api.setToken('owner@restaurant.test', tok.body.token);
const get = async (c, sql = '') => (await api.op('zzi18n.rows', { collection: c, sql }, { as: 'owner' })).rows;
const fb = await get('feedback');
const sales = await get('sales');
st.feedback_tokens = fb.map((x) => x.token);
st.sale_ids = sales.map((x) => x.id);
st.sale_tokens = sales.map((x) => x.token);
for (const [i, score, comment] of [[0, 5, 'Rendang was perfect, friendly service.'], [1, 2, 'Waited 40 minutes for the mains.'], [2, 4, '']]) {
  const r = await api.call('feedback.answer', { token: fb[i].token, score, comment }, { as: 'anon' });
  console.log('feedback', r.status, r.status !== 200 ? JSON.stringify(r.body).slice(0, 160) : '');
}
const e = await api.call('eighty-six.set', { item: st.items['Rojak Buah'], outlet: st.outlet, back: 'end_of_day', reason: 'sold out' }, { as: 'owner' });
console.log('86', e.status);
const outl = await get('outlets');
st.slug = outl[0].public_slug;
const tq = await get('table_qr');
st.table_tokens = tq.map((x) => x.token);
const bk = await get('bookings');
st.booking_tokens = bk.map((x) => x.token ?? x.manage_token ?? '');
const wl = await get('waitlist');
st.wait_tokens = wl.map((x) => x.token ?? '');
const gs = await get('guests');
st.unsub_tokens = gs.map((x) => x.unsub_token);
writeFileSync(STATE, JSON.stringify(st, null, 1));
console.log('slug', st.slug, 'tables', st.table_tokens.slice(0, 2), 'bk', st.booking_tokens.slice(0, 1), 'wl', st.wait_tokens, 'unsub', st.unsub_tokens.slice(0, 1));
