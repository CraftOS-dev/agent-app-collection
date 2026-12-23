/**
 * An app's ownership canon (`.a2app/system-hashes.json`): one hash per system
 * file, as the framework records them. The manifest's hash leaves out the keys
 * an app may edit and covers the rest with sorted keys, so its line endings and
 * formatting are not a change.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const APP_EDITABLE = ["name", "authMode", "appVersion", "modules", "transports", "capabilities"];
const sha = (content) => "sha256:" + createHash("sha256").update(content).digest("hex");

function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortKeys(value[key])]));
}

function sealOf(appDir, rel) {
  const bytes = readFileSync(join(appDir, rel));
  if (rel !== "manifest.json") return sha(bytes);
  const locked = JSON.parse(bytes.toString("utf8"));
  for (const key of APP_EDITABLE) delete locked[key];
  return sha(JSON.stringify(sortKeys(locked)));
}

export function recordCanon(appDir, systemPaths) {
  const canon = Object.fromEntries(systemPaths.map((rel) => [rel, sealOf(appDir, rel)]));
  writeFileSync(join(appDir, ".a2app", "system-hashes.json"), JSON.stringify(canon, null, 2) + "\n");
}
