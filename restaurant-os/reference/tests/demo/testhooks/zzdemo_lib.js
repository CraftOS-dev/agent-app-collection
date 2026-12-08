/// <reference path="../pb_data/types.d.ts" />
/**
 * SCRATCH ONLY (demo seed). Never shipped, never copied into APP's pb_hooks.
 * Rewritten 2026-12-03 from reference/notes/demo.md after the original was
 * lost with the old scratch folder.
 *
 *   GET  /api/zzdemo/ping
 *   POST /api/zzdemo/cron   {on}     start or stop PocketBase's cron ticker
 *   POST /api/zzdemo/replay {calls}  run operations through lib_ops.run, each
 *        with this runtime's clock at the call's `at` (ms); the created and
 *        updated stamps PocketBase writes at the real time are moved to it
 *        (record hooks in zzdemo_clock.pb.js, plus the raw stock writes here).
 *
 * Every route answers only to the app's .agent-token in X-ZZ-Demo.
 */
const G = globalThis;
if (G.__zdReal === undefined) {
  const Real = Date;
  G.__zdReal = Real;
  G.__zdOff = 0;
  const Fake = function () {
    const a = Array.prototype.slice.call(arguments);
    if (!(this instanceof Fake)) return new Real(Real.now() + G.__zdOff).toString();
    if (a.length === 0) return new Real(Real.now() + G.__zdOff);
    if (a.length === 1) return new Real(a[0]);
    return new (Function.prototype.bind.apply(Real, [null].concat(a)))();
  };
  Fake.prototype = Real.prototype;
  Fake.now = function () {
    return Real.now() + G.__zdOff;
  };
  Fake.UTC = Real.UTC;
  Fake.parse = Real.parse;
  G.Date = Fake;
}
const Real = G.__zdReal;

/** PocketBase's stored date form: 2026-11-28 12:41:00.123Z */
function pbStamp(ms) {
  return new Real(ms).toISOString().replace('T', ' ');
}

function token() {
  try {
    return toString($os.readFile($filepath.join(__hooks, '..', '..', '.agent-token'))).trim();
  } catch {
    return '';
  }
}

function allowed(e) {
  const tok = token();
  const got = String(e.request.header.get('X-ZZ-Demo') || '').trim();
  return tok !== '' && got !== '' && $security.equal(got, tok);
}

function refuse(e) {
  return e.json(403, { message: 'scratch demo helper: X-ZZ-Demo must carry the app agent token' });
}

function ping(e) {
  if (!allowed(e)) return refuse(e);
  return e.json(200, { ok: true, helper: 'zzdemo', real: new Real(Real.now()).toISOString() });
}

function cron(e) {
  if (!allowed(e)) return refuse(e);
  const body = e.requestInfo().body || {};
  const c = $app.cron();
  if (body.on === true) c.start();
  else c.stop();
  return e.json(200, { ok: true, jobs: c.total(), started: c.hasStarted() });
}

/** A value at a dotted path ("check.id", "lines.0.id"). */
function atPath(obj, path) {
  let v = obj;
  for (const k of String(path).split('.')) {
    if (v === null || v === undefined) return undefined;
    v = v[k];
  }
  return v;
}

/** "@i.path", "@i.path|ceil:N" and "@i.path|add:N" name an earlier answer of the batch. */
function resolve(v, answers) {
  if (typeof v === 'string' && v.charAt(0) === '@') {
    const m = /^@(\d+)\.([^|]+)(?:\|(ceil|add):(-?\d+))?$/.exec(v);
    if (m === null) return v;
    let x = answers[Number(m[1])] ? atPath(answers[Number(m[1])], m[2]) : undefined;
    if (m[3] === 'ceil' && typeof x === 'number') x = Math.ceil(x / Number(m[4])) * Number(m[4]);
    if (m[3] === 'add' && typeof x === 'number') x += Number(m[4]);
    return x;
  }
  if (Array.isArray(v)) return v.map((x) => resolve(x, answers));
  if (v !== null && typeof v === 'object') {
    const out = {};
    for (const k of Object.keys(v)) out[k] = resolve(v[k], answers);
    return out;
  }
  return v;
}

/** The request event an operation sees: the caller `as`, the params as a JSON body, the answer kept. */
function fakeEvent(e, as, params, tok) {
  const headers = {};
  let auth = null;
  if (as === 'agent') {
    headers['x-a2app-token'] = tok;
    headers['x-a2app-agent'] = 'demo-seed';
  } else if (as !== null && typeof as === 'object') {
    if (as.member) {
      try {
        auth = e.app.findRecordById('members', String(as.member));
      } catch {
        auth = null;
      }
    }
    if (as.device) headers['x-ro-device'] = String(as.device);
    if (as.session) headers['x-ro-session'] = String(as.session);
  }
  const real = e.request;
  const out = { s: 200, b: null };
  const respHeader = { set: function () {}, add: function () {}, get: function () { return ''; }, del: function () {} };
  const fe = {
    app: e.app,
    auth: auth,
    request: {
      header: { get: (name) => headers[String(name).toLowerCase()] || '' },
      host: real.host,
      method: 'POST',
      url: real.url,
      remoteAddr: real.remoteAddr,
      pathValue: () => '',
    },
    response: { header: () => respHeader },
    requestInfo: () => ({ query: {}, body: params, headers: headers, auth: auth, method: 'POST' }),
    realIP: () => '127.0.0.1',
    json: (status, body) => {
      out.s = status;
      out.b = body;
    },
    string: (status, body) => {
      out.s = status;
      out.b = { text: String(body).slice(0, 2000) };
    },
    stream: (status) => {
      out.s = status;
      out.b = { streamed: true };
    },
    blob: (status) => {
      out.s = status;
      out.b = { blob: true };
    },
    noContent: (status) => {
      out.s = status;
      out.b = {};
    },
    next: () => {},
  };
  return { e: fe, out: out };
}

/** Rows written by raw SQL at Go's real time during one call, moved to the call's moment. */
function restampRaw(real0, stamp) {
  const db = $app.db();
  db.newQuery('UPDATE [[stock_moves]] SET [[created]] = {:t}, [[updated]] = {:t} WHERE [[created]] >= {:r}').bind({ t: stamp, r: real0 }).execute();
  db.newQuery('UPDATE [[stock_levels]] SET [[updated]] = {:t} WHERE [[updated]] >= {:r}').bind({ t: stamp, r: real0 }).execute();
}

function replay(e) {
  if (!allowed(e)) return refuse(e);
  const body = e.requestInfo().body || {};
  const calls = Array.isArray(body.calls) ? body.calls : [];
  const tok = token();
  const ops = require(`${__hooks}/lib_ops.js`);
  const store = $app.store();
  const answers = [];
  const results = [];
  let restampMs = 0;
  // Every real-time stamp of this request is at or after this one (all replayed moments are earlier).
  store.set('zd_real0', pbStamp(Real.now()));
  try {
    for (const c of calls) {
      const at = typeof c.at === 'number' ? c.at : null;
      const params = resolve(c.params || {}, answers);
      const as = resolve(c.as === undefined ? null : c.as, answers);
      const callReal0 = pbStamp(Real.now());
      const t0 = Real.now();
      G.__zdOff = at === null ? 0 : at - Real.now();
      if (at !== null) store.set('zd_stamp', pbStamp(at));
      else store.remove('zd_stamp');
      let r;
      try {
        const f = fakeEvent(e, as, params, tok);
        ops.run(f.e, String(c.op));
        r = f.out;
      } catch (err) {
        r = { s: 500, b: { message: String((err && err.message) || err) } };
      } finally {
        G.__zdOff = 0;
      }
      const t = Real.now() - t0;
      if (at !== null) {
        const r0 = Real.now();
        try {
          restampRaw(callReal0, pbStamp(at));
        } catch (err) {
          console.error('[zzdemo] restamp of raw rows failed:', err);
        }
        restampMs += Real.now() - r0;
      }
      store.remove('zd_stamp');
      answers.push(r.s < 400 ? r.b : null);
      let keep = null;
      if (r.s >= 400 || c.full === true) keep = r.b;
      else if (Array.isArray(c.pick)) {
        keep = {};
        for (const p of c.pick) keep[p] = atPath(r.b, p);
      }
      results.push({ s: r.s, b: keep, t: t });
    }
  } finally {
    G.__zdOff = 0;
    store.remove('zd_stamp');
    store.remove('zd_real0');
  }
  return e.json(200, { results: results, restamp_ms: restampMs });
}

module.exports = { ping: ping, cron: cron, replay: replay };
