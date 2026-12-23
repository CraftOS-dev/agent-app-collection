#!/usr/bin/env node
/**
 * Put the current files of Agent-App's PocketBase blueprint into the published
 * apps that are on it, and record their hashes.
 *
 *   node tools/agent-app-migrate/sync-system.mjs <app-folder> [...]   (or --all)
 *
 * Run it after an Agent-App release changes the blueprint. It is `agent-app <app>
 * toolkit-sync` for each app; kit.mjs says where Agent-App is looked for. The
 * app's own files are never touched.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { KIT_ID, repoRoot, syncKit } from "./kit.mjs";

const onKit = (app) => {
  const file = join(repoRoot, app, ".a2app", "toolkit.json");
  return existsSync(file) && JSON.parse(readFileSync(file, "utf8")).id === KIT_ID;
};

const named = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const apps = process.argv.includes("--all") ? readdirSync(repoRoot).filter(onKit) : named;
if (apps.length === 0) {
  console.error("usage: sync-system.mjs <app-folder> [...] | --all");
  process.exit(2);
}

for (const app of apps) {
  if (onKit(app)) console.log(`${app}: ${syncKit(join(repoRoot, app)).trim()}`);
  else {
    console.error(`✗ ${app}: not an app on ${KIT_ID}`);
    process.exitCode = 1;
  }
}
