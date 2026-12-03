// SCRATCH ONLY: declare the safety trigger in the scratch app's events.json (the coordinator's framework.mjs does this for APP).
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const app = process.argv[2];
const require = createRequire(import.meta.url);
const jobs = require(app + '/pb/pb_hooks/jobs_safety.js');
const ev = JSON.parse(readFileSync(app + '/events.json', 'utf8'));
for (const j of jobs) {
  ev.events = ev.events.filter((e) => e.type !== j.job);
  ev.events.push({ type: j.job, capability: j.job, description: j.title, payload: { request: { type: 'string', required: true, description: "Id of the app's agent request record" }, [j.param]: { type: 'string', required: true, description: 'The id of the ' + j.record } }, cooldownSeconds: j.cooldown });
}
writeFileSync(app + '/events.json', JSON.stringify(ev, null, 2));
console.log('events:', ev.events.map((e) => e.type).join(', '));
