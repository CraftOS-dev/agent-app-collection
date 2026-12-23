/**
 * blueprint-pocketbase-kit, from this repository's history.
 *
 * The kit is frozen and no longer kept here: new apps use the blueprints of
 * CraftOS-dev/Agent-App. The apps that are still on it need its files as they
 * were at one commit, which these tools read from Git. CraftBot packs the kit
 * from the same commit (app/data/default_agent_app/source.json).
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const KIT_COMMIT = "ed2b37ebe91c4f2fc3c50c16766202fde09ab098";
const KIT = "toolkits/blueprint-pocketbase-kit";
const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
let folder = null;

/** The kit's folder, written to a temporary place that goes when the process ends. */
export function oldKit() {
  if (folder) return folder;
  const git = (...args) => execFileSync("git", ["-C", repo, ...args], { maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "pipe"] });
  let files;
  try {
    files = git("ls-tree", "-r", "-z", "--name-only", KIT_COMMIT, "--", KIT).toString().split("\0").filter(Boolean);
  } catch {
    throw new Error(`this checkout does not have commit ${KIT_COMMIT}: run \`git fetch --unshallow\` (or \`git fetch origin ${KIT_COMMIT}\`)`);
  }
  const root = mkdtempSync(join(tmpdir(), "old-kit-"));
  process.on("exit", () => rmSync(root, { recursive: true, force: true }));
  for (const file of files) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), git("show", `${KIT_COMMIT}:${file}`));
  }
  return (folder = join(root, KIT));
}
