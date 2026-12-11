#!/usr/bin/env node
/**
 * Concurrency smoke test for the toolkit's hooks: does a burst of parallel
 * requests kill the app?
 *
 * PocketBase runs hooks in a pool of JS VMs on many goroutines. A plain JS object
 * saved with `$app.store().set()` becomes ONE Go map shared by all of them; a hook
 * that reads it back and edits it in place while another request does the same
 * kills the whole process with Go's `fatal error: concurrent map writes`
 * (2026-12-11, a hosted app on prod, twice). This test runs an app on the
 * toolkit's CURRENT template hooks and hammers every route that touches the
 * store, the way anonymous visitors of a public link can:
 *
 *   U1/U2  GET /api/_a2app?viewer=<id> (and &leaving=1), GET /api/_a2app/viewers
 *   U3     GET /api/collections/<c>/records, anonymous and with random tokens
 *   U4/U5  POST /api/collections/agent_requests/records as the app's own page,
 *          firing a `kit_smoke` trigger the test declares in its temp copy
 *   S1     the record writes above bump the data version
 *
 * Usage (from the repository root):
 *   node toolkits/blueprint-pocketbase-kit/tests/concurrency-smoke.mjs \
 *     [--app kanban-board] [--seconds 30] [--parallel 200]
 *
 * The app folder is copied to a temp dir and the toolkit template's system files
 * are laid over it, so what runs is the template, not the app's own copy.
 * PocketBase comes from pb-fetch.mjs (pinned build, cached under ~/.a2app).
 * Not part of the toolkit's gate: it needs that binary and ~1 minute.
 *
 * Exit: 0 the app stayed up; 1 it died (the fatal line is printed);
 *       2 the app could not be started.
 */
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";

const here = dirname(fileURLToPath(import.meta.url));
const kit = resolve(here, "..");
const repo = resolve(kit, "../..");

function option(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
const appSource = resolve(repo, option("app", "kanban-board"));
const seconds = Number(option("seconds", "30"));
const parallel = Number(option("parallel", "200"));

function freePort() {
  return new Promise((ok, fail) => {
    const server = createServer();
    server.once("error", fail);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => ok(port));
    });
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const token = () => randomBytes(24).toString("base64url");

// ---- 1. an app on the template's system files ----------------------------------
const work = mkdtempSync(join(tmpdir(), "kit-smoke-"));
cpSync(appSource, work, {
  recursive: true,
  filter: (src) => !/[\\/](node_modules|pb_data|\.a2app|\.git)([\\/]|$)/.test(src),
});
const toolkit = JSON.parse(readFileSync(join(kit, "a2app.toolkit.json"), "utf8"));
for (const rel of toolkit.systemPaths) {
  if (rel === "manifest.json") continue;
  cpSync(join(kit, toolkit.template ?? "template", rel), join(work, rel), { recursive: true });
}
// A trigger of our own, so fires reach the cooldown check (U4) and, when a row
// is saved, its bookkeeping (U5). Only in the temp copy.
const eventsFile = join(work, "events.json");
const events = existsSync(eventsFile) ? JSON.parse(readFileSync(eventsFile, "utf8")) : {};
events.events = [
  ...(Array.isArray(events.events) ? events.events : []),
  { type: "kit_smoke", description: "Concurrency smoke test", payload: {} },
];
writeFileSync(eventsFile, JSON.stringify(events, null, 2) + "\n");

const port = await freePort();
const base = `http://127.0.0.1:${port}`;
let output = "";
let exited = null;
const child = spawn(process.execPath, ["pb-serve.mjs"], {
  cwd: work,
  env: { ...process.env, PORT: String(port), A2APP_ENV: "live", A2APP_DATA_DIR: join(work, "pb", "pb_data") },
  stdio: ["ignore", "pipe", "pipe"],
});
child.stdout.on("data", (d) => (output += d));
child.stderr.on("data", (d) => (output += d));
child.on("exit", (code, signal) => (exited = { code, signal }));

function cleanup() {
  if (exited === null) child.kill("SIGTERM");
  rmSync(work, { recursive: true, force: true });
}
function fatalLine() {
  return output.split("\n").find((l) => /fatal error|panic:/.test(l)) ?? "";
}

// ---- 2. wait until it answers -------------------------------------------------
const deadline = Date.now() + 90_000;
let up = false;
while (Date.now() < deadline && exited === null) {
  try {
    const res = await fetch(`${base}/api/_a2app`);
    if (res.ok) {
      up = true;
      break;
    }
  } catch {}
  await sleep(500);
}
if (!up) {
  console.error(`could not start the app:\n${output.slice(-4000)}`);
  cleanup();
  process.exit(2);
}
console.log(`app up on ${base}; ${parallel} parallel clients for ${seconds}s`);

// ---- 3. the burst ---------------------------------------------------------------
const scenarios = [
  ["U1 viewer", () => fetch(`${base}/api/_a2app?viewer=v${randomBytes(4).toString("hex")}`)],
  ["U1 leaving", () => fetch(`${base}/api/_a2app?viewer=v${randomBytes(1).toString("hex")}&leaving=1`)],
  ["U2 viewers", () => fetch(`${base}/api/_a2app/viewers`)],
  ["U3 anon", () => fetch(`${base}/api/collections/agent_requests/records`)],
  ["U3 token", () => fetch(`${base}/api/collections/agent_requests/records`, { headers: { "X-A2App-Token": token() } })],
  [
    "U4/U5 fire",
    () =>
      fetch(`${base}/api/collections/agent_requests/records`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Sec-Fetch-Site": "same-origin" },
        body: JSON.stringify({ trigger: "kit_smoke", params: {}, status: "pending", fired_by: "ui" }),
      }),
  ],
];
const counts = Object.fromEntries(scenarios.map(([name]) => [name, {}]));
const stopAt = Date.now() + seconds * 1000;
async function client(i) {
  let n = i;
  while (Date.now() < stopAt && exited === null) {
    const [name, call] = scenarios[n++ % scenarios.length];
    let status;
    try {
      const res = await call();
      status = res.status;
      await res.arrayBuffer();
    } catch {
      status = "error";
    }
    counts[name][status] = (counts[name][status] ?? 0) + 1;
  }
}
await Promise.all(Array.from({ length: parallel }, (_, i) => client(i)));
await sleep(1000);

// ---- 4. verdict -----------------------------------------------------------------
for (const [name, byStatus] of Object.entries(counts)) {
  console.log(`  ${name.padEnd(11)} ${JSON.stringify(byStatus)}`);
}
const fatal = fatalLine();
const dead = exited !== null || fatal !== "";
cleanup();
if (dead) {
  console.error(`FAIL: the app died${exited ? ` (exit ${exited.code ?? exited.signal})` : ""}: ${fatal || "(no fatal line)"}`);
  process.exit(1);
}
console.log("PASS: the app stayed up");
process.exit(0);
