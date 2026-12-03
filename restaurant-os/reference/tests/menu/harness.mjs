/**
 * Menu test harness: the API client on the menu scratch server (port 3243),
 * a pass/fail counter and multipart upload.
 *   node tests/<file>.mjs [app dir] [port]
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
export const APP = process.argv[2] || join(here, '..', 'app');
export const PORT = Number(process.argv[3] || 3243);
const { client, DEMO } = await import('file:///' + join(APP, 'tools', 'dev', 'api.mjs').replace(/\\/g, '/'));
export { DEMO };
export const api = client({ port: PORT, app: APP });

let pass = 0;
let fail = 0;
const failures = [];
export function t(name, ok, detail) {
  if (ok) pass++;
  else {
    fail++;
    failures.push(name);
    console.log('FAIL ' + name + (detail !== undefined ? ' :: ' + JSON.stringify(detail).slice(0, 600) : ''));
  }
}
export function done(label) {
  console.log(`${label}: ${pass}/${pass + fail} passed` + (fail > 0 ? ' FAILED: ' + failures.join('; ') : ''));
  process.exitCode = fail > 0 ? 1 : 0;
}

/** Multipart POST of one op with a file. as: 'owner' | 'agent' | an email. */
export async function upload(op, fields, file, as = 'owner') {
  const headers = { Origin: api.base };
  if (as === 'agent') headers['X-A2App-Token'] = readFileSync(join(APP, '.agent-token'), 'utf8').trim();
  else {
    const email = as === 'owner' ? DEMO.owner : as;
    if (!api.tokens.has(email)) await api.login(email);
    headers.authorization = api.tokens.get(email);
  }
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields || {})) fd.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  if (file) fd.append(file.field, new Blob([file.content], { type: file.type }), file.name);
  const res = await fetch(api.base + '/api/ops/' + op.replace('.', '/'), { method: 'POST', headers, body: fd });
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { status: res.status, body };
}

/** The menu read ops from the generated catalog. */
export function menuReads() {
  const cat = JSON.parse(readFileSync(join(APP, 'tools', 'operations.catalog.json'), 'utf8'));
  const groups = ['menu', 'items', 'categories', 'modifiers', 'menus', 'price-windows', 'stations', 'courses', 'eighty-six', 'menu-imports'];
  return cat.operations.filter((o) => o.executor.method === 'GET' && groups.includes(o.name.split('.')[0])).map((o) => o.name);
}
