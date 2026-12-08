/// <reference path="../pb_data/types.d.ts" />
/**
 * Saves write only what the code changed (bug hunt B1). A record read
 * before a nested call (an op that ticks, which fires a trigger and writes
 * an ask on the same record) and saved afterwards would otherwise write
 * back its stale copy of every field. Before every update of the app's
 * records:
 *   - machinery fields (`agent` with the asks, an outreach's `autopilot`)
 *     always keep what is stored: only raw single-key writes change them
 *     (lib_agent.setEntry, lib_autopilot.patch);
 *   - every other field the save did not change (the same as when the
 *     record was read) takes what is stored now.
 */

const GUARDED = ['outreaches', 'people', 'groups', 'replies', 'emails', 'suggestions', 'plans', 'attachments', 'changes', 'settings', 'dnc'];
const MACHINERY = { outreaches: ['agent', 'autopilot'], people: ['agent'], groups: ['agent'], replies: ['agent'] };
const SKIP_TYPES = ['file', 'autodate', 'password'];

function freshen(app, r) {
  const coll = r.collection();
  const name = coll.name;
  if (GUARDED.indexOf(name) < 0) return;
  let cur = null;
  try {
    cur = app.findRecordById(name, r.id);
  } catch {
    return;
  }
  const orig = r.original();
  const machinery = MACHINERY[name] || [];
  const fields = coll.fields;
  for (let i = 0; i < fields.length; i++) {
    const f = fields[i];
    const key = f.getName();
    if (key === 'id' || SKIP_TYPES.indexOf(f.type()) >= 0) continue;
    if (machinery.indexOf(key) >= 0) {
      r.set(key, cur.get(key));
      continue;
    }
    if (orig && r.getString(key) === orig.getString(key)) r.set(key, cur.get(key));
  }
}

module.exports = { freshen: freshen, GUARDED: GUARDED, MACHINERY: MACHINERY };
