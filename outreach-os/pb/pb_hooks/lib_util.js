/// <reference path="../pb_data/types.d.ts" />
/**
 * Plumbing shared by every operation (Venture OS lib_util, trimmed): errors
 * with machine codes, typed parameter readers, time in the user's zone,
 * record helpers, raw SQL and CSV.
 *
 * The agent-app CLI sends every param as a STRING (query string for GET,
 * JSON body for POST); the UI sends real JSON types and multipart forms.
 * Every reader accepts both and answers a 400 that names the param, so the
 * caller fixes the call in one step.
 *
 * Time: lib_clock.now() is "now"; zones and business days live in
 * lib_eng_days. Local days are in settings.timezone (UTC until it is set).
 */

/* ------------------------------------------------------------- errors */

/** An error the dispatcher answers with: HTTP status, a message for people, a machine `code`, optional data. */
function fail(status, message, code, extra) {
  const err = new Error(message);
  err.status = status;
  err.code = code || (status === 400 ? 'invalid' : status === 404 ? 'not_found' : status === 403 ? 'not_permitted' : status === 409 ? 'conflict' : 'error');
  if (extra !== undefined) err.extra = extra;
  return err;
}

/** The HTTP status for an error: ours, or a PocketBase API error raised in a hook. */
function statusOf(err) {
  if (err && typeof err.status === 'number') return err.status;
  try {
    const v = err && err.value ? err.value : undefined;
    const s = v !== undefined ? v.status : undefined;
    if (typeof s === 'number' && s >= 400 && s < 500) return s;
    if (v !== undefined && typeof v.filter === 'function' && typeof v.marshalJSON === 'function') return 400;
  } catch {
    return 500;
  }
  const msg = String((err && err.message) || err || '');
  if (msg.indexOf('UNIQUE constraint failed') >= 0) return 409;
  return 500;
}

/** The allowed name closest to a mistyped one ("" when none is close). */
function nearest(name, allowed) {
  const n = String(name).toLowerCase();
  let best = '';
  let bestD = 3;
  for (const a of allowed) {
    const x = String(a).toLowerCase();
    if (n.length >= 3 && (x.indexOf(n) >= 0 || n.indexOf(x) >= 0)) return a;
    const d = editDistance(n, x);
    if (d < bestD) {
      bestD = d;
      best = a;
    }
  }
  return best;
}

function editDistance(a, b) {
  const row = [];
  for (let j = 0; j <= b.length; j++) row.push(j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const c = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1));
      prev = c;
    }
  }
  return row[b.length];
}

/** Refuse unknown keys in one item of a JSON list, naming the closest allowed key. */
function keysOnly(raw, allowed, where) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) throw fail(400, where + ' must be an object with: ' + allowed.join(', ') + '.', 'invalid_param');
  for (const k of Object.keys(raw)) {
    if (allowed.indexOf(k) >= 0) continue;
    const near = nearest(k, allowed);
    throw fail(400, where + ': unknown key "' + k + '"' + (near !== '' ? ' (did you mean ' + near + '?)' : '') + '. It takes: ' + allowed.join(', ') + '.', 'unknown_key', { key: k });
  }
}

/* ------------------------------------------------------------- params */

function has(p, name) {
  return p !== null && p !== undefined && p[name] !== undefined && p[name] !== null;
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
  if (typeof v !== 'string') throw fail(400, name + ' must be text', 'invalid_param', { param: name });
  return v.trim();
}

/** Text with a maximum length (longer is refused, not cut). */
function text(p, name, max, dflt) {
  const v = str(p, name, dflt);
  if (v === undefined) return v;
  if (v.length > max) throw fail(400, name + ' is too long (at most ' + max + ' characters)', 'invalid_param', { param: name });
  return v;
}

function req(p, name, example) {
  const v = str(p, name, '');
  if (v === '') throw fail(400, name + ' is required' + (example ? ', e.g. --' + name + ' ' + example : ''), 'missing_param', { param: name });
  return v;
}

function bool(p, name, dflt) {
  if (!has(p, name)) return dflt;
  const v = scalar(p[name]);
  if (v === '') return dflt;
  const s = typeof v === 'string' ? v.trim().toLowerCase() : v;
  if (s === true || s === 'true' || s === '1' || s === 'yes') return true;
  if (s === false || s === 'false' || s === '0' || s === 'no') return false;
  throw fail(400, name + ' must be true or false', 'invalid_param', { param: name });
}

/** A number param (null when absent). opts: min, max, whole. */
function num(p, name, opts) {
  const o = opts || {};
  if (!has(p, name) || scalar(p[name]) === '') return o.dflt === undefined ? null : o.dflt;
  const raw = scalar(p[name]);
  const n = typeof raw === 'number' ? raw : Number(String(raw).trim());
  if (!Number.isFinite(n)) throw fail(400, name + ' must be a number', 'invalid_param', { param: name });
  if (o.whole && !Number.isInteger(n)) throw fail(400, name + ' must be a whole number', 'invalid_param', { param: name });
  if (o.min !== undefined && n < o.min) throw fail(400, name + ' must be at least ' + o.min, 'invalid_param', { param: name });
  if (o.max !== undefined && n > o.max) throw fail(400, name + ' must be at most ' + o.max, 'invalid_param', { param: name });
  return n;
}

function int(p, name, dflt, min, max) {
  const v = num(p, name, { whole: true, min: min, max: max });
  return v === null ? dflt : v;
}

function oneOf(p, name, values, dflt) {
  const v = str(p, name, '');
  if (v === '') return dflt;
  if (values.indexOf(v) < 0) throw fail(400, name + ' must be one of: ' + values.join(', '), 'invalid_param', { param: name });
  return v;
}

/** A list: a real array, or (from the CLI) a JSON array string. undefined when absent. */
function list(p, name) {
  if (!has(p, name)) return undefined;
  let v = p[name];
  if (Array.isArray(v) && v.length === 1 && typeof v[0] === 'string' && (v[0].trim() === '' || v[0].trim().charAt(0) === '[')) v = v[0];
  if (typeof v === 'string') {
    if (v.trim() === '') return [];
    try {
      v = JSON.parse(v);
    } catch (err) {
      throw fail(400, name + ' is not valid JSON (' + jsonError(err) + '): give a JSON list, e.g. ["a","b"].', 'invalid_param', { param: name });
    }
  }
  if (!Array.isArray(v)) throw fail(400, name + ' must be a list', 'invalid_param', { param: name });
  return v;
}

/** What JSON.parse said, in a few words. */
function jsonError(err) {
  return clip(String((err && err.message) || err).replace(/^SyntaxError:\s*/, ''), 120);
}

/**
 * File paths: a JSON list, or plain text (one path, or one a line). A
 * Windows path inside JSON needs its backslashes doubled: the error says
 * so, and plain text needs nothing.
 */
function paths(p, name) {
  if (!has(p, name)) return undefined;
  let v = p[name];
  if (Array.isArray(v) && v.length === 1 && typeof v[0] === 'string') v = v[0];
  if (typeof v === 'string') {
    const t = v.trim();
    if (t === '') return [];
    if (t.charAt(0) !== '[') return t.split(/\r?\n/).map((x) => x.trim()).filter((x) => x !== '');
    try {
      v = JSON.parse(t);
    } catch (err) {
      throw fail(400, name + ' is not valid JSON (' + jsonError(err) + '). In JSON a backslash is written twice (C:\\\\Users\\\\...); forward slashes work too, or give one path as plain text without brackets.', 'invalid_param', { param: name });
    }
  }
  if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) throw fail(400, name + ' is a list of file paths (a JSON list of strings, or one path as plain text).', 'invalid_param', { param: name });
  return v;
}

/**
 * A "since" param: 7d (days), 24h (hours) or a day YYYY-MM-DD (from its
 * start in the user's zone). Answers the time in ms, or null when absent.
 */
function since(app, p, name) {
  const v = str(p, name, '');
  if (v === '') return null;
  const m = /^(\d{1,4})\s*([dh])$/i.exec(v);
  if (m) return nowMs() - Number(m[1]) * (m[2].toLowerCase() === 'd' ? 86400000 : 3600000);
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return dayStartMs(app, v);
  throw fail(400, name + ' is a number of days or hours (7d, 24h) or a day (YYYY-MM-DD).', 'invalid_param', { param: name });
}

/** An object: a real object, or (from the CLI) a JSON object string. undefined when absent. */
function obj(p, name) {
  if (!has(p, name)) return undefined;
  let v = scalar(p[name]);
  if (typeof v === 'string') {
    if (v.trim() === '') return {};
    try {
      v = JSON.parse(v);
    } catch (err) {
      throw fail(400, name + ' is not valid JSON (' + jsonError(err) + '): give a JSON object.', 'invalid_param', { param: name });
    }
  }
  if (v === null || typeof v !== 'object' || Array.isArray(v)) throw fail(400, name + ' must be a JSON object', 'invalid_param', { param: name });
  return v;
}


/** Record ids: a JSON list or comma-separated text (undefined when absent); at most `max`. */
function ids(p, name, max) {
  if (!has(p, name)) return undefined;
  let v = p[name];
  if (Array.isArray(v) && v.length === 1 && typeof v[0] === 'string') v = v[0];
  if (typeof v === 'string') {
    const t = v.trim();
    if (t.charAt(0) === '[') v = list(p, name);
    else v = t === '' ? [] : t.split(',');
  }
  if (!Array.isArray(v)) throw fail(400, name + ' is a list of ids (a JSON list or comma-separated).', 'invalid_param', { param: name });
  const out = [];
  for (const x of v) {
    const id = String(x === null || x === undefined ? '' : x).trim();
    if (id !== '' && out.indexOf(id) < 0) out.push(id);
  }
  if (max && out.length > max) throw fail(400, name + ' takes at most ' + max + ' ids (got ' + out.length + ').', 'invalid_param', { param: name });
  return out;
}
/** Scroll cursor: an offset written as text ('' = the start). */
function cursor(p) {
  const c = str(p, 'cursor', '');
  if (c === '') return 0;
  const n = Number(c);
  if (!Number.isInteger(n) || n < 0) throw fail(400, 'cursor is the next_cursor of the previous page.', 'invalid_param', { param: 'cursor' });
  return n;
}

/* --------------------------------------------------------------- time */

let _clock = null;
function clock() {
  if (_clock === null) _clock = require(`${__hooks}/lib_clock.js`);
  return _clock;
}

let _days = null;
function DAYS() {
  if (_days === null) _days = require(`${__hooks}/lib_eng_days.js`);
  return _days;
}

/** Now in milliseconds (lib_clock). */
function nowMs() {
  return clock().now();
}

/** Now as ISO text. */
function nowIso() {
  return new Date(nowMs()).toISOString();
}

/** An instant as PocketBase stores dates ('YYYY-MM-DD HH:MM:SS.sssZ'), for SQL comparisons. */
function dbTime(ms) {
  return new Date(ms).toISOString().replace('T', ' ');
}

/** A stored date (ISO or PocketBase text) -> ms (NaN when empty). */
function msOf(v) {
  const s = String(v === undefined || v === null ? '' : v).trim();
  if (s === '') return NaN;
  return Date.parse(s.replace(' ', 'T'));
}

/** A stored date as ISO text ('' when empty). */
function iso(v) {
  const t = msOf(v);
  return Number.isFinite(t) ? new Date(t).toISOString() : '';
}

function pad(n) {
  return n < 10 ? '0' + n : String(n);
}

function isTime(v) {
  return typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
}

let _zone = null;
let _zoneAt = 0;

/** settings.timezone ('' until setup.init or Settings set it). Cached for ten seconds per runtime. */
function zoneSet(app) {
  if (_zone !== null && Date.now() - _zoneAt < 10000) return _zone;
  let z = '';
  try {
    const r = one(app, 'SELECT timezone FROM settings ORDER BY created LIMIT 1', { timezone: '' });
    if (r !== null && DAYS().isZone(r.timezone)) z = r.timezone;
  } catch {
    z = '';
  }
  _zone = z;
  _zoneAt = Date.now();
  return z;
}

/** The zone days are counted in: settings.timezone, or UTC before it is set. */
function zoneOf(app) {
  return zoneSet(app) || 'UTC';
}

/** Forget the cached zone (settings writes call it). */
function zoneReset() {
  _zone = null;
}

/** Today 'YYYY-MM-DD' in the user's zone. */
function today(app) {
  return DAYS().localAt(zoneOf(app), nowMs()).day;
}

/** The user's local day of an instant (ISO text or ms). */
function dayOf(app, at) {
  const ms = typeof at === 'number' ? at : msOf(at);
  if (!Number.isFinite(ms)) return '';
  return DAYS().localAt(zoneOf(app), ms).day;
}

/** The UTC ms where a user-local day starts. */
function dayStartMs(app, day) {
  return DAYS().utcOf(zoneOf(app), day, '00:00');
}

const CRON_RANGES = [
  [0, 59],
  [0, 23],
  [1, 31],
  [1, 12],
  [0, 7],
];
let _cronCache = {};

/** A five-field cron expression as five lookup tables (null when not five fields). */
function cronParse(expr) {
  const key = String(expr || '').trim();
  if (_cronCache[key] !== undefined) return _cronCache[key];
  const parts = key.split(/\s+/);
  if (parts.length !== 5) {
    _cronCache[key] = null;
    return null;
  }
  const out = parts.map((f, i) => {
    const r = CRON_RANGES[i];
    const ok = {};
    for (const item of f.split(',')) {
      const st = item.split('/');
      const step = st.length > 1 ? Number(st[1]) : 1;
      let lo = r[0];
      let hi = r[1];
      if (st[0] !== '*') {
        const ab = st[0].split('-');
        lo = Number(ab[0]);
        hi = ab.length > 1 ? Number(ab[1]) : st.length > 1 ? r[1] : lo;
      }
      if (!Number.isFinite(lo) || !Number.isFinite(hi) || !(step > 0)) continue;
      for (let x = lo; x <= hi; x += step) ok[i === 4 && x === 7 ? 0 : x] = true;
    }
    return ok;
  });
  _cronCache[key] = out;
  return out;
}

/** Does a parsed expression match the wall time of a Date read in UTC fields? */
function cronHit(parsed, d) {
  if (parsed === null) return false;
  return parsed[0][d.getUTCMinutes()] === true && parsed[1][d.getUTCHours()] === true && parsed[2][d.getUTCDate()] === true && parsed[3][d.getUTCMonth() + 1] === true && parsed[4][d.getUTCDay()] === true;
}

/* ------------------------------------------------------------ records */

let _m = {};
/** A library, loaded once per runtime (require costs about 2 ms a call). */
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}

function findOne(app, collection, filter, params) {
  const r = app.findRecordsByFilter(collection, filter, '', 1, 0, params || {});
  return r.length > 0 ? r[0] : null;
}

function findMany(app, collection, filter, sort, limit, params) {
  const r = app.findRecordsByFilter(collection, filter || '1=1', sort || '', limit || 0, 0, params || {});
  const out = [];
  for (let i = 0; i < r.length; i++) out.push(r[i]);
  return out;
}

function byId(app, collection, id) {
  if (typeof id !== 'string' || id === '') return null;
  try {
    return app.findRecordById(collection, id);
  } catch {
    return null;
  }
}

function newRecord(app, collection) {
  return new Record(app.findCollectionByNameOrId(collection));
}

/** Rows of a raw SQL query. `shape` maps each column to its type: '' text, 0 int, -0 float, false bool. */
function rows(app, sql, shape, bind) {
  const out = arrayOf(new DynamicModel(shape));
  const q = app.db().newQuery(sql);
  if (bind) q.bind(bind);
  q.all(out);
  const copy = [];
  for (let i = 0; i < out.length; i++) copy.push(out[i]);
  return copy;
}

function one(app, sql, shape, bind) {
  const r = rows(app, sql, shape, bind);
  return r.length > 0 ? r[0] : null;
}

function exec(app, sql, bind) {
  const q = app.db().newQuery(sql);
  if (bind) q.bind(bind);
  return q.execute();
}

/** COUNT(*) of a query written as "SELECT COUNT(*) AS n FROM ...". */
function count(app, sql, bind) {
  const r = one(app, sql, { n: 0 }, bind);
  return r === null ? 0 : r.n;
}

/** A json field's value as a JS value (dflt when empty). */
function jsonOf(rec, field, dflt) {
  const raw = rec.getString(field);
  if (raw === '' || raw === 'null') return dflt === undefined ? null : dflt;
  try {
    return JSON.parse(raw);
  } catch {
    return dflt === undefined ? null : dflt;
  }
}

/** Collapse whitespace and trim. */
function squash(s) {
  return String(s === undefined || s === null ? '' : s)
    .split(/\s+/)
    .filter((x) => x !== '')
    .join(' ');
}

function clip(s, n) {
  const t = String(s === undefined || s === null ? '' : s);
  return t.length > n ? t.slice(0, n) : t;
}

/** Words in a text (whitespace-separated tokens). */
/**
 * Words in a text: whitespace-separated tokens; text written without
 * spaces (Chinese, Japanese, Korean) counts by characters, about 2.5
 * characters a word, so the caps hold for it too. Decided by Unicode
 * ranges only.
 */
function words(s) {
  const t = squash(s);
  if (t === '') return 0;
  let n = 0;
  for (const tok of t.split(' ')) {
    let cjk = 0;
    let other = 0;
    for (let i = 0; i < tok.length; i++) {
      const c = tok.charCodeAt(i);
      if ((c >= 0x3000 && c <= 0x30ff) || (c >= 0x3400 && c <= 0x4dbf) || (c >= 0x4e00 && c <= 0x9fff) || (c >= 0xac00 && c <= 0xd7af) || (c >= 0xf900 && c <= 0xfaff) || (c >= 0xff00 && c <= 0xffef)) cjk++;
      else other++;
    }
    n += cjk > 0 ? Math.ceil(cjk / 2.5) + (other > 0 ? 1 : 0) : 1;
  }
  return n;
}

/** LIKE pattern for a search term (escaped; use with ESCAPE '\'). */
function like(q) {
  return '%' + String(q).replace(/[\\%_]/g, (c) => '\\' + c) + '%';
}

/** SQL placeholders for a list: inList(['a','b'], 'p') -> { sql: '{:p0},{:p1}', bind: { p0: 'a', p1: 'b' } }. */
function inList(values, prefix) {
  const bind = {};
  const keys = [];
  values.forEach((v, i) => {
    bind[prefix + i] = v;
    keys.push('{:' + prefix + i + '}');
  });
  return { sql: keys.length > 0 ? keys.join(',') : "''", bind: bind };
}

/* ---------------------------------------------------------------- CSV */

/** Parse delimited text (RFC 4180 quoting, CRLF) into rows of cells. */
function csvParse(textValue, delimiter) {
  const s = String(textValue || '').replace(/^\uFEFF/, '');
  const dl = delimiter || ',';
  const out = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s.charAt(i);
    if (quoted) {
      if (c === '"') {
        if (s.charAt(i + 1) === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += c;
      continue;
    }
    if (c === '"' && cell === '') quoted = true;
    else if (c === dl) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s.charAt(i + 1) === '\n') i++;
      row.push(cell);
      cell = '';
      if (row.length > 1 || row[0].trim() !== '') out.push(row);
      row = [];
    } else cell += c;
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    if (row.length > 1 || row[0].trim() !== '') out.push(row);
  }
  return out;
}

/* -------------------------------------------------------------- files */

function uploaded(e, field) {
  try {
    const files = e.findUploadedFiles(field);
    return files.length > 0 ? files[0] : null;
  } catch {
    return null;
  }
}

/** The checked absolute path of a local file your AI agent named (403 inside the app folder). */
function agentPath(ctx, path, name) {
  if (!ctx || ctx.isAgent !== true) throw fail(403, name + ' is for your AI agent; upload the file instead.', 'not_permitted', { param: name });
  let real = '';
  try {
    real = $filepath.clean($filepath.isAbs(path) ? path : $filepath.join($os.getwd(), path));
  } catch {
    throw fail(400, 'Give the absolute path of the file in ' + name + '.', 'invalid_param', { param: name });
  }
  const appDir = $filepath.clean($filepath.join(__hooks, '..', '..'));
  const sep = $filepath.join('a', 'b').charAt(1);
  const low = String(real).toLowerCase();
  if (low.indexOf(String(appDir).toLowerCase() + sep) === 0 || low === String(appDir).toLowerCase()) throw fail(403, "Files inside the app's own folder cannot be read.", 'not_permitted', { param: name });
  let isDir = false;
  try {
    isDir = $os.stat(real).isDir();
  } catch {
    throw fail(400, 'No file at ' + name + ' "' + path + '". Give the absolute path of the file.', 'invalid_param', { param: name });
  }
  if (isDir) throw fail(400, name + ' is a folder, not a file: ' + path, 'invalid_param', { param: name });
  return real;
}

/** Text from an uploaded file field, a path your AI agent gives, or a text param ('' when none). */
function textInput(ctx, p, fileField, textParam, pathParam, max) {
  const limit = max || 5000000;
  const f = ctx.e ? uploaded(ctx.e, fileField) : null;
  let t = '';
  if (f !== null) {
    const reader = f.reader.open();
    try {
      t = toString(reader);
    } finally {
      reader.close();
    }
  } else if (str(p, pathParam, '') !== '') {
    t = toString($os.readFile(agentPath(ctx, str(p, pathParam, ''), pathParam)));
  } else if (textParam) {
    const v = has(p, textParam) ? scalar(p[textParam]) : '';
    t = typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v);
  }
  if (t.length > limit) throw fail(400, 'The text is too large (' + Math.round(limit / 1000000) + ' MB at most).', 'invalid_param', { param: textParam || fileField });
  return t;
}

let _warmList = null;
/** Load every library and catalog file into this runtime once (the file list is read once per server). */
function warmRuntime() {
  if (_warmList === null) {
    _warmList = [];
    for (const f of $os.readDir(__hooks)) {
      const n = f.name();
      if (/^(lib|cat|cron|guide|triggers)_[a-z0-9_]+\.js$/.test(n)) _warmList.push(n);
    }
    _warmList.sort();
  }
  let n = 0;
  for (const name of _warmList) {
    try {
      require(`${__hooks}/${name}`);
      n++;
    } catch (err) {
      console.error('[oo] warm load ' + name + ':', err);
    }
  }
  return n;
}

module.exports = {
  fail: fail,
  statusOf: statusOf,
  nearest: nearest,
  editDistance: editDistance,
  keysOnly: keysOnly,
  has: has,
  scalar: scalar,
  str: str,
  text: text,
  req: req,
  bool: bool,
  num: num,
  int: int,
  oneOf: oneOf,
  list: list,
  obj: obj,
  ids: ids,
  paths: paths,
  since: since,
  jsonError: jsonError,
  cursor: cursor,
  nowMs: nowMs,
  nowIso: nowIso,
  dbTime: dbTime,
  msOf: msOf,
  iso: iso,
  pad: pad,
  isTime: isTime,
  zoneSet: zoneSet,
  zoneOf: zoneOf,
  zoneReset: zoneReset,
  today: today,
  dayOf: dayOf,
  dayStartMs: dayStartMs,
  cronParse: cronParse,
  cronHit: cronHit,
  L: L,
  findOne: findOne,
  findMany: findMany,
  byId: byId,
  newRecord: newRecord,
  rows: rows,
  one: one,
  exec: exec,
  count: count,
  jsonOf: jsonOf,
  squash: squash,
  clip: clip,
  words: words,
  like: like,
  inList: inList,
  csvParse: csvParse,
  uploaded: uploaded,
  agentPath: agentPath,
  textInput: textInput,
  warmRuntime: warmRuntime,
};
