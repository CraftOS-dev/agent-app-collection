#!/usr/bin/env node
/**
 * Bring the A2App protocol core into the kit from the Agent App Framework.
 *
 *   node toolkits/blueprint-pocketbase-kit/scripts/sync-upstream.mjs [--framework <Agent-App checkout>]
 *   node toolkits/blueprint-pocketbase-kit/scripts/sync-upstream.mjs --check [--framework <Agent-App checkout>]
 *
 * The protocol itself (the guard, every describe level, call fingerprints,
 * approval answers, agent text, the budgets) is `pb/pb_hooks/_a2app_rules.js`.
 * It is not edited here: it is built from the framework's reference adapter
 * sources by Agent-App `adapters/adapter-core/scripts/build-pocketbase-core.mjs`,
 * so every protocol fix made in the framework reaches every kit app the next time
 * this runs and the apps sync (`tools/agent-app-migrate/sync-system.mjs --all`,
 * and each app's adapter sync on launch). `--check` fails when the kit's copy is
 * not what the framework builds.
 *
 * The PocketBase glue around it (`_a2app.pb.js`, `_a2app_impl.js`, the agent
 * sign-in and the compatibility hooks) stays the kit's own: the apps' operations
 * are their own routes through `op()`, which the framework's PocketBase starter
 * does not run. framework.lock.json records which framework commit the core was
 * built from.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const kit = resolve(here, "..");
const core = join(kit, "template", "pb", "pb_hooks", "_a2app_rules.js");
const lockPath = join(kit, "framework.lock.json");
const args = process.argv.slice(2);
const at = args.indexOf("--framework");
const framework = resolve(at >= 0 && args[at + 1] ? args[at + 1] : join(kit, "..", "..", "..", "Agent-App"));
const script = join(framework, "adapters", "adapter-core", "scripts", "build-pocketbase-core.mjs");

if (!existsSync(script)) {
  console.error(`No Agent App Framework checkout at ${framework} (pass --framework <path>): it builds the kit's protocol core.`);
  process.exit(2);
}
const run = spawnSync(process.execPath, [script, "--out", core, ...(args.includes("--check") ? ["--check"] : [])], { stdio: "inherit" });
if (run.status !== 0) process.exit(run.status ?? 1);
if (args.includes("--check")) process.exit(0);

const head = spawnSync("git", ["-C", framework, "rev-parse", "HEAD"], { encoding: "utf8" });
const dirty = spawnSync("git", ["-C", framework, "status", "--porcelain", "--", "adapters"], { encoding: "utf8" });
const lock = JSON.parse(readFileSync(lockPath, "utf8"));
lock.core = {
  file: "pb/pb_hooks/_a2app_rules.js",
  builtBy: "adapters/adapter-core/scripts/build-pocketbase-core.mjs",
  commit: head.status === 0 ? head.stdout.trim() : null,
  uncommittedChanges: dirty.status === 0 ? dirty.stdout.trim() !== "" : null,
  sha256: `sha256:${createHash("sha256").update(readFileSync(core)).digest("hex")}`,
};
writeFileSync(lockPath, JSON.stringify(lock, null, 2) + "\n");
console.log(`framework.lock.json records the core built from ${lock.core.commit ?? "an unknown commit"}${lock.core.uncommittedChanges ? " (with uncommitted changes)" : ""}`);
