/**
 * A tiny Node client for Restaurant OS operations, used by every builder's tests.
 *
 *   import { client, DEMO } from '<APP>/tools/dev/api.mjs';
 *   const api = client({ port: 3241, app: '<scratch app dir>' });
 *   await api.setup();                                          // first run: business, outlet (MY), owner
 *   await api.op('outlets.list', {}, { as: 'owner' });
 *   await api.op('questions.list', {}, { as: 'agent' });
 *   await api.op('members.invite', { ... }, { as: 'owner', pin: true });   // adds the owner's approval PIN
 *   const reg = await api.device('register');                   // a paired register at the first outlet (cached)
 *   await api.unlock('register', staffId, '4321');              // switch a person in on it
 *   await api.op('app.shell', {}, { as: 'device:register' });   // as the device and the person switched in
 *   const r = await api.call('staff.get', { staff: id }, { as: 'mgr@x.test' });  // { status, body } without throwing
 *
 * `as`: 'owner' | 'agent' | 'anon' | 'device:<kind>' | an email (members sign in through
 * auth.login with the demo password, tokens cached) | { email, password } | { device, session }.
 * GET ops send params as the query string, POST ops as a JSON body; the method
 * comes from tools/operations.catalog.json. Person and device calls carry the
 * app's own Origin (the kit tells the View from a program by it). op() throws
 * on an error answer (err.status, err.code, err.body); call() never throws.
 *
 * CLI: node tools/dev/api.mjs <op> [--param value ...] [--as owner|agent|<email>] [--port 3241] [--app <dir>] [--pin]
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEMO = {
  business: 'Demo Kitchen',
  owner: 'owner@restaurant.test',
  owner_name: 'Aisha Rahman',
  password: 'demo-pass-1',
  pin: '135792',
};

export function client(opts = {}) {
  const port = Number(opts.port ?? process.env.RO_PORT ?? 3241);
  const app = opts.app ?? process.env.RO_APP ?? join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const base = `http://127.0.0.1:${port}`;
  const ownerEmail = opts.owner ?? process.env.RO_OWNER ?? DEMO.owner;
  const password = opts.password ?? DEMO.password;
  const tokens = new Map();
  const devices = new Map();
  let methods = null;

  const methodOf = (name) => {
    if (methods === null) {
      methods = new Map();
      const manifest = JSON.parse(readFileSync(join(app, 'tools', 'operations.catalog.json'), 'utf8'));
      for (const o of manifest.operations) methods.set(o.name, o.executor.method);
    }
    const m = methods.get(name);
    if (m === undefined) throw new Error(`unknown operation ${name} (not in tools/operations.catalog.json)`);
    return m;
  };

  const agentToken = () => readFileSync(join(app, '.agent-token'), 'utf8').trim();

  async function raw(name, params = {}, headers = {}) {
    const method = methodOf(name);
    const path = '/api/ops/' + name.replace('.', '/');
    let url = base + path;
    const init = { method, headers: Object.assign({ accept: 'application/json' }, headers) };
    if (method === 'GET') {
      const qs = new URLSearchParams();
      for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) qs.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
      const s = qs.toString();
      if (s !== '') url += '?' + s;
    } else {
      init.headers['content-type'] = 'application/json';
      init.body = JSON.stringify(params);
    }
    let res = await fetch(url, init);
    // PocketBase rate limits bursts (429): wait and try again, as a person would.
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

  const view = () => ({ Origin: base });

  async function login(email, pw) {
    const r = await raw('auth.login', { email, password: pw ?? password }, view());
    if (r.status !== 200) {
      const err = new Error(`login ${email} failed: ${r.status} ${JSON.stringify(r.body)}`);
      err.status = r.status;
      err.body = r.body;
      throw err;
    }
    tokens.set(email, r.body.token);
    return r.body;
  }

  /** A paired device of a kind at an outlet (default the first), made by the owner and cached by kind. */
  async function device(kind, o = {}) {
    const key = o.key ?? kind;
    if (devices.has(key) && !o.fresh) return devices.get(key);
    const outlets = await op('outlets.list', {}, { as: 'owner' });
    const outlet = o.outlet ?? outlets[0].id;
    const made = await op('devices.add', { outlet, name: o.name ?? 'Test ' + kind + ' ' + Date.now().toString(36), kind, station: o.station }, { as: 'owner' });
    const paired = await op('devices.pair', { code: made.code }, { as: 'anon' });
    const d = { id: paired.device.id, token: paired.device_token, session: '', outlet, kind };
    devices.set(key, d);
    return d;
  }

  /** Switch a staff member in on a cached device (by kind or key) with their PIN. */
  async function unlock(key, staff, pin) {
    const d = devices.get(key);
    if (!d) throw new Error('no device ' + key + '; call device() first');
    const r = await call('devices.unlock', { staff, pin }, { as: { device: d.token } });
    if (r.status === 200) d.session = r.body.session_token;
    return r;
  }

  async function headersFor(as) {
    if (as === undefined || as === 'anon') return view();
    if (as === 'agent') return { 'X-A2App-Token': agentToken(), 'X-A2App-Agent': 'kernel-tests' };
    if (typeof as === 'object' && as.device) return Object.assign(view(), { 'X-RO-Device': as.device }, as.session ? { 'X-RO-Session': as.session } : {});
    if (typeof as === 'string' && as.startsWith('device:')) {
      const d = devices.get(as.slice(7));
      if (!d) throw new Error('no device ' + as + '; call device() first');
      return Object.assign(view(), { 'X-RO-Device': d.token }, d.session ? { 'X-RO-Session': d.session } : {});
    }
    const who = typeof as === 'object' ? as : { email: as === 'owner' ? ownerEmail : as };
    if (!tokens.has(who.email)) await login(who.email, who.password);
    return Object.assign(view(), { authorization: tokens.get(who.email) });
  }

  /** { status, body } of one op; never throws on an error answer. */
  async function call(name, params = {}, o = {}) {
    const p = Object.assign({}, params);
    if (o.pin === true) p.pin = DEMO.pin;
    else if (typeof o.pin === 'string') p.pin = o.pin;
    const r = await raw(name, p, await headersFor(o.as));
    // A member token that went stale (password changed, signed out everywhere): sign in again once.
    const email = typeof o.as === 'object' && o.as !== null ? o.as.email : typeof o.as === 'string' && o.as !== 'agent' && o.as !== 'anon' && !o.as.startsWith('device:') ? (o.as === 'owner' ? ownerEmail : o.as) : '';
    if (r.status === 401 && email && !o.retried && r.body && r.body.code === 'session_required') {
      tokens.delete(email);
      return call(name, params, Object.assign({}, o, { retried: true }));
    }
    return r;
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

  /** First run with demo values (a Malaysian outlet unless o.outlet says otherwise). */
  async function setup(o = {}) {
    const r = await op(
      'setup.complete',
      {
        business_name: o.business ?? DEMO.business,
        service_style: o.service_style ?? 'both',
        outlet: o.outlet ?? { name: 'Bangsar', country: 'MY', region: '14', city: 'Kuala Lumpur' },
        owner: { name: DEMO.owner_name, email: ownerEmail, password },
        pin: DEMO.pin,
      },
      { as: 'anon' },
    );
    tokens.set(ownerEmail, r.token);
    return r;
  }

  return { base, port, app, op, call, raw, login, setup, device, unlock, devices, tokens, setToken: (email, t) => tokens.set(email, t), forget: (email) => tokens.delete(email) };
}

/* ------------------------------------------------------------------- CLI */

if (process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('/tools/dev/api.mjs')) {
  const args = process.argv.slice(2);
  const name = args.shift();
  if (!name) {
    console.error('usage: node tools/dev/api.mjs <op> [--param value ...] [--as owner|agent|<email>] [--port 3241] [--app <dir>] [--pin]');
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
    else if (k === 'pin' && v === 'true') o.pin = true;
    else params[k] = v;
  }
  const api = client({ port, app });
  const r = await api.call(name, params, o);
  console.log(JSON.stringify(r.body, null, 2));
  process.exitCode = r.status >= 400 ? 1 : 0;
}
