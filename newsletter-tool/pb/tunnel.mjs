#!/usr/bin/env node
/**
 * The free web address: a Cloudflare quick tunnel to this app's port.
 *
 *   node tunnel.mjs start --dir <state dir> --port <app port>
 *       Starts the supervisor below, detached, and returns at once.
 *       PocketBase runs it (lib_tunnel.js) for settings.tunnel-start and from
 *       its once-a-minute check while the address is on.
 *   node tunnel.mjs run --dir <state dir> --port <app port>
 *       The supervisor. Downloads cloudflared once (the pinned release below,
 *       checked against its SHA-256 before it is ever run) into the user's
 *       cache folder, runs `cloudflared tunnel --url` to the app with the Host
 *       header rewritten to 127.0.0.1 (the adapter answers only loopback
 *       hosts), restarts it when it stops, and writes what it is doing to
 *       <dir>/state.json for PocketBase to read.
 *
 * Detached on purpose. The framework stops an app by killing its process
 * tree, and a quick tunnel gets a new address every time cloudflared starts;
 * outside the tree, the address outlives an app restart. It does not outlive
 * the app: the supervisor stops cloudflared and exits when
 *   - <dir>/want.json says off (settings.tunnel-stop) or is gone (the app's
 *     data was removed);
 *   - PocketBase has not touched <dir>/heartbeat for 10 minutes (the app is
 *     off; requests through the tunnel already fail while it is);
 *   - it gets SIGINT / SIGTERM.
 * Nothing in the app folder is held open (its working folder and cloudflared
 * live outside it), so the app can be updated or removed while it runs.
 *
 * From outside, only the app's public pages answer: lib_guard.js turns away
 * every request that carries the tunnel's Cf-* headers outside /nl/.
 *
 * Test hooks (environment): NL_TUNNEL_BIN runs that program (or a .mjs file
 * with this node) instead of the downloaded cloudflared; NL_TUNNEL_GRACE_SEC
 * shortens the 10 minutes; NL_TUNNEL_CACHE moves the download folder;
 * NL_TUNNEL_NAME_WAIT_SEC shortens the wait for a new name to resolve (25).
 */
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { Resolver } from 'node:dns/promises';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const VERSION = '2026.11.2';
const RELEASE = `https://github.com/cloudflare/cloudflared/releases/download/${VERSION}/`;
// [asset, size, sha256] per platform-arch (GitHub's digests of the uploaded
// files; the macOS archives are re-signed after the release notes were written).
const ASSETS = {
  'win32-x64': ['cloudflared-windows-amd64.exe', 55470800, '555b46c85582461d189cac30d14ad05480d612613801be9f110b8ce08c5b2113'],
  'win32-arm64': ['cloudflared-windows-amd64.exe', 55470800, '555b46c85582461d189cac30d14ad05480d612613801be9f110b8ce08c5b2113'],
  'win32-ia32': ['cloudflared-windows-386.exe', 38150792, '272154d4b8a83a2a9bd55502ab27e721838c42772396751eb5a5fc4739c9f23a'],
  'darwin-x64': ['cloudflared-darwin-amd64.tgz', 21885875, '6153d9ec629174882a3adbff2f7dc5a24b4f3bdd7ccc38eaa84fba26eb890311'],
  'darwin-arm64': ['cloudflared-darwin-arm64.tgz', 19889939, 'f6d58eeec91ad1ec5fd1f7e4a587303772929b2625be5d24068033851c36ff55'],
  'linux-x64': ['cloudflared-linux-amd64', 40334417, '56f13335143ec0e22772963290683a84a04114a35ec64cbc794a4d39ff9bb8cf'],
  'linux-arm64': ['cloudflared-linux-arm64', 37820665, '04a7b7f08bce85d56b26ffe1fdbfbb21a074495a363d16f0783c40e25b5c5281'],
  'linux-arm': ['cloudflared-linux-arm', 37148657, 'd219494581180764c6d2454409691bb06879d01b43cdeae12476070a7e4e4762'],
  'linux-ia32': ['cloudflared-linux-386', 37738689, '6bfb8ee3731194223d9a07f4a70f52c203525db5cccccbd55647a0d3c01641b1'],
};

const WIN = process.platform === 'win32';
const GRACE_MS = (Number(process.env.NL_TUNNEL_GRACE_SEC) > 0 ? Number(process.env.NL_TUNNEL_GRACE_SEC) : 600) * 1000;
const NAME_WAIT_MS = (process.env.NL_TUNNEL_NAME_WAIT_SEC !== undefined && Number(process.env.NL_TUNNEL_NAME_WAIT_SEC) >= 0 ? Number(process.env.NL_TUNNEL_NAME_WAIT_SEC) : 25) * 1000;
const STALE_MS = 30000; // a supervisor that has not written its state for this long is gone

/* ------------------------------------------------------------------ args */

const [command, ...rest] = process.argv.slice(2);
const args = {};
for (let i = 0; i < rest.length; i += 2) args[String(rest[i]).replace(/^--/, '')] = rest[i + 1];
const dir = args.dir ? path.resolve(args.dir) : '';
const port = Number(args.port);
if (!['start', 'run'].includes(command) || dir === '' || !(Number.isInteger(port) && port > 0 && port < 65536)) {
  console.error('usage: node tunnel.mjs start|run --dir <state dir> --port <port>');
  process.exit(2);
}
const stateFile = path.join(dir, 'state.json');
const wantFile = path.join(dir, 'want.json');
const beatFile = path.join(dir, 'heartbeat');
const lockFile = path.join(dir, 'supervisor.lock');

/* --------------------------------------------------------------- helpers */

const nowIso = () => new Date().toISOString();
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/** Write through a temp file and a rename, so a reader never sees half a file. */
function writeJson(file, value) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value));
  for (let i = 0; ; i++) {
    try {
      fs.renameSync(tmp, file);
      return;
    } catch (err) {
      // Windows: the reader may hold the file for a moment.
      if (i >= 20) {
        try {
          fs.unlinkSync(tmp);
        } catch {
          /* gone */
        }
        throw err;
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
  }
}

function alive(pid) {
  if (!Number.isInteger(pid) || pid <= 1) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
}

/** The program name of a live pid ('' when gone), to never kill a reused pid. */
function imageOf(pid) {
  try {
    if (WIN) {
      const out = execFileSync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8', windowsHide: true });
      const m = /^"([^"]+)","(\d+)"/m.exec(out);
      return m && Number(m[2]) === pid ? m[1].toLowerCase() : '';
    }
    return execFileSync('ps', ['-p', String(pid), '-o', 'comm='], { encoding: 'utf8' }).trim().toLowerCase();
  } catch {
    return '';
  }
}

/** Stop a pid only if it still runs the named program. */
function killIf(pid, name) {
  if (!alive(pid) || !imageOf(pid).includes(name)) return;
  try {
    if (WIN) execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    else process.kill(pid, 'SIGTERM');
  } catch {
    /* already gone */
  }
}

/* ----------------------------------------------------------------- start */

if (command === 'start') {
  fs.mkdirSync(dir, { recursive: true });
  const st = readJson(stateFile);
  const running = st && alive(st.pid) && Date.now() - Date.parse(st.updated_at || 0) < STALE_MS && !['stopped', 'failed'].includes(st.phase);
  if (!running) {
    // A fresh run: show "starting" until the supervisor writes its own state,
    // and pass on a cloudflared a dead supervisor left behind (run stops it).
    const orphan = st && st.child_pid && !alive(st.pid) ? st.child_pid : 0;
    writeJson(stateFile, { v: 1, pid: 0, child_pid: 0, orphan, port, phase: 'starting', bytes: 0, total: 0, url: '', connected: false, error: '', detail: '', reason: '', retry_at: '', started_at: nowIso(), updated_at: nowIso(), restarts: 0, version: VERSION });
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), 'run', '--dir', dir, '--port', String(port)], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
      cwd: os.tmpdir(),
    });
    child.unref();
  }
  process.exit(0);
}

/* ------------------------------------------------------------ supervisor */

let stopping = false;
let child = null;
let lastWant = null;
const tail = [];
const state = {
  v: 1,
  pid: process.pid,
  child_pid: 0,
  port,
  phase: 'starting',
  bytes: 0,
  total: 0,
  url: '',
  connected: false,
  error: '',
  detail: '',
  reason: '',
  retry_at: '',
  started_at: nowIso(),
  updated_at: nowIso(),
  restarts: 0,
  version: VERSION,
};

function save(patch) {
  Object.assign(state, patch, { updated_at: nowIso() });
  try {
    writeJson(stateFile, state);
  } catch {
    /* the folder is gone: stopReason() ends the run */
  }
}

/** Why to stop now ('' = keep going). */
function stopReason() {
  if (stopping) return 'signal';
  let want = null;
  try {
    want = JSON.parse(fs.readFileSync(wantFile, 'utf8'));
  } catch (err) {
    // Gone means off (the app's data was removed); a file caught mid-write
    // is read again on the next tick.
    if (err.code === 'ENOENT') return fs.existsSync(dir) ? 'off' : 'gone';
    want = lastWant;
  }
  if (want) lastWant = want;
  if (!want || want.on !== true) return 'off';
  if (Number(want.port) !== port) return 'port';
  let beat = 0;
  try {
    beat = fs.statSync(beatFile).mtimeMs;
  } catch {
    beat = 0;
  }
  if (Date.now() - beat > GRACE_MS) return 'app_gone';
  return '';
}

function takeLock() {
  for (let i = 0; i < 2; i++) {
    try {
      fs.writeFileSync(lockFile, String(process.pid), { flag: 'wx' });
      return true;
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
      const holder = Number(fs.readFileSync(lockFile, 'utf8')) || 0;
      const st = readJson(stateFile);
      const fresh = st && st.pid === holder && Date.now() - Date.parse(st.updated_at || 0) < STALE_MS;
      if (holder !== process.pid && alive(holder) && fresh && imageOf(holder).includes('node')) return false;
      try {
        fs.unlinkSync(lockFile);
      } catch {
        /* someone else took it */
      }
    }
  }
  return false;
}

function releaseLock() {
  try {
    if (Number(fs.readFileSync(lockFile, 'utf8')) === process.pid) fs.unlinkSync(lockFile);
  } catch {
    /* gone */
  }
}

/* --------------------------------------------------------------- download */

function cacheRoot() {
  if (process.env.NL_TUNNEL_CACHE) return process.env.NL_TUNNEL_CACHE;
  if (WIN) return process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Caches');
  return process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache');
}

function sha256File(file) {
  const h = createHash('sha256');
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.allocUnsafe(1 << 20);
    for (;;) {
      const n = fs.readSync(fd, buf, 0, buf.length, null);
      if (n === 0) break;
      h.update(buf.subarray(0, n));
    }
  } finally {
    fs.closeSync(fd);
  }
  return h.digest('hex');
}

/** GET with redirects; resolves the 200 response. */
function fetchStream(url, hops = 0) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { 'user-agent': 'NewsletterTool-tunnel' } }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && hops < 6) {
        res.resume();
        resolve(fetchStream(new URL(res.headers.location, url).toString(), hops + 1));
        return;
      }
      if (res.statusCode !== 200) {
        res.resume();
        reject(Object.assign(new Error(`The download answered ${res.statusCode}.`), { kind: 'download' }));
        return;
      }
      resolve(res);
    });
    req.setTimeout(30000, () => req.destroy(Object.assign(new Error('The download stalled.'), { kind: 'download' })));
    req.on('error', (err) => reject(Object.assign(err, { kind: 'download' })));
  });
}

async function download(url, file, size, sum) {
  try {
    await downloadTo(url, file, size, sum);
  } catch (err) {
    fs.rmSync(file, { force: true });
    if (err.kind === 'stopped' || err.kind === 'mismatch') throw err;
    throw Object.assign(new Error('Is this computer online?'), { kind: 'download', detail: String((err && err.message) || err) });
  }
}

async function downloadTo(url, file, size, sum) {
  const res = await fetchStream(url);
  const h = createHash('sha256');
  const out = fs.createWriteStream(file);
  let n = 0;
  let shown = 0;
  try {
    for await (const chunk of res) {
      if (stopReason() !== '') throw Object.assign(new Error('stopped'), { kind: 'stopped' });
      h.update(chunk);
      n += chunk.length;
      if (!out.write(chunk)) await new Promise((r) => out.once('drain', r));
      if (n - shown > 256 * 1024 || n === size) {
        shown = n;
        save({ phase: 'downloading', bytes: n, total: size });
      }
    }
  } finally {
    await new Promise((r) => out.end(r));
  }
  if (n !== size || h.digest('hex') !== sum) {
    throw Object.assign(new Error('It was not the expected file, so it was not used.'), { kind: 'mismatch' });
  }
}

/** The checked cloudflared to run: [program, args before cloudflared's own]. */
async function ensureBinary() {
  const override = process.env.NL_TUNNEL_BIN;
  if (override) return /\.m?js$/i.test(override) ? [process.execPath, [override]] : [override, []];
  const asset = ASSETS[`${process.platform}-${process.arch}`];
  if (!asset) throw Object.assign(new Error(`Cloudflare has no version of its program for this computer (${process.platform} ${process.arch}).`), { kind: 'platform' });
  const [name, size, sum] = asset;
  const binDir = path.join(cacheRoot(), 'newsletter-tool', 'cloudflared', VERSION);
  const bin = path.join(binDir, WIN ? 'cloudflared.exe' : 'cloudflared');
  const mark = `${bin}.sha256`;
  const archive = name.endsWith('.tgz');
  // A plain download is the program itself; an archive's program was hashed
  // when it was taken out of the checked archive.
  const expect = () => (archive ? (fs.existsSync(mark) ? fs.readFileSync(mark, 'utf8').trim() : '') : sum);
  if (fs.existsSync(bin) && expect() !== '' && sha256File(bin) === expect()) return [bin, []];
  fs.mkdirSync(binDir, { recursive: true });
  const part = path.join(binDir, `${name}.${process.pid}.part`);
  save({ phase: 'downloading', bytes: 0, total: size, error: '', reason: '' });
  try {
    await download(RELEASE + name, part, size, sum);
    if (archive) {
      const unpack = path.join(binDir, `unpack.${process.pid}`);
      fs.mkdirSync(unpack, { recursive: true });
      try {
        execFileSync('tar', ['-xzf', part, '-C', unpack], { stdio: 'ignore' });
        const inner = path.join(unpack, 'cloudflared');
        fs.chmodSync(inner, 0o755);
        fs.writeFileSync(mark, sha256File(inner));
        fs.rmSync(bin, { force: true });
        fs.renameSync(inner, bin);
      } finally {
        fs.rmSync(unpack, { recursive: true, force: true });
      }
    } else {
      if (!WIN) fs.chmodSync(part, 0o755);
      // Another app may have put the same checked file there meanwhile.
      if (fs.existsSync(bin) && sha256File(bin) === sum) fs.rmSync(part, { force: true });
      else {
        fs.rmSync(bin, { force: true });
        fs.renameSync(part, bin);
      }
    }
  } finally {
    fs.rmSync(part, { force: true });
  }
  if (!fs.existsSync(bin) || sha256File(bin) !== expect()) throw Object.assign(new Error("The download from Cloudflare could not be checked, so it was not used."), { kind: 'download' });
  return [bin, []];
}

/* ----------------------------------------------------------------- tunnel */

/** What a failed attempt says, in the person's words. */
function explain(text, everOn) {
  if (/\b429\b|Too Many Requests|1015|rate.?limit/i.test(text)) return ['busy', 'Cloudflare is not giving out new addresses right now.'];
  if (/no such host|dial tcp|i\/o timeout|network is unreachable|connection refused|context deadline exceeded|TLS handshake/i.test(text)) return ['offline', 'Cloudflare could not be reached. Is this computer online?'];
  return ['error', everOn ? 'The address stopped working.' : 'Could not get a web address from Cloudflare.'];
}

function readyCheck(addr) {
  return new Promise((resolve) => {
    const req = http.get(`http://${addr}/ready`, { timeout: 4000 }, (res) => {
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () => {
        try {
          resolve(Number(JSON.parse(body).readyConnections) > 0);
        } catch {
          resolve(false);
        }
      });
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(false));
  });
}

/**
 * Resolves once Cloudflare's own resolver knows the new name (asked
 * directly, so this computer's DNS cache never stores a "no such name" for
 * it), or after 25 seconds, or when 1.1.1.1 cannot be reached at all.
 */
async function whenNamed(host) {
  if (NAME_WAIT_MS === 0) return;
  const r = new Resolver({ timeout: 2000, tries: 1 });
  r.setServers(['1.1.1.1', '1.0.0.1']);
  const until = Date.now() + NAME_WAIT_MS;
  let unreachable = 0;
  while (Date.now() < until && stopReason() === '') {
    try {
      if ((await r.resolve4(host)).length > 0) break;
    } catch (err) {
      if (!['ENOTFOUND', 'ENODATA', 'ESERVFAIL', 'NXDOMAIN'].includes(err.code) && ++unreachable >= 4) break;
    }
    await pause(1000);
  }
  await pause(1500);
}

/** One cloudflared run, until it exits or we stop it. */
function runOnce(bin, pre) {
  return new Promise((done) => {
    let settled = false;
    const resolve = (v) => {
      if (!settled) {
        settled = true;
        done(v);
      }
    };
    const cfArgs = [...pre, 'tunnel', '--no-autoupdate', '--grace-period', '5s', '--url', `http://127.0.0.1:${port}`, '--http-host-header', `127.0.0.1:${port}`];
    // Each attempt is explained by its own output only.
    tail.length = 0;
    let metrics = '';
    let named = '';
    let naming = '';
    let connected = false;
    let everConnected = false;
    let buffer = '';
    const p = spawn(bin, cfArgs, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true, cwd: os.tmpdir() });
    child = p;
    save({ phase: 'starting', child_pid: p.pid || 0, url: '', connected: false });
    const onLine = (line) => {
      tail.push(line);
      if (tail.length > 30) tail.shift();
      const url = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i.exec(line);
      if (url && state.url !== url[0].toLowerCase()) save({ phase: 'connecting', url: url[0].toLowerCase(), error: '', reason: '' });
      const m = /Starting metrics server on (\S+?)\/metrics/.exec(line);
      if (m) metrics = m[1];
      if (/Registered tunnel connection/.test(line)) {
        connected = true;
        everConnected = true;
        if (state.url === '') return;
        if (named === state.url) save({ phase: 'on', connected: true, error: '', detail: '', reason: '', retry_at: '' });
        else if (naming !== state.url) {
          // Report the address once the world can find it: asked too early,
          // this computer's resolver remembers "no such name" for a minute.
          naming = state.url;
          const url = state.url;
          void whenNamed(new URL(url).hostname).then(() => {
            if (child !== p || state.url !== url) return;
            named = url;
            save({ phase: 'on', connected: true, error: '', detail: '', reason: '', retry_at: '' });
          });
        }
      }
    };
    p.stderr.setEncoding('utf8');
    p.stderr.on('data', (chunk) => {
      buffer += chunk;
      let i;
      while ((i = buffer.indexOf('\n')) >= 0) {
        onLine(buffer.slice(0, i).trim());
        buffer = buffer.slice(i + 1);
      }
    });
    // Watch: stop when asked; note whether the edge connection is up.
    let ticks = 0;
    const watch = setInterval(async () => {
      if (stopReason() !== '') {
        stopChild();
        return;
      }
      ticks++;
      if (metrics !== '' && everConnected && ticks % 5 === 0) {
        connected = await readyCheck(metrics);
        if (state.phase === 'on' && connected !== state.connected) save({ connected });
      }
    }, 2000);
    p.on('error', (err) => {
      onLine(`spawn failed: ${err.message}`);
      clearInterval(watch);
      child = null;
      resolve({ code: -1, everConnected, text: tail.join('\n') });
    });
    p.on('close', (code) => {
      clearInterval(watch);
      child = null;
      if (buffer.trim() !== '') onLine(buffer.trim());
      resolve({ code, everConnected, text: tail.join('\n') });
    });
  });
}

function stopChild() {
  const p = child;
  if (!p || p.exitCode !== null) return;
  try {
    if (WIN) execFileSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    else p.kill('SIGTERM');
  } catch {
    /* already gone */
  }
}

async function main() {
  fs.mkdirSync(dir, { recursive: true });
  if (!takeLock()) process.exit(0);
  // A cloudflared left behind by a supervisor that died hard.
  const prev = readJson(stateFile);
  if (prev && prev.orphan) killIf(prev.orphan, 'cloudflared');
  if (prev && prev.child_pid && prev.pid !== process.pid && !alive(prev.pid)) killIf(prev.child_pid, 'cloudflared');
  save({ phase: 'starting', orphan: 0 });
  // Keep the state fresh whatever the phase (a slow download included), and
  // step down if another supervisor took over.
  setInterval(() => {
    let holder = 0;
    try {
      holder = Number(fs.readFileSync(lockFile, 'utf8')) || 0;
    } catch {
      holder = 0;
    }
    if (holder !== process.pid) {
      stopping = true;
      stopChild();
      process.exit(0);
    }
    save({});
  }, 5000).unref();
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.on(sig, () => {
      stopping = true;
      stopChild();
    });
  }

  let bin;
  let pre;
  try {
    [bin, pre] = await ensureBinary();
  } catch (err) {
    if (stopReason() !== '') return finish(stopReason());
    const message = err.kind === 'download' || err.kind === 'mismatch' ? `The download from Cloudflare failed. ${err.message}` : String(err.message || err);
    save({ phase: 'failed', error: message, detail: err.detail || '', reason: err.kind || 'error' });
    return finish('failed', true);
  }

  let failures = 0;
  let everOn = false;
  for (;;) {
    if (stopReason() !== '') return finish(stopReason());
    const run = await runOnce(bin, pre);
    if (stopReason() !== '') return finish(stopReason());
    if (run.everConnected) {
      everOn = true;
      failures = 0;
    }
    failures++;
    const [reason, message] = explain(run.text, everOn);
    const errLine = run.text.split('\n').reverse().find((l) => /\bERR\b|failed|error/i.test(l)) || '';
    const detail = errLine.replace(/^\S+Z\s+(ERR|INF|WRN)\s+/, '').slice(0, 300);
    // Before the first address, give up after a few tries (the person is
    // watching); once it has worked, keep trying (the address is in use).
    if (!everOn && failures >= (reason === 'busy' ? 4 : 3)) {
      save({ phase: 'failed', error: message, detail, reason, child_pid: 0, connected: false, url: '' });
      return finish('failed', true);
    }
    const wait = Math.min(reason === 'busy' ? 20000 * 2 ** (failures - 1) : 5000 * 2 ** (failures - 1), 300000);
    save({ phase: 'retrying', error: message, detail, reason, retry_at: new Date(Date.now() + wait).toISOString(), child_pid: 0, connected: false, url: '', restarts: state.restarts + 1 });
    const until = Date.now() + wait;
    while (Date.now() < until) {
      if (stopReason() !== '') return finish(stopReason());
      await pause(1000);
    }
  }
}

function finish(why, keepPhase) {
  stopChild();
  if (!keepPhase) save({ phase: 'stopped', reason: why, child_pid: 0, connected: false });
  releaseLock();
  process.exit(0);
}

main().catch((err) => {
  save({ phase: 'failed', error: String((err && err.message) || err), reason: 'error' });
  finish('failed', true);
});
