/**
 * Test harness for the backend tests (scratch only; never the live app).
 *
 * boot({ name }) copies the app (this file's app, or OO_SRC) into a
 * throwaway folder (OO_TEST_DIR or <tmp>/outreach_os_tests/<name>), adds the
 * TEST-ONLY stubs there (never in the app itself):
 *
 *   pb/pb_hooks/lib_clock.js   now() = real time + an offset kept in the app store
 *   pb/pb_hooks/zz_test.pb.js  POST /api/_test/clock { offset_ms }, POST /api/_test/run { job }
 *                              (send_due | sweep | agent | cron), and removes the real
 *                              minute job unless realCron (tests run the jobs themselves)
 *
 * and serves it on 3201 with a fresh mock bridge on 3301. Answers helpers:
 *   api (tools/dev/api.mjs client), mock.{sent, fires, calls, inbox, mode, mailbox},
 *   clock(offsetMs), run(job), sql (node:sqlite on the test database), stop().
 */
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PORT = Number(process.env.OO_TEST_PORT || 3201);
export const BRIDGE = Number(process.env.OO_TEST_BRIDGE || 3301);
for (const p of [PORT, BRIDGE]) if ((p >= 3100 && p <= 3179) || p === 7925 || p === 7926 || p >= 3900) throw new Error('refusing port ' + p);
const SRC = resolve(process.env.OO_SRC || join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..'));
const MOCK = 'http://127.0.0.1:' + BRIDGE;

const CLOCK = `/**
 * TEST STUB (written by the test harness into a throwaway copy): now() =
 * real time + an offset the tests set (POST /api/_test/clock).
 */
function now() {
  let off = 0;
  try {
    off = Number($app.store().get('oo_test_clock') || 0);
  } catch (e) {
    off = 0;
  }
  return Date.now() + off;
}
module.exports = { now: now };
`;

// After every hook file registered its jobs (their load order is not guaranteed): the tests run the jobs themselves.
const NO_CRON = `onBootstrap((e) => {
  e.next();
  cronRemove('oo_minute');
});`;

const ROUTES = (realCron) => `/// <reference path="../pb_data/types.d.ts" />
// TEST STUB (written by the test harness into a throwaway copy).
${realCron ? '' : NO_CRON}
routerAdd('POST', '/api/_test/clock', (e) => {
  const b = e.requestInfo().body || {};
  $app.store().set('oo_test_clock', Number(b.offset_ms || 0));
  return e.json(200, { offset_ms: Number(b.offset_ms || 0), now: new Date(require(\`\${__hooks}/lib_clock.js\`).now()).toISOString() });
});
routerAdd('POST', '/api/_test/run', (e) => {
  const b = e.requestInfo().body || {};
  const app = $app.store().get('oo_app') || $app;
  const job = String(b.job || '');
  let out = null;
  if (job === 'send_due') out = require(\`\${__hooks}/lib_send.js\`).sendDue(app);
  else if (job === 'sweep') out = require(\`\${__hooks}/lib_watch.js\`).sweep(app, { offThread: b.off_thread === true });
  else if (job === 'agent') out = require(\`\${__hooks}/lib_agent.js\`).cronTick(app);
  else if (job === 'cron') out = require(\`\${__hooks}/lib_cron.js\`).runDue(app);
  else return e.json(400, { error: 'job is send_due, sweep, agent or cron' });
  require(\`\${__hooks}/lib_bus.js\`).flush(app);
  return e.json(200, { job: job, result: out });
});
`;

async function j(method, url, body, headers) {
  const r = await fetch(url, { method, headers: Object.assign({ 'content-type': 'application/json' }, headers || {}), body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text();
  try {
    return JSON.parse(t);
  } catch {
    return t;
  }
}

export async function boot(opts = {}) {
  const name = opts.name || 'test';
  const dir = resolve(process.env.OO_TEST_DIR ? join(process.env.OO_TEST_DIR, name) : join(tmpdir(), 'outreach_os_tests', name));
  if (dir.replace(/\\/g, '/').indexOf('/agent_app/') >= 0) throw new Error('refusing to test inside the workspace: ' + dir);
  const dev = join(SRC, 'tools', 'dev');
  execFileSync('bash', [join(dev, 'stop.sh'), String(PORT)], { stdio: 'ignore' });
  execFileSync('bash', [join(dev, 'stop.sh'), String(BRIDGE)], { stdio: 'ignore' });
  if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  for (const part of ['pb/pb_hooks', 'pb/pb_migrations', 'tools', 'operations.json', 'triggers.json', 'manifest.json']) cpSync(join(SRC, part), join(dir, part), { recursive: true });
  writeFileSync(join(dir, 'pb', 'pb_hooks', 'lib_clock.js'), CLOCK);
  writeFileSync(join(dir, 'pb', 'pb_hooks', 'zz_test.pb.js'), ROUTES(opts.realCron === true));
  if (opts.rules) writeFileSync(join(dir, 'tools', 'dev', 'fixtures', 'rules.json'), JSON.stringify(opts.rules));
  // opts.db: a COPY of a database to migrate and serve (the migration rehearsal); the original is only read.
  if (opts.db) {
    mkdirSync(join(dir, 'pb', 'pb_data'), { recursive: true });
    cpSync(opts.db, join(dir, 'pb', 'pb_data', 'data.db'));
  }
  execFileSync('bash', [join(dir, 'tools', 'dev', 'serve.sh'), dir, String(PORT), String(BRIDGE)], { stdio: opts.quiet === false ? 'inherit' : 'ignore' });
  const { client } = await import('file:///' + join(dir, 'tools', 'dev', 'api.mjs').replace(/\\/g, '/'));
  const api = client({ port: PORT, app: dir });
  const token = () => require_token(dir);
  const base = 'http://127.0.0.1:' + PORT;
  const h = { 'X-A2App-Token': token() };
  const mock = {
    sent: async () => (await j('GET', MOCK + '/__mock/sent')).sent,
    failed: async () => (await j('GET', MOCK + '/__mock/sent')).failed,
    fires: async () => (await j('GET', MOCK + '/__mock/fires')).fires,
    calls: async () => await j('GET', MOCK + '/__mock/calls'),
    mailbox: async () => await j('GET', MOCK + '/__mock/mailbox'),
    inbox: async (b) => await j('POST', MOCK + '/mock/inbox', b),
    mode: async (target, mode, message) => await j('POST', MOCK + '/__mock/mode', { target, mode, message }),
    reset: async () => await j('POST', MOCK + '/__mock/reset', {}),
  };
  const sql = () => {
    const db = new DatabaseSync(join(dir, 'pb', 'pb_data', 'data.db'));
    db.exec('PRAGMA busy_timeout = 10000');
    return db;
  };
  return {
    dir,
    api,
    mock,
    base,
    sql,
    clock: async (offsetMs) => await j('POST', base + '/api/_test/clock', { offset_ms: offsetMs }, h),
    run: async (job, extra) => await j('POST', base + '/api/_test/run', Object.assign({ job }, extra || {}), h),
    stop: () => {
      execFileSync('bash', [join(dev, 'stop.sh'), String(PORT)], { stdio: 'ignore' });
      execFileSync('bash', [join(dev, 'stop.sh'), String(BRIDGE)], { stdio: 'ignore' });
    },
  };
}

function require_token(dir) {
  return execFileSync('node', ['-e', "process.stdout.write(require('fs').readFileSync(process.argv[1],'utf8').trim())", join(dir, '.agent-token')]).toString();
}

/* ------------------------------------------------------------- asserts */

let passed = 0;
let failed = 0;
const failures = [];
export function check(label, cond, detail) {
  if (cond) {
    passed++;
    console.log('  ok   ' + label);
  } else {
    failed++;
    failures.push(label + (detail !== undefined ? ': ' + (typeof detail === 'string' ? detail : JSON.stringify(detail).slice(0, 400)) : ''));
    console.log('  FAIL ' + label + (detail !== undefined ? ': ' + (typeof detail === 'string' ? detail : JSON.stringify(detail).slice(0, 400)) : ''));
  }
}
export function summary(name) {
  console.log('\n' + name + ': ' + passed + ' passed, ' + failed + ' failed');
  if (failed > 0) {
    for (const f of failures) console.log('  - ' + f);
    process.exitCode = 1;
  }
  return { passed, failed, failures };
}

export const DAY = 86400000;
export const HOUR = 3600000;

/**
 * A plan saved by your AI agent on a draft outreach (the autopilot asks
 * for one first and the preparer waits for it): tests that are not about
 * the plan start with one in place. On a draft nothing is applied.
 */
export async function planned(api, outreachId) {
  const keys = ['goal', 'audience', 'method', 'messaging', 'risks', 'success'];
  await api.op('plans.save', { outreach: outreachId, kind: 'plan', sections: keys.map((k) => ({ key: k, title: k, body: 'The ' + k + ' of the test plan.' })), brief: { sample_subject: 'A note for {company}', sample_email: 'Hi {first_name},\n\n{hook}\n\nWorth a short call?' } }, { as: 'agent' });
}

/** Set a window that is open now (every day, all hours) in the given zone, with a 1 minute gap. */
export async function openWindow(api, extra) {
  await api.op('settings.update', Object.assign({ send_start: '00:00', send_end: '23:59', send_days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], gap_minutes: 1 }, extra || {}));
}
