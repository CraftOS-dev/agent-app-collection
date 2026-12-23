/**
 * An app's own code, put onto Agent-App's PocketBase blueprint: what
 * `port-kit.mjs` and `migrate.mjs` both do once they know the app's operations.
 *
 * The app's code, data and screens stay as they are. What changes is what a kit
 * used to provide: its files go, the blueprint's come, and the app gets its own
 * copy of the two things the blueprint does not have (agent_requests.js, the
 * record of what it asked its agent for, and craftbot.js). What an app does in a
 * way of its own is written in APPS below.
 */
import { existsSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { agentApp, appFile, craftbotJs, gitignore, limited, operationsJs, OWNERSHIP, syncKit, uploadsPbJs } from "./kit.mjs";

/** Files of the kits before this one. */
const OLD_FILES = [
  "pb-fetch.mjs", "pb-check.mjs", "pb-build.mjs",
  ...["_a2app.pb.js", "_a2app_impl.js", "_a2app_rules.js", "_a2app_agents.pb.js", "_a2app_agents.js", "a2app_account.html",
    "_compat_lib.js", "_compat_rules.js", "_compat_system.js", "_system.pb.js", "_triggers.pb.js", "_triggers_lib.js",
    "_craftbot_bridge.js", "a2app_routes.pb.js", "cache_control.pb.js", "_a2app_lib.js"].map((f) => `pb/pb_hooks/${f}`),
];

const person = (role, active) => `  // This app keeps its own people and sign-in page.
  accounts: {
    collection: "users",
    person: (r) => ({ role: ${role}, active: ${active} }),
  },`;
const ICS = `  // A calendar feed: the token in its address says whose it is.
  // session/check only says whether a sign-in the page holds is still good.
  publicRoutes: ["/api/ics/{token}", "/api/session/check"],`;

/** What single apps need beside the rest. */
const APPS = {
  "company-os": { accounts: person(`["owner", "admin"].indexOf(r.getString("role")) !== -1 ? "owner" : "member"`, `r.getBool("approved")`) },
  "kanban-online": { accounts: person(`r.getString("role") === "admin" ? "owner" : "member"`, `(r.getString("status") || "active") === "active"`) },
  "ip-manager": { accounts: person(`r.getString("role") === "admin" ? "owner" : "member"`, "true"), publicRoutes: ICS },
  "entertainment-ip-manager": { accounts: person(`r.getString("role") === "admin" ? "owner" : "member"`, "true"), publicRoutes: ICS },
  // In a repository of its own; run port-kit.mjs on a checkout of it.
  netsentry: {
    accounts: person(`r.getString("role") === "admin" ? "owner" : "member"`, "true"),
    publicRoutes: `  // What a new machine and a backup job call before they have a sign-in: enrol.pb.js
  // and backups.pb.js check the token each carries, and the rest holds no secret.
  publicRoutes: [
    "/api/netsentry/hb/{token}", "/api/netsentry/join", "/api/netsentry/whoami",
    "/api/netsentry/sensor/files", "/api/netsentry/sensor/install.sh", "/api/netsentry/sensor/install.ps1",
  ],`,
  },
  "restaurant-os": {
    publicRoutes: `  // Delivery platforms, payment providers and QR pages call these; lib_channels_hook.js checks each.
  publicRoutes: ["/api/channels/hook/{channel}", "/api/channels/hook/{channel}/{action}"],`,
  },
};

export const read = (f) => readFileSync(f, "utf8").replace(/\r\n/g, "\n");
export const write = (f, text) => writeFileSync(f, text);
export const json = (f) => JSON.parse(read(f));

function* files(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", "pb_public", "pb_data", ".git", ".a2app"].includes(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) yield* files(full);
    else yield full;
  }
}

/** The app's own hooks, on what replaces the kit's modules. */
function hookText(text) {
  return text
    .replaceAll("/_triggers_lib.js`).TRIGGER_COLLECTION", "/agent_requests.js`).COLLECTION")
    .replaceAll("/_triggers_lib.js", "/agent_requests.js")
    .replaceAll("/_craftbot_bridge.js", "/craftbot.js")
    .replaceAll("L('_craftbot_bridge')", "L('craftbot')")
    .replaceAll("_craftbot_bridge.callLLM", "craftbot.js callLLM")
    .replaceAll("_craftbot_bridge.llmAvailable", "craftbot.js llmAvailable")
    .replaceAll("so any agent can discover it via GET /api/_ops.", "so any agent finds it in describe.")
    .replaceAll("_triggers_lib", "agent_requests");
}

/**
 * An app that told its agent from a person by the token in the request asks the
 * adapter instead: an agent may hold a credential of its own, and a call that a
 * person approved carries none.
 */
function agentCheck(text) {
  const check = /(?:\/\*\*(?:(?!\*\/)[^])*\*\/\n)?function (isAgent|fromAgent)\(e\) \{\n(?:(?!\n\}\n)[^])*?'X-A2App-Token'(?:(?!\n\}\n)[^])*\n\}\n/;
  if (!check.test(text)) return text;
  text = text
    .replace(check, (_all, name) => `/** True when your AI agent makes the call, one that a person approved included. */
function ${name}(e) {
  const who = require(\`\${__hooks}/_a2app_impl.js\`).caller(e);
  return who !== null && who.agent;
}
`)
    .replace(/\/\*\* The project's agent token[^\n]*\nfunction agentToken\(\) \{\n[^]*?\n\}\n\n/, "");
  text = text.replace(/\n  agentToken: agentToken,/, "");
  // The helper that read the token's header goes too, where nothing else reads one with it.
  const header = /(?:\/\*\*(?:(?!\*\/)[^])*\*\/\n)?function header\(e, name\) \{\n[^]*?\n\}\n\n/;
  const used = text.split("header(e, ").length > 2 || /\n  header: header,/.test(text);
  return used ? text : text.replace(header, "");
}

/** What the comments at the top of those files say about it. */
const AGENT_COMMENTS = [
  ["presents the app's agent token (X-A2App-Token, which the\n *   agent-app CLI sends and pages never see).", "calls with a credential, which pages never hold."],
  ["presents the app's agent token (X-A2App-Token, compared\n *   with APP/.agent-token). It is a principal of its own: ctx.isAgent,", "calls with a credential, which pages never hold. It is a\n *   principal of its own: ctx.isAgent,"],
  ["your AI agent\n *      by X-A2App-Token against APP/.agent-token, or nobody)", "your AI agent\n *      by its credential, or nobody)"],
  ["your AI agent by X-A2App-Token, or nobody)", "your AI agent by its credential, or nobody)"],
  ["unless it presents the app's agent\n * token (X-A2App-Token, which the agent-app CLI sends and pages never see),\n * which makes it your AI agent.", "unless it calls with a credential, which\n * pages never hold: then it is your AI agent."],
  ["your AI agent (X-A2App-Token against\n *      APP/.agent-token) or you (the app's own screens; the platform's\n *      caller check admits only the page's session or the token);", "your AI agent (by its credential) or\n *      you (the app's own screens; the platform's caller check admits only\n *      the page or a credential);"],
  ["unless it presents the app's agent token (X-A2App-Token,\n * which the agent-app CLI sends and pages never see), which makes it your AI\n * agent.", "unless it calls with a credential, which pages never hold:\n * then it is your AI agent."],
  ["unless it presents the app's agent token\n * (X-A2App-Token, which the agent-app CLI sends and pages never see), which\n * makes it your AI agent.", "unless it calls with a credential, which\n * pages never hold: then it is your AI agent."],
];

/** Paths and names in every other text of the app. */
function docText(text) {
  return text
    .replace(/(?<![\w-]|tests\/|\.\/browser\/)frontend\/(?=src|node_modules|index\.html|package|vite|public|dist|tsconfig|\*|\s|`|,|\.|\)|<|$)/gm, "ui/")
    .replace(/(['"])frontend\1, (['"])(src|node_modules|scripts|package\.json)\2/g, "$1ui$1, $2$3$2")
    .replace(/(['"])frontend\1\)/g, "$1ui$1)")
    .replace(/(\$[A-Z]+)\/frontend"/g, '$1/ui"')
    .replace(/--prefix frontend\b/g, "--prefix ui")
    .replaceAll("blueprint-pocketbase-kit", "blueprint-pocketbase-react");
}

/** What an app's documents say about the kit it was on. */
function manualText(text) {
  return text
    .replaceAll("a2app_routes.pb.js", "operations.js")
    .replaceAll("_craftbot_bridge", "craftbot")
    .replaceAll("_triggers_lib", "agent_requests")
    // The page is checked for a newer one each time; the blueprint does it.
    .replace(/`(?:Cache-Control: )?no-store(?:, no-cache, must-revalidate)?`(?: with `Pragma: no-cache` and `Expires: 0`)? \(`(?:cache_control\.pb|_compat_system)\.js`(?:, plus the toolkit's SPA header)?\)/g, "`no-cache` (by the toolkit)")
    .replace(/^- `cache_control\.pb\.js`[^\n]*\n/gm, "")
    .replace(/ `cache_control\.pb\.js`: no-store on the page shell\./g, "")
    .replace(/, and `cache_control\.pb\.js` sets no-store on the document shell/g, "")
    // A route that throws is logged by the blueprint; browsers no longer send their console.
    .replace(/`\[handler-error\] <METHOD> <path>: (?:<message>|…)`/g, "`<METHOD> <path> failed: <message>`")
    .replace(/, `\[handler-error\] …`/g, "")
    .replace(/^ *- \*\*Browser logs:\*\*[^\n]*frontend_console\.log[^\n]*\n/gm, "")
    .replace(/(?:,? and| ) ?(?:the|The) (?:UI )?(?:kit's )?console relay (?:ships|writes) [^\n]*?`logs\/(?:frontend_console\.log)?`(?: \(capped at 2 MB\)|, capped at 2 MB)?(\.?)/g, (all, dot) => (/^ ?(?:,? and)/.test(all) ? dot : ""))
    .replaceAll(", theme bridge, console relay)", ", theme bridge)")
    .replaceAll(", the error boundary, the theme bridge and the console relay.", ", the error boundary and the theme bridge.")
    // An agent may hold a credential of its own beside the app's token.
    .replaceAll("the app's agent token (`X-A2App-Token`)", "a credential (`X-A2App-Token`)")
    .replaceAll("the app's agent token (`.agent-token`, sent as `X-A2App-Token`)", "a credential (`X-A2App-Token`)")
    .replace(/(?:the app's|the agent's|the AI agent's) `\.agent-token` (?:sent as `X-A2App-Token`|\(`X-A2App-Token`, constant-time compare\))(?:,? (?:and )?compared in constant time)?(?: \(`\$security\.equal`\))?/g, "an agent credential (`X-A2App-Token`), which the adapter checks")
    // What the blueprint's page header says now, wherever a document repeats it.
    .replace(/((?:document(?: shell)?|page itself|SPA entry)[^.;\n]{0,60}?)no-store([^.;\n]{0,3}(?:\(toolkit SPA header\)|\(`_compat_system\.js`\)|\(platform `_system\.pb\.js`\))?)/g, (_all, before, after) => `${before}no-cache${after.replace(/\(.*\)$/, "(toolkit)")}`)
    .replaceAll("by the toolkit's SPA header", "by the toolkit")
    .replaceAll("`pb-build.mjs`", "the build")
    .replaceAll("; discoverable at `GET /api/_ops`", "")
    .replace(/,? and `GET \/api\/_ops` lists them/g, "")
    .replace(/ and listed at `GET \/api\/_ops`/g, "")
    .replace(/,? and the console relay\b/g, "")
    .replace(/, console relay\b/g, "");
}

/**
 * Put the app in `dir` on the blueprint.
 *
 *   handlers   [{ name, note, code }], one per operation in operations.json
 *   limits     { operation: bytes } for the bodies its routes allow
 *   answering  whether its handlers answer with JSON blobs
 *   events     what it asks its agent for, as events.json lists them
 */
export function putOnKit(dir, { handlers, limits, answering, events }) {
  const special = APPS[basename(dir)] || {};
  const at = (...p) => join(dir, ...p);
  const hooks = at("pb", "pb_hooks");
  const requests = events.length > 0;
  handlers = handlers.map((h) => ({ ...h, code: hookText(h.code) }));

  for (const f of OLD_FILES) rmSync(at(f), { force: true });
  if (existsSync(at("frontend"))) renameSync(at("frontend"), at("ui"));

  let bridge = false;
  let actions = false;
  for (const f of files(dir)) {
    const rel = f.slice(dir.length + 1).replaceAll("\\", "/");
    if (rel.startsWith("pb/pb_migrations/") || statSync(f).size > 4_000_000 || !/\.(js|mjs|cjs|ts|tsx|css|html|json|md|py|sh|txt|yml)$/.test(f) || rel.endsWith("package-lock.json") || rel === "reference/blueprint.md") continue;
    const was = read(f);
    let text = was;
    if (/^pb\/pb_hooks\//.test(rel) && !/\/(craftbot|operations)\.js$/.test(rel)) {
      if (/_craftbot_bridge|\/craftbot\.js|'craftbot'/.test(was)) bridge = true;
      if (/\.call(Action|Integration)\(/.test(was)) actions = true;
      text = agentCheck(hookText(text));
      for (const [from, to] of AGENT_COMMENTS) text = text.replace(from, to);
    }
    text = docText(text);
    if (rel.endsWith(".md")) text = manualText(text);
    if (text !== was) write(f, text);
  }
  if (handlers.some((h) => h.code.includes("/craftbot.js"))) bridge = true;

  write(join(hooks, "operations.js"), operationsJs({ handlers, requests, answering, accounts: special.accounts, publicRoutes: special.publicRoutes, by: special.by }));
  if (answering) write(join(hooks, "a2app_answer.js"), appFile("a2app_answer.js"));
  else rmSync(join(hooks, "a2app_answer.js"), { force: true });
  const uploads = uploadsPbJs(limits);
  if (uploads) write(join(hooks, "uploads.pb.js"), uploads);
  if (bridge) write(join(hooks, "craftbot.js"), craftbotJs(actions));
  if (requests) {
    write(join(hooks, "agent_requests.js"), appFile("agent_requests.js"));
    write(join(hooks, "agent_requests.pb.js"), appFile("agent_requests.pb.js"));
    write(at("pb", "pb_migrations", "1797984000_agent_requests.js"), appFile("1797984000_agent_requests.js"));
  }
  write(at("events.json"), JSON.stringify({ events: limited(events) }, null, 2) + "\n");

  if (existsSync(at("ui"))) screens(at("ui"));
  documents(dir, at);
  return `${handlers.length} operations${requests ? `, ${events.length} kinds of request` : ""}${bridge ? `, craftbot.js${actions ? " with actions" : ""}` : ""}${uploads ? ", uploads.pb.js" : ""}`;
}

/** The screens stop sending their console to the kit, which kept a log of it. */
function screens(ui) {
  const kit = join(ui, "src", "kit");
  const shell = join(kit, "shell", "Shell.tsx");
  if (!existsSync(shell)) return;
  let text = read(shell);
  for (const gone of [
    /^import \{ (Console|Coverage)Relay \} from '.*';\n/gm,
    /^ {4}const (relay|coverage) = new (Console|Coverage)Relay\(\);\n/gm,
    /^ +(relay|coverage)\.(start|stop)\(\);\n/gm,
  ]) text = text.replace(gone, "");
  text = text.replace(/theme bridge \+ console\n \* relay \+ PB error surfacing/, "theme bridge + PB\n * error surfacing");
  if (/relay/i.test(text)) throw new Error("Shell.tsx still names a relay");
  write(shell, text);
  rmSync(join(kit, "shell", "console-relay.ts"), { force: true });
  rmSync(join(kit, "shell", "coverage-relay.ts"), { force: true });

  const agent = join(kit, "pb", "agent.ts");
  if (!existsSync(agent)) return;
  const was = read(agent);
  const now = was
    .replace(/^ \* `fireAgentTrigger` inserts a row[\s\S]*?the UI can render/m, " * `fireAgentTrigger` creates an `agent_requests` record. The server checks it\n * against events.json (declared name, params, how often) and queues the work for\n * an agent, and `useAgentRequest` follows that record so the UI can render")
    .replace("        trigger,\n        params,\n        status: 'pending',\n        fired_by: 'ui',\n", "        trigger,\n        params,\n")
    .replace("code: raw.response?.code ?? String(raw.status ?? 'error'),", "code: raw.status === 429 ? 'cooldown' : String(raw.status ?? 'error'),");
  if (now === was || now.includes("fired_by: 'ui',") || now.includes("raw.response?.code")) throw new Error("agent.ts is not as expected");
  write(agent, now.replace("response?: { code?: string; message?: string };", "response?: { message?: string };"));
}

function documents(dir, at) {
  // The manual's list of whose files are whose, wherever it stands.
  const manual = at("AGENT_APP.md");
  const lines = read(manual).split("\n");
  const first = lines.findIndex((l) => l.startsWith("- **System-owned"));
  const second = lines.findIndex((l) => l.startsWith("- **Agent-owned"));
  if (first === -1 && second === -1) lines.push("## Files", "", ...OWNERSHIP, "");
  else if (second !== first + 1) throw new Error("the manual's ownership lines are not where they were");
  else lines.splice(first, 2, ...OWNERSHIP);
  write(manual, lines.join("\n"));

  write(at("reference", "blueprint.md"), read(join(agentApp().template, "reference", "blueprint.md")));
  const own = read(at(".gitignore")).split(/^# App-specific$/m)[1] || "";
  write(at(".gitignore"), gitignore(own.split("\n").filter((l) => l.trim() !== "")));
  syncKit(dir);
}
