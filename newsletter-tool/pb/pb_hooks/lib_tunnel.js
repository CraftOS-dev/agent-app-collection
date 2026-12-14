/// <reference path="../pb_data/types.d.ts" />
/**
 * The free web address: Settings, Web address, "Get a web address".
 *
 * pb/tunnel.mjs does the work outside PocketBase (the download, cloudflared,
 * restarts; why it runs detached is explained there). This side asks for it
 * and follows it through three small files in <data dir>/tunnel/:
 *   want.json    on/off and the app's port (written here)
 *   heartbeat    touched here at least once a minute; the tunnel stops by
 *                itself 10 minutes after the app does
 *   state.json   what the supervisor is doing (read here)
 *
 * The settings row keeps `tunnel` {on, port, url, previous, changed_at,
 * change_seen}. When the supervisor reports an address it becomes the web
 * address and is checked from here (out through Cloudflare and back). A new
 * address after a restart is noted, so the person can share the new signup
 * link; links in emails sent before then point to the old one.
 */

const STALE_MS = 30000;
const BUSY = ['downloading', 'starting', 'checking', 'retrying'];

function U() {
  return require(`${__hooks}/lib_util.js`);
}

function S() {
  return require(`${__hooks}/lib_settings.js`);
}

function dir(app) {
  return $filepath.join(app.dataDir(), 'tunnel');
}

function file(app, name) {
  return $filepath.join(dir(app), name);
}

function windows() {
  return $os.getenv('OS') === 'Windows_NT' || __hooks.indexOf('\\') >= 0;
}

function readJson(path) {
  try {
    return JSON.parse(toString($os.readFile(path)));
  } catch {
    return null;
  }
}

/** Through a temp file and a rename: the supervisor never reads half a file. */
function writeJson(app, name, value) {
  $os.mkdirAll(dir(app), 0o755);
  const target = file(app, name);
  const tmp = target + '.' + $security.randomString(6) + '.tmp';
  $os.writeFile(tmp, JSON.stringify(value), 0o644);
  for (let i = 0; ; i++) {
    try {
      $os.rename(tmp, target);
      return;
    } catch (err) {
      if (i >= 10) {
        try {
          $os.remove(tmp);
        } catch {
          /* gone */
        }
        throw err;
      }
      sleep(30);
    }
  }
}

function touch(app) {
  try {
    $os.mkdirAll(dir(app), 0o755);
    $os.writeFile(file(app, 'heartbeat'), String(Date.now()), 0o644);
  } catch (err) {
    console.error('[newsletter] tunnel heartbeat failed:', err);
  }
}

/** The settings row's tunnel record, with defaults. */
function conf(rec) {
  const t = U().getJson(rec, 'tunnel') || {};
  return {
    on: t.on === true,
    port: Number(t.port) || 0,
    url: String(t.url || ''),
    previous: String(t.previous || ''),
    changed_at: String(t.changed_at || ''),
    change_seen: t.change_seen === true,
    started_at: String(t.started_at || ''),
    adopted_at: String(t.adopted_at || ''),
  };
}

/** The port PocketBase serves (the launcher's PORT; else the request's host). */
function currentPort(e) {
  const env = parseInt(String($os.getenv('PORT') || ''), 10);
  if (env > 0 && env < 65536) return env;
  try {
    const m = /:(\d+)$/.exec(String(e.request.host || ''));
    if (m) return parseInt(m[1], 10);
  } catch {
    /* no request (cron) */
  }
  return 0;
}

function fresh(st) {
  return !!st && Date.now() - Date.parse(st.updated_at || '') < STALE_MS;
}

/** Run the launcher; it starts the supervisor (if none runs) and returns. */
function launch(app, port) {
  const store = app.store();
  store.set('nl.tunnel.launchAt', Date.now());
  $os.cmd('node', $filepath.join(__hooks, '..', 'tunnel.mjs'), 'start', '--dir', dir(app), '--port', String(port)).run();
}

/** Stop a pid only while it still runs the named program (never a reused pid). */
function killIf(pid, image) {
  pid = Number(pid);
  if (!(pid > 1)) return;
  try {
    if (windows()) $os.cmd('taskkill', '/F', '/T', '/FI', 'PID eq ' + pid, '/FI', 'IMAGENAME eq ' + image + '.exe').run();
    else $os.cmd('sh', '-c', 'ps -p ' + pid + ' -o comm= | grep -q ' + image + ' && kill ' + pid).run();
  } catch {
    /* already gone */
  }
}

/**
 * What the screens and the agent see. phase: off | downloading | starting |
 * checking | on | retrying | unreachable | failed.
 */
function view(app, rec) {
  const r = rec || S().row(app);
  const t = conf(r);
  const seen = t.change_seen || t.changed_at === '';
  const out = { on: t.on, phase: 'off', url: '', bytes: 0, total: 0, error: '', detail: '', reason: '', retry_at: '', connected: false, changed_at: seen ? '' : t.changed_at, previous: seen ? '' : t.previous };
  if (!t.on) return out;
  const st = readJson(file(app, 'state.json'));
  out.phase = 'starting';
  if (!st) return out;
  if (st.phase === 'failed') {
    out.phase = 'failed';
    out.error = String(st.error || 'The address stopped working.');
    out.detail = String(st.detail || '');
    out.reason = String(st.reason || '');
    return out;
  }
  if (!fresh(st) || st.phase === 'stopped') return out;
  if (st.phase === 'downloading') {
    out.phase = 'downloading';
    out.bytes = Number(st.bytes) || 0;
    out.total = Number(st.total) || 0;
  } else if (st.phase === 'retrying') {
    out.phase = 'retrying';
    out.error = String(st.error || '');
    out.detail = String(st.detail || '');
    out.reason = String(st.reason || '');
    out.retry_at = String(st.retry_at || '');
  } else if (st.phase === 'on' && st.url) {
    out.url = st.url;
    out.connected = st.connected === true;
    if (r.getString('public_url') !== st.url) out.phase = 'checking';
    else if (r.getString('public_ok_at') !== '') out.phase = 'on';
    else if (r.getString('public_error') !== '' && Date.now() - Date.parse(t.adopted_at || '') > 120000) {
      out.phase = 'unreachable';
      out.error = r.getString('public_error');
    } else out.phase = 'checking';
  }
  return out;
}

function busy(app, rec) {
  return BUSY.indexOf(view(app, rec).phase) >= 0;
}

/** The supervisor's address becomes the web address (noting a change). */
function adopt(app, r, t, url) {
  const u = U();
  const now = new Date().toISOString();
  if (t.url !== '' && t.url !== url && r.getString('public_url') === t.url) {
    t.previous = t.url;
    t.changed_at = now;
    t.change_seen = false;
  }
  t.url = url;
  t.adopted_at = now;
  r.set('tunnel', t);
  r.set('public_url', url);
  r.set('public_ok_at', '');
  r.set('public_error', '');
  app.save(r);
  u.pulse(app, 'tunnel');
}

/**
 * Keep the tunnel going: the heartbeat, a supervisor when none runs (or it
 * serves an old port), its address adopted and checked. Screens call it
 * while they wait; the clock once a minute (auto: never from a shadow boot,
 * CraftBot's disposable check of this same app).
 */
function pump(app, e, auto) {
  const r = S().row(app);
  const t = conf(r);
  if (!t.on) return;
  touch(app);
  const port = currentPort(e) || t.port;
  if (!(port > 0)) return;
  if (port !== t.port) {
    t.port = port;
    r.set('tunnel', t);
    app.save(r);
  }
  const want = readJson(file(app, 'want.json'));
  if (!want || want.on !== true || Number(want.port) !== port) writeJson(app, 'want.json', { on: true, port: port });
  const st = readJson(file(app, 'state.json'));
  const running = fresh(st) && st.phase !== 'stopped' && st.phase !== 'failed';
  if (!running || Number(st.port) !== port) {
    if (st && st.phase === 'failed') return;
    if (auto && $os.getenv('CRAFTBOT_APP_ENV') === 'shadow') return;
    // A launch just made needs a moment to write its state.
    if (Date.now() - (app.store().get('nl.tunnel.launchAt') || 0) < 20000) return;
    try {
      launch(app, port);
    } catch (err) {
      console.error('[newsletter] tunnel launch failed:', err);
    }
    return;
  }
  if (st.phase !== 'on' || !st.url) return;
  let rec = r;
  if (st.url !== rec.getString('public_url')) {
    adopt(app, rec, t, st.url);
    rec = S().row(app);
  }
  if (rec.getString('public_ok_at') !== '') return;
  // Check: every few seconds for two minutes after the address arrives, then
  // once a minute.
  const store = app.store();
  const since = Date.now() - Date.parse(t.adopted_at || new Date().toISOString());
  const gap = since < 120000 ? 4000 : 55000;
  if (Date.now() - (store.get('nl.tunnel.checkAt') || 0) < gap) return;
  store.set('nl.tunnel.checkAt', Date.now());
  try {
    S().checkPublic(app);
  } catch (err) {
    console.error('[newsletter] address check failed:', err);
  }
}

/** settings.tunnel-start */
function start(app, e) {
  const u = U();
  const r = S().row(app);
  const t = conf(r);
  const own = r.getString('public_url');
  if (own !== '' && !S().isTemporary(own)) throw u.fail(409, 'This app already has its own web address (' + own + '). Remove it first: settings.update --public_url ""');
  const port = currentPort(e) || t.port;
  if (!(port > 0)) throw u.fail(500, 'The port this app serves is not known.');
  t.on = true;
  t.port = port;
  t.started_at = new Date().toISOString();
  r.set('tunnel', t);
  app.save(r);
  writeJson(app, 'want.json', { on: true, port: port });
  touch(app);
  try {
    launch(app, port);
  } catch (err) {
    t.on = false;
    r.set('tunnel', t);
    app.save(r);
    const m = String((err && err.message) || err);
    throw u.fail(500, /executable file not found|not recognized/i.test(m) ? 'Node.js, which runs the tunnel, was not found on this computer.' : 'The tunnel could not be started: ' + m);
  }
  u.pulse(app, 'tunnel');
  return { settings: S().shape(app) };
}

/** Stop the supervisor and cloudflared (waits a few seconds, then makes sure). */
function halt(app) {
  const r = S().row(app);
  const t = conf(r);
  writeJson(app, 'want.json', { on: false, port: t.port });
  let st = readJson(file(app, 'state.json'));
  for (let i = 0; i < 30 && st && fresh(st) && st.phase !== 'stopped' && st.phase !== 'failed'; i++) {
    sleep(200);
    st = readJson(file(app, 'state.json'));
  }
  if (st && st.phase !== 'stopped') {
    killIf(st.pid, 'node');
    killIf(st.child_pid, 'cloudflared');
  }
  const was = t.url;
  t.on = false;
  t.url = '';
  t.previous = '';
  t.changed_at = '';
  t.change_seen = false;
  r.set('tunnel', t);
  return { rec: r, was: was };
}

/** settings.tunnel-stop */
function stop(app) {
  const h = halt(app);
  const r = h.rec;
  if (h.was !== '' && r.getString('public_url') === h.was) {
    r.set('public_url', '');
    r.set('public_ok_at', '');
    r.set('public_error', '');
  }
  app.save(r);
  U().pulse(app, 'tunnel');
  return { settings: S().shape(app) };
}

/** The person has seen that the address changed. */
function seen(app) {
  const r = S().row(app);
  const t = conf(r);
  t.change_seen = true;
  r.set('tunnel', t);
  app.save(r);
}

module.exports = { view: view, busy: busy, pump: pump, start: start, stop: stop, halt: halt, seen: seen, conf: conf };
