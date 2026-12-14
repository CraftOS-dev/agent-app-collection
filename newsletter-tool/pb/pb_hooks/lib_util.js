/// <reference path="../pb_data/types.d.ts" />
/**
 * Op plumbing: one handler shape, typed param readers, errors as JSON, and
 * the live signal the screens listen to.
 *
 * The screens and the agent call the same routes (ops.pb.js), so every rule
 * lives once, here on the server. The agent-app CLI sends params as strings
 * (query string for GET, JSON body for POST); the screens send real JSON types
 * and multipart forms. Every reader accepts both and answers a 400 that names
 * the param and shows a valid example, so a caller fixes the call in one step.
 */

function fail(status, message, extra) {
  const err = new Error(message);
  err.status = status;
  if (extra !== undefined) err.extra = extra;
  return err;
}

/**
 * Run fn(params, app, e) and answer JSON. A successful write (POST) also
 * bumps the live signal so open screens refresh; `opts.quiet` skips it for
 * writes that change nothing anyone watches (the screen's own heartbeat).
 */
function handle(e, fn, opts) {
  try {
    const info = e.requestInfo();
    const params = {};
    const query = info.query || {};
    for (const k of Object.keys(query)) params[k] = query[k];
    const body = info.body || {};
    for (const k of Object.keys(body)) params[k] = body[k];
    if (fromAgent(e)) require(`${__hooks}/lib_app.js`).touchAgent(e.app);
    const out = fn(params, e.app, e);
    if (methodOf(e) === 'POST' && !(opts && opts.quiet)) pulse(e.app, actor(e), clientOf(e));
    return e.json(200, out === undefined ? { ok: true } : out);
  } catch (err) {
    const status = statusOf(err);
    if (status >= 500) console.error('[newsletter] op failed:', err);
    const message = String((err && err.message) || err);
    const out = { status: status, message: message };
    if (err && err.extra !== undefined) out.data = err.extra;
    return e.json(status, out);
  }
}

function methodOf(e) {
  try {
    return String(e.request.method || '').toUpperCase();
  } catch {
    return '';
  }
}

function statusOf(err) {
  if (err && typeof err.status === 'number') return err.status;
  try {
    const s = err && err.value ? err.value.status : undefined;
    if (typeof s === 'number' && s >= 400 && s < 500) return s;
  } catch {
    return 500;
  }
  return 500;
}

/** The agent name the agent-app CLI sends (X-A2App-Agent), or '' from the screens. */
function agentHeader(e) {
  try {
    const h = e.requestInfo().headers || {};
    return String(h['x_a2app_agent'] || '').trim();
  } catch {
    return '';
  }
}

function fromAgent(e) {
  return agentHeader(e) !== '';
}

/** Who made a change: 'agent' (CLI) or 'you' (the person on the screens). */
function actor(e) {
  return e && fromAgent(e) ? 'agent' : 'you';
}

/** The screen instance that made a call (X-NL-Client), so it can ignore its own echo. */
function clientOf(e) {
  try {
    const h = e.requestInfo().headers || {};
    return String(h['x_nl_client'] || '').slice(0, 40);
  } catch {
    return '';
  }
}

/* ------------------------------------------------------------ live signal */

/**
 * Open screens subscribe to the one `live` row and reload what they show when
 * it changes. It carries no data (the collection is readable by anyone who can
 * reach the app), only who changed something and when.
 */
function pulse(app, by, client) {
  try {
    let rec = null;
    try {
      rec = app.findRecordById('live', 'livesignal00001');
    } catch {
      rec = new Record(app.findCollectionByNameOrId('live'));
      rec.set('id', 'livesignal00001');
    }
    rec.set('by', by || 'app');
    rec.set('client', client || '');
    rec.set('at', Date.now());
    app.save(rec);
  } catch (err) {
    console.error('[newsletter] live signal failed:', err);
  }
}

/* ---------------------------------------------------------------- params */

function has(p, name) {
  return p[name] !== undefined && p[name] !== null;
}

/** Multipart form values arrive as one-element lists; unwrap them. */
function scalar(v) {
  if (Array.isArray(v) && v.length === 1) return v[0];
  return v;
}

function str(p, name, dflt) {
  if (!has(p, name)) return dflt;
  const v = scalar(p[name]);
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (typeof v !== 'string') throw fail(400, name + ' must be text');
  return v.trim();
}

/** Text kept exactly as given (bodies, HTML), only checked for type and length. */
function raw(p, name, dflt, max) {
  if (!has(p, name)) return dflt;
  const v = scalar(p[name]);
  if (typeof v !== 'string') throw fail(400, name + ' must be text');
  if (max && v.length > max) throw fail(400, name + ' is too long (at most ' + max + ' characters)');
  return v;
}

function req(p, name, example) {
  const v = str(p, name, '');
  if (v === '') throw fail(400, name + ' is required' + (example ? ', e.g. --' + name + ' ' + example : ''));
  return v;
}

function bool(p, name, dflt) {
  if (!has(p, name)) return dflt;
  const v = scalar(p[name]);
  if (v === '') return dflt;
  const s = typeof v === 'string' ? v.trim().toLowerCase() : v;
  if (s === true || s === 'true' || s === '1' || s === 'yes' || s === 'on') return true;
  if (s === false || s === 'false' || s === '0' || s === 'no' || s === 'off') return false;
  throw fail(400, name + ' must be true or false');
}

function int(p, name, dflt, min, max) {
  if (!has(p, name) || scalar(p[name]) === '') return dflt;
  const r = scalar(p[name]);
  const n = typeof r === 'number' ? r : Number(String(r).trim());
  if (!Number.isInteger(n) || n < min || n > max) {
    throw fail(400, name + ' must be a whole number from ' + min + ' to ' + max);
  }
  return n;
}

function oneOf(p, name, values, dflt) {
  const v = str(p, name, '');
  if (v === '') return dflt;
  if (values.indexOf(v) < 0) throw fail(400, name + ' must be one of: ' + values.join(', '));
  return v;
}

/** A JSON value: a real object/array, or (from the CLI) a JSON string. */
function json(p, name, example) {
  if (!has(p, name)) return undefined;
  let v = p[name];
  if (Array.isArray(v) && v.length === 1 && typeof v[0] === 'string' && /^\s*[[{]/.test(v[0])) v = v[0];
  if (typeof v === 'string') {
    if (v.trim() === '') return undefined;
    try {
      v = JSON.parse(v);
    } catch {
      throw fail(400, name + ' must be JSON' + (example ? ", e.g. --" + name + " '" + example + "'" : ''));
    }
  }
  return v;
}

function obj(p, name, example) {
  const v = json(p, name, example);
  if (v === undefined) return undefined;
  if (v === null || typeof v !== 'object' || Array.isArray(v)) throw fail(400, name + ' must be a JSON object' + (example ? ", e.g. '" + example + "'" : ''));
  return v;
}

function list(p, name, example) {
  const v = json(p, name, example);
  if (v === undefined) return undefined;
  if (!Array.isArray(v)) throw fail(400, name + ' must be a JSON list' + (example ? ", e.g. '" + example + "'" : ''));
  return v;
}

/**
 * A list of short strings given as a JSON list, or as comma-separated text
 * ("vip, beta"), which is how people and the CLI write tags.
 */
function words(p, name) {
  if (!has(p, name)) return undefined;
  let v = scalar(p[name]);
  if (typeof v === 'string') {
    const t = v.trim();
    if (t === '') return [];
    if (t.charAt(0) === '[') {
      try {
        v = JSON.parse(t);
      } catch {
        throw fail(400, name + ' must be a JSON list or comma-separated words');
      }
    } else {
      v = t.split(',');
    }
  }
  if (!Array.isArray(v)) throw fail(400, name + ' must be a JSON list or comma-separated words');
  const out = [];
  for (const x of v) {
    const s = squash(String(x == null ? '' : x)).slice(0, 60);
    if (s !== '' && out.indexOf(s) < 0) out.push(s);
  }
  return out;
}

/* --------------------------------------------------------------- records */

/** A JSON field of a record as a value (null when empty). */
function getJson(rec, field) {
  const r = rec.getString(field);
  if (r === '' || r === 'null') return null;
  try {
    return JSON.parse(r);
  } catch {
    return null;
  }
}

function findOne(app, collection, filter, params) {
  const rows = app.findRecordsByFilter(collection, filter, '', 1, 0, params || {});
  return rows.length > 0 ? rows[0] : null;
}

/**
 * A send or subscriber by its token. The token indexes are partial (token != ''),
 * and SQLite uses them only when the query repeats that condition.
 */
function byToken(app, collection, token) {
  if (typeof token !== 'string' || token === '' || (collection !== 'sends' && collection !== 'subscribers')) return null;
  const hit = rows(app, 'SELECT id FROM ' + collection + " WHERE token = {:t} AND token != '' LIMIT 1", { id: '' }, { t: token });
  return hit.length ? byId(app, collection, hit[0].id) : null;
}

function byId(app, collection, id) {
  if (typeof id !== 'string' || id === '') return null;
  try {
    return app.findRecordById(collection, id);
  } catch {
    return null;
  }
}

function must(app, collection, id, what) {
  const rec = byId(app, collection, id);
  if (!rec) throw fail(404, 'No ' + what + ' with id "' + id + '"');
  return rec;
}

/** Rows of a raw SQL query. `shape` maps each column to its type: '' text, 0 int, -0 float. */
function rows(app, sql, shape, bind) {
  const out = arrayOf(new DynamicModel(shape));
  const q = app.db().newQuery(sql);
  if (bind) q.bind(bind);
  q.all(out);
  return out;
}

function count(app, sql, bind) {
  const r = rows(app, sql, { n: 0 }, bind);
  return r.length > 0 ? r[0].n : 0;
}

function squash(s) {
  return String(s || '')
    .split(/\s+/)
    .filter((x) => x !== '')
    .join(' ');
}

function newId() {
  return $security.randomStringWithAlphabet(15, 'abcdefghijklmnopqrstuvwxyz0123456789');
}

/** A long random token for links people click in emails. */
function token() {
  return $security.randomStringWithAlphabet(32, 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789');
}

/* ------------------------------------------------------------------ time */

function now() {
  return new Date().toISOString();
}

/** A time as PocketBase stores dates ("2026-10-30 09:15:00.000Z"), for filters and fields. */
function pbTime(ms) {
  return new Date(ms === undefined ? Date.now() : ms).toISOString().replace('T', ' ');
}

/** Milliseconds of a stored date ('' and bad values are 0). */
function ms(v) {
  const s = String(v || '');
  if (s === '') return 0;
  const t = Date.parse(s.replace(' ', 'T'));
  return isFinite(t) ? t : 0;
}

/** An ISO time for answers ('' stays ''). */
function iso(v) {
  const t = ms(v);
  return t ? new Date(t).toISOString() : '';
}

/** A date-time param: ISO 8601 with a zone, or "now". */
function time(p, name) {
  const v = str(p, name, '');
  if (v === '') return 0;
  if (v === 'now') return Date.now();
  const t = Date.parse(v.replace(' ', 'T'));
  if (!isFinite(t)) throw fail(400, name + ' must be a date and time with its zone, e.g. 2026-12-20T09:00:00+08:00');
  return t;
}

/* ----------------------------------------------------------------- email */

const EMAIL_RE = /^[^\s@<>(),;:"\[\]\\]+@[^\s@<>(),;:"\[\]\\]+\.[^\s@<>(),;:"\[\]\\]{2,}$/;

function isEmail(s) {
  return typeof s === 'string' && s.length <= 254 && EMAIL_RE.test(s);
}

function email(p, name, required) {
  const v = str(p, name, '').toLowerCase();
  if (v === '') {
    if (required) throw fail(400, name + ' is required, e.g. --' + name + ' ada@example.com');
    return '';
  }
  if (!isEmail(v)) throw fail(400, name + ' "' + v + '" is not an email address');
  return v;
}

function plural(n, word, many) {
  return n + ' ' + (n === 1 ? word : many || word + 's');
}

/** A path made absolute against the app's working folder. */
function absPath(p) {
  return $filepath.isAbs(p) ? p : $filepath.join($os.getwd(), p);
}

/** The folder a stored file lives in, and its name (for $os.openInRoot). */
function storedFile(app, rec, field) {
  const name = rec.getString(field);
  if (name === '') return null;
  return { dir: absPath($filepath.join(app.dataDir(), 'storage', rec.baseFilesPath())), name: name };
}

module.exports = {
  byToken: byToken,
  fail: fail,
  handle: handle,
  pulse: pulse,
  agentHeader: agentHeader,
  fromAgent: fromAgent,
  actor: actor,
  has: has,
  str: str,
  raw: raw,
  req: req,
  bool: bool,
  int: int,
  oneOf: oneOf,
  json: json,
  obj: obj,
  list: list,
  words: words,
  getJson: getJson,
  findOne: findOne,
  byId: byId,
  must: must,
  rows: rows,
  count: count,
  squash: squash,
  newId: newId,
  token: token,
  now: now,
  pbTime: pbTime,
  ms: ms,
  iso: iso,
  time: time,
  isEmail: isEmail,
  email: email,
  plural: plural,
  absPath: absPath,
  storedFile: storedFile,
};
