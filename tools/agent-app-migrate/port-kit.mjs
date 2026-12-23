#!/usr/bin/env node
/**
 * Move an app from this repository's own PocketBase kit (`blueprint-pocketbase-kit`)
 * to Agent-App's (`blueprint-pocketbase-react`), in place.
 *
 *   node tools/agent-app-migrate/port-kit.mjs <app folder> ...
 *
 * It reads what runs each operation from the old kit's a2app_routes.pb.js;
 * own-code.mjs does the rest. Run it once per app; it refuses an app that has
 * already moved.
 */
import { existsSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { answeringHandler } from "./kit.mjs";
import { json, putOnKit, read } from "./own-code.mjs";

/** The handlers in a2app_routes.pb.js, as operations.js lists them. */
function handlersOf(routes) {
  const handlers = [];
  const limits = {};
  let answering = false;
  for (const part of routes.split(/^(?=routerAdd\()/m).entries()) {
    const [i, block] = part;
    if (i === 0) continue;
    const code = block.replace(/\s*(\n\/\/ .*)?\s*$/, "");
    const open = code.match(/^routerAdd\("POST", "\/api\/ops\/([^"]+)", \(e\) => require\(`\$\{__hooks\}\/_a2app_impl\.js`\)\.op\(e, "([^"]+)", \(ev\) => /);
    if (!open || open[1] !== open[2]) throw new Error(`cannot read this route: ${code.slice(0, 160)}`);
    let rest = code.slice(open[0].length);
    const end = rest.match(/\)\)((?:, \$apis\.gzip\(\))?(?:, \$apis\.bodyLimit\(([\d *]+)\))?)\);$/);
    if (!end) throw new Error(`cannot read the end of ${open[1]}: ${rest.slice(-160)}`);
    if (end[2]) limits[open[1]] = end[2].split("*").reduce((n, part) => n * Number(part), 1);
    rest = rest.slice(0, -end[0].length + 1); // keeps the parenthesis that closes the handler's own call
    const plain = rest.match(/^\(([\s\S]*)\)\(ev\)$/);
    const wrapped = rest.match(/^\(([\s\S]*)\)\(require\(`\$\{__hooks\}\/a2app_answer\.js`\)\.wrap\(ev\)\)$/);
    let handler;
    if (plain) handler = plain[1];
    else if (wrapped) {
      answering = true;
      handler = answeringHandler(wrapped[1]);
    } else if (/^require\(/.test(rest)) handler = `(ev) => ${rest}`;
    else throw new Error(`cannot read the handler of ${open[1]}: ${rest.slice(0, 160)}`);
    const before = routes.slice(0, routes.indexOf(block)).match(/\n\/\/ ([A-Z]+ \/api\/\S+ \([^)\n]+\))\n$/);
    handlers.push({ name: open[1], note: before ? before[1] : null, code: handler });
  }
  return { handlers, limits, answering };
}

function port(dir) {
  const at = (...p) => join(dir, ...p);
  if (json(at(".a2app", "toolkit.json")).id !== "blueprint-pocketbase-kit") throw new Error("it is not on blueprint-pocketbase-kit");
  const operations = json(at("operations.json")).operations;
  const { events } = json(at("events.json"));

  const { handlers, limits, answering } = handlersOf(read(at("pb", "pb_hooks", "a2app_routes.pb.js")));
  const names = handlers.map((h) => h.name);
  const missing = operations.filter((o) => !names.includes(o.name)).map((o) => o.name);
  const extra = names.filter((n) => !operations.some((o) => o.name === n));
  if (missing.length || extra.length) throw new Error(`operations without a handler: ${missing}; handlers without an operation: ${extra}`);

  const answers = answering || existsSync(at("pb", "pb_hooks", "a2app_answer.js"));
  console.log(`${basename(dir)}: ${putOnKit(dir, { handlers, limits, answering: answers, events })}`);
}

const dirs = process.argv.slice(2).map((d) => resolve(d));
if (dirs.length === 0) {
  console.error("usage: node tools/agent-app-migrate/port-kit.mjs <app folder> ...");
  process.exit(1);
}
let failed = 0;
for (const dir of dirs) {
  try {
    port(dir);
  } catch (err) {
    failed++;
    console.error(`${basename(dir)}: ${err.message}`);
  }
}
process.exit(failed ? 1 : 0);
