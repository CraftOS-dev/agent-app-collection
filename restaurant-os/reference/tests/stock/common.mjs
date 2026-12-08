// Shared helpers of the stock builder's tests.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export async function open(appDir, port) {
  const { client, DEMO } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
  const api = client({ port, app: appDir });
  const base = 'http://127.0.0.1:' + port;
  const agentToken = readFileSync(join(appDir, '.agent-token'), 'utf8').trim();
  const tasks = async () => {
    const r = await fetch(base + '/api/_a2app/tasks', { headers: { 'X-A2App-Token': agentToken } });
    const j = await r.json();
    return (j.tasks || (j.result && j.result.tasks) || j.items || []).concat([]);
  };
  const tasksFor = async (id, job) => (await tasks()).filter((x) => JSON.stringify(x).indexOf(id) >= 0 && (job === undefined || JSON.stringify(x).indexOf(job) >= 0));
  return { api, DEMO, base, agentToken, tasks, tasksFor };
}

/** A card sale of lines at the counter (takeaway): the sale. */
export async function sell(api, lines, as = { as: 'owner' }) {
  const chk = await api.op('checks.open', { mode: 'takeaway', lines }, as);
  const paid = await api.op('checks.pay', { check: chk.id, payments: [{ tender: 'card', amount_minor: chk.totals.total_minor, ref: 'test' }], expected_total: chk.totals.total_minor, key: 'k-' + chk.id }, as);
  return { check: chk, sale: paid.sale, paid };
}

/** Upload a small file to an op (multipart) as the owner. */
export async function upload(api, base, op, params, name, mime, bytes) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(params)) fd.append(k, String(v));
  fd.append('file', new Blob([bytes], { type: mime }), name);
  const token = api.tokens.get('owner@restaurant.test');
  const r = await fetch(base + '/api/ops/' + op.replace('.', '/'), { method: 'POST', headers: { authorization: token, Origin: base }, body: fd });
  const body = await r.json();
  return { status: r.status, body };
}

export const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
