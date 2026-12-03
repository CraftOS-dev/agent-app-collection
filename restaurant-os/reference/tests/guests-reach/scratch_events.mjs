// SCRATCH ONLY: write <app>/events.json from tools/triggers.catalog.json in the
// shape tools/framework.mjs produces, so triggers fire in a scratch copy
// without running the framework conversion (the coordinator runs it).
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const app = process.argv[2];
const cat = JSON.parse(readFileSync(join(app, 'tools', 'triggers.catalog.json'), 'utf8')).triggers;
const old = JSON.parse(readFileSync(join(app, 'events.json'), 'utf8'));
const events = Object.keys(cat).map((k) => {
  const t = cat[k];
  const payload = { request: { type: 'string', required: true, description: "Id of the app's agent request record" } };
  for (const p of Object.keys(t.params || {})) payload[p] = { type: 'string', required: true, description: t.params[p].description || p };
  return { type: k, capability: k, description: t.description, payload, cooldownSeconds: t.cooldown_seconds || 30 };
});
writeFileSync(join(app, 'events.json'), JSON.stringify({ events, conventions: old.conventions }, null, 2) + '\n');
console.log('events.json:', events.map((e) => e.type).join(', '));
