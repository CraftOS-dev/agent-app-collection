/**
 * What an app on Agent-App's PocketBase blueprint is made of: the files these
 * tools write around an app's own code. `migrate.mjs` and `port-kit.mjs` share it.
 *
 * The blueprint itself is not kept in this repository. Its files come from an
 * Agent-App checkout (built: `pnpm install && pnpm -r build`), beside this one or
 * wherever AGENT_APP_DIR says, and its command line puts them into an app.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
export const KIT_ID = "blueprint-pocketbase-react";
export const repoRoot = resolve(here, "..", "..");

/** The Agent-App checkout. */
export function agentApp() {
  const dir = resolve(process.env.AGENT_APP_DIR || join(repoRoot, "..", "Agent-App"));
  const cli = join(dir, "framework", "cli", "dist", "agent-app.js");
  const kit = join(dir, "toolkits", KIT_ID);
  if (!existsSync(kit)) throw new Error(`no ${KIT_ID} in ${dir}: set AGENT_APP_DIR to a checkout of CraftOS-dev/Agent-App`);
  if (!existsSync(cli)) throw new Error(`${dir} is not built: run \`pnpm install && pnpm -r build\` there`);
  return { dir, cli, template: join(kit, "template") };
}

/** The adapter's rules, which measure what an agent is shown. They are a CommonJS
 *  file inside a package of ES modules, so Node cannot load them from there. */
export function kitRules() {
  const module = { exports: {} };
  const file = join(agentApp().template, "pb", "pb_hooks", "_a2app_rules.js");
  new Function("module", "require", readFileSync(file, "utf8"))(module, createRequire(import.meta.url));
  return module.exports;
}

/** Put the blueprint's own files into an app and record their hashes. */
export function syncKit(appDir) {
  writeFileSync(join(appDir, ".a2app", "toolkit.json"), JSON.stringify({ id: KIT_ID }, null, 2) + "\n");
  return execFileSync(process.execPath, [agentApp().cli, appDir, "toolkit-sync"], { encoding: "utf8" });
}

/** A file from app-files/, which becomes the app's own. */
export const appFile = (name) => readFileSync(join(here, "app-files", name), "utf8").replace(/\r\n/g, "\n");

/** craftbot.js; `actions` when the app also uses the services connected in CraftBot. */
export const craftbotJs = (actions) => appFile(actions ? "craftbot-actions.js" : "craftbot.js");

/** Bodies over this need a route of their own; PocketBase takes no more by itself. */
export const BODY_LIMIT = 32 * 1024 * 1024;

/**
 * pb/pb_hooks/operations.js: what runs each declared operation, and what the app
 * asks of its agent.
 *
 *   handlers   [{ name, note, code }]: `note` is the app's own route whose handler
 *              this is ("GET /api/ops/app/guide (ops.pb.js)"), `code` the handler
 *   requests   whether the app asks its agent for anything (events.json)
 *   answering  whether the handlers answer with JSON blobs (a2app_answer.js)
 *   accounts, publicRoutes   source text, where the app needs them
 *   by         a line saying what generates the file, for one that is generated
 */
export function operationsJs({ handlers, requests, answering, accounts, publicRoutes, by }) {
  const out = [];
  out.push(`/// <reference path="../pb_data/types.d.ts" />
/**
 * What runs each operation in operations.json${requests ? ", and what this app asks its\n * agent for" : ""}.
 *${by ? `\n * ${by}\n *` : ""}
 * Each handler is one the app's screens call too, at the route named above it, so
 * a person and an agent run the same code. The adapter has checked the caller and
 * the arguments, and had a person approve a destructive call, before one runs. See
 * "An operation run by a route handler" in reference/blueprint.md.
 */`);
  if (requests) out.push(`const HOOKS = typeof __hooks === "undefined" ? __dirname : __hooks; // plain Node reads this file too`);
  if (answering) out.push("const answering = (e) => require(`${__hooks}/a2app_answer.js`).answering(e);");
  out.push("");
  out.push("module.exports = {");
  if (requests) {
    out.push("  // Declared in events.json: what each may carry and how often it may be asked.");
    out.push("  events: require(`${HOOKS}/../../events.json`).events,");
    out.push("  onTask: (task, a2app) => require(`${__hooks}/agent_requests.js`).follow(task, a2app.app),");
    out.push(`  readOnly: { agent_requests: ["status", "fired_by", "claimed_by", "result", "error"] },`);
    out.push("");
  }
  if (accounts) out.push(accounts, "");
  if (publicRoutes) out.push(publicRoutes, "");
  out.push("  handlers: {");
  handlers.forEach((h, i) => {
    if (i > 0) out.push("");
    if (h.note) out.push(`    // ${h.note}`);
    out.push(`    ${JSON.stringify(h.name)}: ${indented(h.code)},`);
  });
  out.push("  },", "};", "");
  return out.join("\n");
}

/** A handler that answers with a JSON blob, given the event of a2app_answer.js. */
export function answeringHandler(code) {
  const inner = code.match(/^\(e\) => ([^{][\s\S]*)$/);
  return inner && inner[1].includes("(e, ") ? `(e) => ${inner[1].replace("(e, ", "(answering(e), ")}` : `(e) => (${code})(answering(e))`;
}

/** A handler's code, moved in to where it stands, unless it holds a text of several lines. */
function indented(code) {
  const strings = code.match(/`[^`]*`/g) || [];
  return strings.some((s) => s.includes("\n")) ? code : code.replace(/\n(?=[^\n])/g, "\n    ");
}

/** pb/pb_hooks/uploads.pb.js, for operations that take bodies over BODY_LIMIT; or null. */
export function uploadsPbJs(limits) {
  const large = Object.entries(limits).filter(([, bytes]) => bytes > BODY_LIMIT);
  if (large.length === 0) return null;
  const lines = large.map(([name, bytes]) => `routerAdd("POST", "/api/ops/${name}", (e) => require(\`\${__hooks}/_a2app_impl.js\`).runOperation(e, "${name}"), $apis.bodyLimit(${bytes}));`);
  return `/// <reference path="../pb_data/types.d.ts" />
/**
 * Operations that take a large file. PocketBase accepts 32 MB unless a route says
 * otherwise, so these have a route of their own; the operation is run as any other is.
 */
${lines.join("\n")}
`;
}

/** events.json's events, as the adapter reads them: at most 30 of each an hour, 10 seconds apart. */
export function limited(events) {
  return events.map((ev) => {
    const { cooldownSeconds, perHour, ...rest } = ev;
    return { ...rest, cooldownSeconds: Math.max(10, Number(cooldownSeconds) || 0), perHour: perHour || 30 };
  });
}

/** .gitignore: the blueprint's, and what this app adds. */
export function gitignore(own) {
  const kit = readFileSync(join(agentApp().template, ".gitignore"), "utf8").replace(/\r\n/g, "\n").trimEnd();
  const mine = ["ui/*.tsbuildinfo", "logs/", ...own.filter((l) => l !== "ui/*.tsbuildinfo" && l !== "logs/")];
  return `${kit}\n\n# App-specific\n${mine.join("\n")}\n`;
}

/** The manual's two lines on whose files are whose. */
export const OWNERSHIP = [
  "- **System-owned (from Agent-App's `blueprint-pocketbase-react`; never edit):** the files `.a2app/system-hashes.json` lists. In `manifest.json` the name, version and modules are the app's.",
  "- **Agent-owned:** everything else. `pb/pb_hooks/operations.js` names what runs each operation in `operations.json`, `events.json` declares what the app asks its agent for, and `ui/` is the View's source, built into `pb/pb_public/`. `reference/blueprint.md` explains the stack.",
];
