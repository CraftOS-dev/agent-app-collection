/**
 * A tiny Node client for Outreach OS operations, used by every builder's
 * tests and the dev tools (Venture OS tools/dev/api.mjs, one user, no sign-in).
 *
 *   import { client } from '<APP>/tools/dev/api.mjs';
 *   const api = client({ port: 3201, app: '<scratch app dir>' });
 *   await api.op('app.home', {});                           // as you (the page's session cookie)
 *   await api.op('people.research-save', {...}, { as: 'agent' });   // X-A2App-Token from <app>/.agent-token
 *   const r = await api.call('outreach.start', { outreach: id }, { as: 'agent' });  // { status, body } without throwing
 *
 * GET ops send params as the query string, POST ops as a JSON body; the
 * method comes from the app's operations.json. Objects and lists are sent
 * as JSON strings, as the CLI does. op() throws on an error answer
 * (err.status, err.code, err.body); call() never throws.
 *
 * CLI: node tools/dev/api.mjs <op> [--param value ...] [--as you|agent] [--port 3201] [--app <dir>]
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export function client(opts = {}) {
  const port = Number(opts.port ?? process.env.OO_PORT ?? 3201);
  const app = opts.app ?? process.env.OO_APP ?? join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const base = `http://127.0.0.1:${port}`;
  let methods = null;
  let cookie = null;

  /** The page's session cookie, as a browser gets it when it loads the app (writes need it, or the token). */
  const sessionCookie = async () => {
    if (cookie !== null) return cookie;
    const res = await fetch(base + '/', { redirect: 'manual' });
    await res.text();
    const set = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [res.headers.get('set-cookie') || ''];
    cookie = set
      .map((c) => String(c).split(';')[0])
      .filter((c) => c.startsWith('a2app_s_'))
      .join('; ');
    return cookie;
  };

  const methodOf = (name) => {
    if (methods === null) {
      methods = new Map();
      const manifest = JSON.parse(readFileSync(join(app, 'operations.json'), 'utf8'));
      for (const o of manifest.operations) methods.set(o.name, o.executor.method);
    }
    const m = methods.get(name);
    if (m === undefined) throw new Error(`unknown operation ${name} (not in ${join(app, 'operations.json')})`);
    return m;
  };

  const agentToken = () => readFileSync(join(app, '.agent-token'), 'utf8').trim();

  async function raw(name, params = {}, headers = {}) {
    const method = methodOf(name);
    const path = '/api/ops/' + name.replace('.', '/');
    let url = base + path;
    const c = await sessionCookie();
    const init = { method, headers: Object.assign({ accept: 'application/json' }, c !== '' ? { cookie: c } : {}, headers) };
    const flat = {};
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) flat[k] = typeof v === 'object' ? JSON.stringify(v) : v;
    if (method === 'GET') {
      const qs = new URLSearchParams();
      for (const [k, v] of Object.entries(flat)) qs.set(k, String(v));
      const s = qs.toString();
      if (s !== '') url += '?' + s;
    } else {
      init.headers['content-type'] = 'application/json';
      init.body = JSON.stringify(flat);
    }
    let res = await fetch(url, init);
    for (let i = 0; i < 20 && res.status === 429; i++) {
      await res.text();
      await new Promise((r) => setTimeout(r, 500 + i * 250));
      res = await fetch(url, init);
    }
    const text = await res.text();
    let body;
    try {
      body = text === '' ? null : JSON.parse(text);
    } catch {
      body = text;
    }
    return { status: res.status, body, headers: res.headers };
  }

  /** { status, body } of one op; never throws on an error answer. as: 'you' (default) | 'agent' | 'anon' (no cookie, no token). */
  async function call(name, params = {}, o = {}) {
    if (o.as === 'anon') {
      const saved = cookie;
      cookie = '';
      try {
        return await raw(name, params, {});
      } finally {
        cookie = saved;
      }
    }
    return raw(name, params, o.as === 'agent' ? { 'X-A2App-Token': agentToken() } : {});
  }

  /** The answer body of one op; throws an Error with status, code and body on an error answer. */
  async function op(name, params = {}, o = {}) {
    const r = await call(name, params, o);
    if (r.status >= 400) {
      const err = new Error(`${name} -> ${r.status} ${r.body && r.body.code ? r.body.code + ': ' : ''}${r.body && r.body.message ? r.body.message : JSON.stringify(r.body)}`);
      err.status = r.status;
      err.code = r.body && r.body.code;
      err.body = r.body;
      throw err;
    }
    return r.body;
  }

  return { base, port, app, op, call, raw };
}

/* ------------------------------------------------------------------- CLI */

if (process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('/tools/dev/api.mjs')) {
  const args = process.argv.slice(2);
  const name = args.shift();
  if (!name) {
    console.error('usage: node tools/dev/api.mjs <op> [--param value ...] [--as you|agent] [--port 3201] [--app <dir>]');
    process.exit(2);
  }
  const params = {};
  const o = {};
  let port;
  let app;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (!a.startsWith('--')) continue;
    const k = a.slice(2);
    const v = args[i + 1] !== undefined && !args[i + 1].startsWith('--') ? args[++i] : 'true';
    if (k === 'as') o.as = v;
    else if (k === 'port') port = Number(v);
    else if (k === 'app') app = v;
    else params[k] = v;
  }
  const api = client({ port, app });
  const r = await api.call(name, params, o);
  console.log(JSON.stringify(r.body, null, 2));
  process.exitCode = r.status >= 400 ? 1 : 0;
}
