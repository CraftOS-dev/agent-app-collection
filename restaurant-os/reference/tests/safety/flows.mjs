// Safety builder: end-to-end flows on a fresh database (node flows.mjs <app dir> <port>).
// Needs the scratch test hooks (testhooks/*.js) and events.json declaring safety_plan_draft.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const app = process.argv[2];
const port = Number(process.argv[3]);
const { client, DEMO } = await import(pathToFileURL(join(app, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port, app });
const base = 'http://127.0.0.1:' + port;
const agentToken = readFileSync(join(app, '.agent-token'), 'utf8').trim();
let pass = 0;
let failed = 0;
const t = (name, ok, info) => {
  if (ok) pass++;
  else failed++;
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '  ' + JSON.stringify(info).slice(0, 600)));
};
const O = { as: 'owner' };
const A = { as: 'agent' };
const tasks = async () => {
  const r = await fetch(base + '/api/_a2app/tasks', { headers: { 'X-A2App-Token': agentToken } });
  const j = await r.json();
  return j.tasks || (j.result && j.result.tasks) || j.items || [];
};
const tasksFor = async (id, job) => (await tasks()).filter((x) => JSON.stringify(x).indexOf(id) >= 0 && JSON.stringify(x).indexOf(job) >= 0);
const H = 3600000;
const iso = (ms) => new Date(ms).toISOString();

/* The outlet's clock. The checklists below are due at 23:50 to 23:58 of
 * today's trading day, readings are checked 5 hours ahead and the cron is
 * asked about the trading day after, so these flows need the outlet's day well
 * under way and far from its 04:00 cutoff, whatever the hour on this machine.
 * The Malaysian outlet keeps its country (rules, certificates) and runs on the
 * fixed-offset zone (no daylight saving, never UTC) where it is nearest midday
 * now: between 10:00 and 14:00 local. Instants are worked out in that zone. */
const FIXED = [
  ['Pacific/Honolulu', -600], ['America/Phoenix', -420], ['America/Mexico_City', -360], ['America/Bogota', -300], ['America/Manaus', -240], ['America/Sao_Paulo', -180], ['America/Noronha', -120],
  ['Africa/Lagos', 60], ['Africa/Johannesburg', 120], ['Asia/Riyadh', 180], ['Asia/Dubai', 240], ['Asia/Karachi', 300], ['Asia/Dhaka', 360], ['Asia/Bangkok', 420], ['Asia/Kuala_Lumpur', 480], ['Asia/Tokyo', 540], ['Australia/Brisbane', 600],
];
const localMin = (off) => (((Date.now() + off * 60000) % 86400000) + 86400000) % 86400000 / 60000;
const [ZONE, OFF] = FIXED.reduce((a, b) => (Math.abs(localMin(b[1]) - 720) < Math.abs(localMin(a[1]) - 720) ? b : a));
const localMs = (day, hhmm) => Date.parse(day + 'T' + hhmm + ':00Z') - OFF * 60000;
const dayAdd = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
console.log('outlet clock: ' + ZONE + ', ' + new Date(Date.now() + OFF * 60000).toISOString().slice(11, 16) + ' local');

/* ------------------------------------------------------------- setup */
const setup = await api.setup({ outlet: { name: 'Bangsar', country: 'MY', region: '14', city: 'Kuala Lumpur', timezone: ZONE } });
const clock0 = await api.op('safety.today', {}, O);
t('the outlet runs on the chosen zone: midday there (10:00 to 14:00)', clock0.time >= '10:00' && clock0.time <= '14:00', clock0.time);
const outlet = setup.outlet.id;
const cookStaff = await api.op('staff.add', { name: 'Kumar Raj', display_name: 'Kumar', role: 'cook', pin: '7310' }, O);
const signup = await api.op('auth.signup', { name: 'Siti Cook', email: 'siti@restaurant.test', password: 'siti-pass-1' }, { as: 'anon' });
t('a local sign-up joins as a cook', signup.member.status === 'active' && signup.member.role.code === 'cook', signup.member);
const COOK = { as: { email: 'siti@restaurant.test', password: 'siti-pass-1' } };
const inv = await api.op('members.invite', { email: 'mona@restaurant.test', name: 'Mona Manager', role: 'manager' }, { as: 'owner', pin: true });
await api.op('auth.accept-invite', { email: 'mona@restaurant.test', code: inv.code, password: 'mona-pass-1' }, { as: 'anon' });
const MGR = { as: { email: 'mona@restaurant.test', password: 'mona-pass-1' } };
await api.op('pin.set', { password: 'mona-pass-1', new_pin: '246813' }, MGR);

/* ---------------------------------------------------- temperature points */
const noLimit = await api.call('temps.point-save', { name: 'Walk-in fridge', kind: 'fridge' }, O);
t('MY has no verified fridge limit: a point needs one (limits_needed)', noLimit.status === 400 && noLimit.body.code === 'limits_needed', noLimit.body);
const fridge = await api.op('temps.point-save', { name: 'Walk-in fridge', kind: 'fridge', max: 5 }, O);
t('fridge point: max 5, min null, bounds max, every 240 min', fridge.max === 5 && fridge.min === null && fridge.bounds === 'max' && fridge.every_min === 240 && fridge.unit === 'c', fridge);
const hot = await api.op('temps.point-save', { name: 'Bain marie', kind: 'hot_hold', min: 63 }, O);
t('hot hold point: min 63', hot.min === 63 && hot.max === null && hot.bounds === 'min', hot);
const agentPoint = await api.op('temps.point-save', { name: 'Bar fridge', kind: 'fridge', max: 5 }, A);
t('your AI agent may set up a point', agentPoint.id && agentPoint.name === 'Bar fridge', agentPoint);

/* ------------------------------------------------------------ checklists */
const starters = await api.op('checklists.starters', {}, O);
const opening = starters.starters.find((s) => s.key === 'opening');
t('starters fill in the outlet fridges', opening.items.filter((i) => i.kind === 'temp').length === 2 && opening.items.some((i) => i.point === fridge.id), opening.items);
const clOpen = await api.op('checklists.save', { name: opening.name, kind: 'opening', due: '23:50', items: opening.items }, O);
t('a person saves a live checklist', clOpen.status === 'active' && clOpen.items.length === opening.items.length && clOpen.items.every((i) => /^[a-z0-9]{3,12}$/.test(i.id)), clOpen);
const today = (await api.op('safety.today', {}, O)).day;
await api.op('test.safety-set', { collection: 'checklists', id: clOpen.id, fields: JSON.stringify({ active_from: today }) }, O);
const draft = await api.op('checklists.save', { name: 'Allergen briefing', kind: 'custom', items: [{ text: 'Briefed the team on today\'s allergens', kind: 'check' }], status: 'active' }, A);
t('your AI agent saves checklists as drafts only', draft.status === 'draft' && draft.agent_made === true, draft);
const agentAct = await api.call('checklists.activate', { checklist: draft.id }, A);
t('your AI agent cannot make a checklist live', agentAct.status === 403 && agentAct.body.code === 'agent_not_permitted', agentAct.body);
const agentLive = await api.call('checklists.save', { checklist: clOpen.id, name: 'Changed' }, A);
t('your AI agent cannot change a live checklist', agentLive.status === 409 && agentLive.body.code === 'live_checklist', agentLive.body);
let td = await api.op('safety.today', {}, O);
const row = td.checklists.find((c) => c.checklist === clOpen.id);
t('the opening checklist is due today (todo)', row && row.state === 'todo' && row.run === '' && row.total === opening.items.length, td.checklists);

/* ----------------------------------------------- the cook does the run */
const run = await api.op('runs.start', { checklist: clOpen.id }, COOK);
t('runs.start opens today\'s run', run.status === 'open' && run.day === today && run.editable === true && run.items.length === opening.items.length, run);
const again = await api.op('runs.start', { checklist: clOpen.id }, COOK);
t('a second start returns the same run', again.id === run.id, again.id);
const items = run.items;
const fridgeItem = items.find((i) => i.point === fridge.id);
const checks = items.filter((i) => i.kind === 'check');
const out1 = await api.call('runs.answer', { run: run.id, item: fridgeItem.id, value: 9 }, COOK);
t('an out of range reading needs a corrective action (409 action_needed with presets)', out1.status === 409 && out1.body.code === 'action_needed' && out1.body.data.actions.indexOf('moved') >= 0, out1.body);
const out2 = await api.op('runs.answer', { run: run.id, item: fridgeItem.id, value: 9, action_code: 'moved' }, COOK);
t('with the action it is saved, logged on the point, not ok', out2.answer.ok === false && out2.answer.action === 'Moved the food to another unit' && out2.log && out2.log.run === run.id && out2.log.ok === false, out2.answer);
const no1 = await api.call('runs.answer', { run: run.id, item: checks[0].id, value: 'no' }, COOK);
t('a check that says no needs a corrective action', no1.status === 409 && no1.body.code === 'action_needed', no1.body);
const early = await api.call('runs.sign', { run: run.id }, COOK);
t('signing with items unanswered is refused', early.status === 409 && early.body.code === 'unanswered', early.body);
for (const it of items) {
  if (it.id === fridgeItem.id) continue;
  const v = it.kind === 'check' ? (it.id === checks[0].id ? 'no' : 'yes') : it.kind === 'temp' ? 3 : it.kind === 'note' ? 'All fine' : '';
  if (it.kind === 'photo') continue;
  await api.op('runs.answer', Object.assign({ run: run.id, item: it.id, value: v }, it.id === checks[0].id ? { action: 'Restocked the soap' } : {}), COOK);
}
const agentSign = await api.call('runs.sign', { run: run.id }, A);
t('your AI agent cannot sign a run', agentSign.status === 403 && agentSign.body.code === 'agent_not_permitted', agentSign.body);
const agentAns = await api.call('runs.answer', { run: run.id, item: checks[1].id, value: 'yes' }, A);
t('your AI agent cannot answer a run', agentAns.status === 403, agentAns.body);
const signed = await api.op('runs.sign', { run: run.id }, COOK);
t('the cook signs: done, signed, by name', signed.status === 'done' && signed.signed === true && signed.staff === 'Siti Cook' && signed.problems === 2, signed);
const locked = await api.call('runs.answer', { run: run.id, item: checks[1].id, value: 'no', action: 'x' }, COOK);
t('a signed run is locked (run_locked)', locked.status === 409 && locked.body.code === 'run_locked', locked.body);
const relock = await api.call('runs.sign', { run: run.id }, COOK);
t('signing again is refused', relock.status === 409, relock.body);
const ann = await api.op('runs.annotate', { run: run.id, text: 'Fridge door seal replaced at 15:00' }, MGR);
t('annotations are allowed after signing', ann.annotations.length === 1 && ann.annotations[0].by === 'Mona Manager' && ann.status === 'done', ann.annotations);
const agentAnn = await api.call('runs.annotate', { run: run.id, text: 'x' }, A);
t('your AI agent cannot annotate a run', agentAnn.status === 403, agentAnn.body);
td = await api.op('safety.today', {}, O);
t('Today shows it done', td.checklists.find((c) => c.checklist === clOpen.id).state === 'done' && td.counts.done === 1, td.checklists);
const notes = await api.op('notifications.list', {}, O);
t('managers are told about the out of range reading', (notes.items || notes.notifications || []).some((n) => n.kind === 'safety_temp'), notes);

/* --------------------------------------------------- temperature logs */
const tl1 = await api.call('temps.log', { point: fridge.id, value: 7.5 }, COOK);
t('temps.log out of range without action: 409', tl1.status === 409 && tl1.body.code === 'action_needed' && tl1.body.data.max === 5, tl1.body);
const tl2 = await api.op('temps.log', { point: fridge.id, value: 7.5, action: 'Door left open, closed it' }, COOK);
t('temps.log with an action saves', tl2.ok === false && tl2.action === 'Door left open, closed it' && tl2.staff === 'Siti Cook', tl2);
const tl3 = await api.op('temps.log', { point: fridge.id, value: 4 }, COOK);
t('a reading in range needs nothing', tl3.ok === true && tl3.action === '', tl3);
const hotLow = await api.call('temps.log', { point: hot.id, value: 55 }, COOK);
t('hot holding below its min needs an action (hot presets)', hotLow.status === 409 && hotLow.body.data.actions.indexOf('reheated') >= 0, hotLow.body);
const agentLog = await api.call('temps.log', { point: fridge.id, value: 3 }, A);
t('your AI agent cannot log a reading', agentLog.status === 403 && agentLog.body.code === 'agent_not_permitted', agentLog.body);
const tAnn = await api.op('temps.annotate', { log: tl2.id, text: 'Rechecked at 4 C' }, MGR);
t('a log takes an annotation; its value never changes', tAnn.value === 7.5 && tAnn.ok === false && tAnn.annotations.length === 1, tAnn);
const agentTAnn = await api.call('temps.annotate', { log: tl2.id, text: 'x' }, A);
t('your AI agent cannot annotate a log', agentTAnn.status === 403, agentTAnn.body);
const catalog = JSON.parse(readFileSync(join(app, 'tools', 'operations.catalog.json'), 'utf8')).operations.map((o) => o.name);
t('no operation edits or deletes a log or a run', !catalog.some((n) => /^(temps|runs)\.(update|edit|delete|remove)/.test(n)), catalog.filter((n) => n.startsWith('temps.') || n.startsWith('runs.')));
const logs = await api.op('temps.logs', { point: fridge.id }, O);
t('temps.logs lists the point readings oldest first', logs.logs.length === 3 && logs.logs[0].value === 9 && logs.out === 2, logs.logs.map((l) => l.value));
const pts = await api.op('temps.points', {}, O);
t('the fridge is in range now (ok); out_today 2', pts.points.find((p) => p.id === fridge.id).state === 'ok' && pts.points.find((p) => p.id === fridge.id).out_today === 2, pts.points.find((p) => p.id === fridge.id));

const p4 = await api.op('test.safety-today', { at: iso(Date.now() + 4 * H + 10 * 60000) }, O);
const p5 = await api.op('test.safety-today', { at: iso(Date.now() + 5 * H) }, O);
t('every 4 hours: a reading is due 4 h after the last one, overdue (late) past the grace', p4.day === today && p5.day === today && p4.points.find((p) => p.id === fridge.id).state === 'due' && p5.points.find((p) => p.id === fridge.id).state === 'late', [p4.day, p4.points.find((p) => p.id === fridge.id).state, p5.points.find((p) => p.id === fridge.id).state]);
const hotOut = await api.op('temps.log', { point: hot.id, value: 58, action_code: 'reheated' }, COOK);
const rc = await api.op('test.safety-today', { at: iso(Date.now() + 20 * 60000) }, O);
const rc2 = await api.op('test.safety-today', { at: iso(Date.now() + 65 * 60000) }, O);
t('after an out of range reading a recheck is due in 30 minutes, then overdue', hotOut.ok === false && rc.points.find((p) => p.id === hot.id).state === 'recheck' && rc2.day === today && rc2.points.find((p) => p.id === hot.id).state === 'late', [rc.points.find((p) => p.id === hot.id).state, rc2.day, rc2.points.find((p) => p.id === hot.id).state]);
await api.op('temps.log', { point: hot.id, value: 70 }, COOK);

/* --------------------------------------------------- kitchen device */
const kd = await api.device('kitchen');
const lockedDev = await api.call('safety.today', {}, { as: 'device:kitchen' });
t('a kitchen screen with nobody switched in: 401 device_locked', lockedDev.status === 401 && lockedDev.body.code === 'device_locked', lockedDev.body);
const un = await api.unlock('kitchen', cookStaff.id, '7310');
t('the cook switches in by PIN', un.status === 200, un.body);
const devToday = await api.op('safety.today', {}, { as: 'device:kitchen' });
t('the cook reads Today on the kitchen screen', devToday.outlet === outlet && devToday.checklists.length >= 1, devToday.counts);
const devLog = await api.op('temps.log', { point: hot.id, value: 68 }, { as: 'device:kitchen' });
t('the cook logs a reading on the device (by name)', devLog.ok === true && devLog.staff === 'Kumar', devLog);
const clClose = await api.op('checklists.save', { name: 'Closing checks', kind: 'closing', due: '23:55', items: [{ text: 'Floors cleaned', kind: 'check' }, { text: 'Hot hold', kind: 'temp', point: hot.id }] }, O);
await api.op('test.safety-set', { collection: 'checklists', id: clClose.id, fields: JSON.stringify({ active_from: today }) }, O);
const devRun = await api.op('runs.start', { checklist: clClose.id }, { as: 'device:kitchen' });
t('the cook opens a run on the device', devRun.status === 'open' && devRun.started_by === 'Kumar', devRun);
const devSet = await api.call('safety.settings-save', { unit: 'f' }, { as: 'device:kitchen' });
t('settings are not changed from a device', devSet.status === 403, devSet.body);
const cookSet = await api.call('checklists.save', { name: 'Mine', items: [{ text: 'x', kind: 'check' }] }, COOK);
t('a cook cannot edit checklist templates (safety full)', cookSet.status === 403, cookSet.body);

const clPhoto = await api.op('checklists.save', { name: 'Kitchen photo', kind: 'custom', due: '23:57', items: [{ text: 'Kitchen at close', kind: 'photo', required: true }] }, O);
await api.op('test.safety-set', { collection: 'checklists', id: clPhoto.id, fields: JSON.stringify({ active_from: today }) }, O);
const pr0 = await api.op('runs.start', { checklist: clPhoto.id }, COOK);
const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360f8cfc00000030101009f4fe7e50000000049454e44ae426082', 'hex');
const fd = new FormData();
fd.append('run', pr0.id);
fd.append('item', pr0.items[0].id);
fd.append('photo', new Blob([png], { type: 'image/png' }), 'close.png');
await api.op('auth.me', {}, COOK);
const tokCook = api.tokens.get('siti@restaurant.test');
const up = await fetch(base + '/api/ops/runs/answer', { method: 'POST', headers: { authorization: tokCook, Origin: base }, body: fd });
const upBody = await up.json();
const photoName = upBody.answer && upBody.answer.value;
t('a photo item takes an uploaded photo', up.status === 200 && typeof photoName === 'string' && photoName.endsWith('.png'), upBody);
const ph = await fetch(base + '/api/ops/runs/photo?run=' + pr0.id + '&name=' + encodeURIComponent(photoName), { headers: { authorization: tokCook, Origin: base } });
t('the photo is served to people (protected)', ph.status === 200 && (ph.headers.get('content-type') || '').startsWith('image/png'), ph.status);
const phAgent = await api.op('runs.photo', { run: pr0.id, name: photoName }, A);
t('your AI agent gets the photo path', typeof phAgent.path === 'string' && phAgent.path.endsWith('.png'), phAgent);
await api.op('runs.sign', { run: pr0.id }, COOK);

/* -------------------------------------------------- missed by the cron */
const clClean = await api.op('checklists.save', { name: 'Daily cleaning', kind: 'cleaning', due: '23:58', items: [{ text: 'Boards sanitised', kind: 'check' }] }, O);
await api.op('test.safety-set', { collection: 'checklists', id: clClean.id, fields: JSON.stringify({ active_from: today }) }, O);
const dueMs = localMs(today, '23:58');
const at1 = await api.op('test.safety-today', { at: iso(dueMs + 30 * 60000) }, O);
t('past its due time (00:28, before the 04:00 cutoff) it is late on the same trading day', at1.day === today && at1.checklists.find((c) => c.checklist === clClean.id).state === 'late', at1.checklists.map((c) => [c.name, c.state]));
const at0 = await api.op('test.safety-today', { at: iso(dueMs - 60 * 60000) }, O);
t('before its due time it is to do', at0.checklists.find((c) => c.checklist === clClean.id).state === 'todo', at0.checklists.map((c) => [c.name, c.state]));
const at2 = await api.op('test.safety-today', { at: iso(dueMs + 5 * 3600000) }, O);
t('after the cutoff a new trading day starts: due again, to do', at2.day !== today && at2.checklists.find((c) => c.checklist === clClean.id).state === 'todo', { day: at2.day, rows: at2.checklists.map((c) => [c.name, c.state]) });
const before = await api.op('test.safety-cron', { what: 'missed' }, O);
t('the cron marks nothing while the day is on', before.n === 0, before);
const later = iso(localMs(dayAdd(today, 1), '12:00')); // midday of the next trading day: only today is over
const cron1 = await api.op('test.safety-cron', { what: 'missed', at: later }, O);
const missed = await api.op('runs.list', { status: 'missed', from: today, to: today }, O);
t('after the day: the open run and the unopened checklist are missed', cron1.n === 2 && missed.runs.length === 2 && missed.runs.some((r) => r.checklist === clClean.id) && missed.runs.some((r) => r.id === devRun.id), { cron1, runs: missed.runs.map((r) => [r.name, r.status]) });
const cron2 = await api.op('test.safety-cron', { what: 'missed', at: later }, O);
t('running the cron again marks nothing more', cron2.n === 0, cron2);
const done = await api.op('runs.get', { run: run.id }, O);
t('the signed run stays done', done.status === 'done', done.status);
const lateAns = await api.call('runs.answer', { run: devRun.id, item: devRun.items[0].id, value: 'yes' }, COOK);
t('a missed run is closed (run_missed)', lateAns.status === 409 && lateAns.body.code === 'run_missed', lateAns.body);
const why = await api.op('runs.annotate', { run: devRun.id, text: 'Closing team short staffed' }, MGR);
t('a manager annotates the missed run', why.annotations.length === 1 && why.status === 'missed', why);
const n2 = await api.op('notifications.list', {}, O);
t('administrators are told about missed checklists', (n2.items || n2.notifications || []).filter((n) => n.kind === 'safety_missed').length === 2, (n2.items || n2.notifications || []).map((n) => n.kind));

/* --------------------------------------------------------------- HACCP */
const ask1 = await api.op('haccp.draft', { note: 'We serve raw fish' }, O);
t('Draft with agent fires the job once', ask1.asked === true && ask1.ask && ask1.ask.open === true, ask1);
const ask2 = await api.op('haccp.draft', {}, O);
t('a second click while it is open fires nothing', ask2.asked === false && ask2.open === true, ask2);
const fired = await tasksFor(outlet, 'safety_plan_draft');
t('one task on the task plane', fired.length === 1, fired.length);
const agentDraftCall = await api.call('haccp.draft', {}, A);
t('your AI agent does not fire its own job', agentDraftCall.status === 403, agentDraftCall.body);
const ctxRead = await api.op('haccp.context', {}, A);
t('haccp.context gives the standard steps and the rules', ctxRead.standard.length === 10 && ctxRead.temp_points.length === 3 && ctxRead.outlet.country === 'MY', { steps: ctxRead.standard.length });
const pts2 = ctxRead.standard.map((s) => Object.assign({}, s));
const saved = await api.op('haccp.save', { points: JSON.stringify(pts2), note: 'Limits for cold storage are not in the rules for Malaysia' }, A);
t('the agent saves a draft', saved.status === 'draft' && saved.made_kind === 'agent' && saved.version === 1, saved);
const hg = await api.op('haccp.get', {}, O);
t('the ask is closed by the save; the draft has gaps', hg.ask.open === false && hg.ask.outcome === 'done' && hg.draft !== null && hg.draft.gaps.length > 0 && hg.active === null, { ask: hg.ask, gaps: hg.draft && hg.draft.gaps });
const ag = await api.call('haccp.activate', {}, A);
t('your AI agent cannot activate a plan', ag.status === 403, ag.body);
const cookAct = await api.call('haccp.activate', {}, COOK);
t('a cook cannot activate a plan', cookAct.status === 403, cookAct.body);
const inc = await api.call('haccp.activate', {}, { as: MGR.as, pin: '246813' });
t('activation needs every CCP limit (plan_incomplete)', inc.status === 409 && inc.body.code === 'plan_incomplete', inc.body);
const filled = hg.draft.points.map((s) => (s.ccp && s.limit === '' ? Object.assign({}, s, { limit: 'Our limit: see the manual' }) : s));
await api.op('haccp.save', { points: JSON.stringify(filled) }, MGR);
const noPin = await api.call('haccp.activate', {}, MGR);
t('activation needs the approval PIN', noPin.status === 400 || noPin.status === 403 || noPin.status === 401, noPin.body);
const act = await api.op('haccp.activate', {}, { as: MGR.as, pin: '246813' });
t('a manager activates the plan', act.status === 'active' && act.activated_by === 'Mona Manager', act);
const hg2 = await api.op('haccp.get', {}, O);
t('the plan is active, no draft left', hg2.active && hg2.active.version === 1 && hg2.draft === null, hg2);
const v2 = await api.op('haccp.save', { standard: true }, O);
t('a new draft from the standard steps is version 2', v2.version === 2 && v2.made_kind === 'standard' && v2.status === 'draft', v2.version);
await api.op('haccp.discard', {}, O);

/* ------------------------------------------------------- certificates */
const certs0 = await api.op('certificates.list', {}, O);
t('Malaysia: staff without typhoid and food handler certificates are listed', certs0.missing.some((m) => m.staff === cookStaff.id && m.kind === 'typhoid') && certs0.kinds.some((k) => k.kind === 'halal'), certs0.missing);
const now = new Date();
const dayStr = (d) => d.toISOString().slice(0, 10);
const issued = new Date(Date.UTC(now.getUTCFullYear() - 3, now.getUTCMonth(), now.getUTCDate() + 20));
const ty = await api.op('certificates.save', { kind: 'typhoid', staff: cookStaff.id, number: 'TY-001', issued: dayStr(issued) }, O);
t('typhoid expiry follows from issued (36 months)', ty.expires === dayStr(new Date(Date.UTC(issued.getUTCFullYear() + 3, issued.getUTCMonth(), issued.getUTCDate()))) && ty.state === 'soon', ty);
const tdc = await api.op('safety.today', {}, O);
t('Today lists the certificate running out (with days left)', tdc.certificates.some((c) => c.id === ty.id && c.days_left > 0 && c.days_left <= 30 && c.staff_name === 'Kumar'), tdc.certificates);
const noStaff = await api.call('certificates.save', { kind: 'typhoid' }, O);
t('a staff kind needs staff', noStaff.status === 400, noStaff.body);
const lic = await api.op('certificates.save', { kind: 'premises_licence', number: 'DBKL-77', expires: dayStr(new Date(Date.now() + 40 * 86400000)) }, A);
t('your AI agent may record a certificate', lic.agent_made === true && lic.state === 'valid', lic);
const c1 = await api.op('test.safety-cron', { what: 'certs' }, O);
const c2 = await api.op('test.safety-cron', { what: 'certs' }, O);
const nc = (await api.op('notifications.list', {}, O)).notifications || [];
t('expiry notice once 30 days ahead (typhoid only)', c1.n === 1 && c2.n === 0 && nc.filter((n) => n.kind === 'safety_cert_soon').length === 1, { c1, c2, kinds: nc.map((n) => n.kind) });
const c3 = await api.op('test.safety-cron', { what: 'certs', at: iso(Date.now() + 11 * 86400000) }, O);
t('the licence gets its notice once it is 30 days out', c3.n === 1, c3);
const c4 = await api.op('test.safety-cron', { what: 'certs', at: iso(Date.now() + 25 * 86400000) }, O);
t('the typhoid certificate expired: one expired notice', c4.n === 1, c4);
const c5 = await api.op('test.safety-cron', { what: 'certs', at: iso(Date.now() + 26 * 86400000) }, O);
t('nothing more after that', c5.n === 0, c5);
const renew = await api.op('certificates.save', { certificate: ty.id, issued: dayStr(now), expires: dayStr(new Date(Date.now() + 3 * 365 * 86400000)) }, O);
t('a renewal restarts the reminders', renew.state === 'valid', renew);
const arch = await api.call('certificates.archive', { certificate: lic.id }, A);
t('your AI agent cannot archive a certificate', arch.status === 403, arch.body);

/* ------------------------------------------------------- labels (ops) */
const gb = await api.op('outlets.add', { name: 'Soho', country: 'GB', code: 'LDN1' }, O);
const gbRules = await api.op('safety.rules', { outlet: gb.id }, O);
t('GB rules: fridge 8 C verified with a source', gbRules.temps.fridge.max.c === 8 && gbRules.temps.fridge.max.verified === true && gbRules.sources.length > 0, gbRules.temps);
const gbFridge = await api.op('temps.point-save', { outlet: gb.id, name: 'Reach-in', kind: 'fridge' }, O);
t('GB: a fridge takes the country limit (8 C)', gbFridge.max === 8, gbFridge);
const sauce = await api.op('stock-edit.add', { name: 'Tomato sauce', count_unit: 'kg', kind: 'prep', allergens: JSON.stringify(['celery']), outlet }, O);
const life = await api.op('labels.shelf-life-save', { stock_item: sauce.id, hours: 4, storage: 'Hot hold' }, A);
t('your AI agent may set a shelf life', life.hours === 4 && life.basis === 'hours', life);
const life3 = await api.op('labels.shelf-life-save', { stock_item: sauce.id, days: 3, storage: 'Walk-in fridge' }, O);
t('a shelf life in days', life3.basis === 'days' && life3.hours === 72, life3);
const pv = await api.op('labels.preview', { outlet: gb.id, stock_item: sauce.id, shelf_life: life.id, made_at: '2026-10-24T22:00:00Z' }, O);
t('across the end of daylight saving in London: 23:00 BST + 4 h = 02:00 GMT', pv.use_by.startsWith('2026-10-25 02:00') && pv.made_local.time === '23:00' && pv.use_by_local.day === '2026-10-25' && pv.use_by_local.time === '02:00' && pv.allergens[0] === 'Celery', pv);
const pv2 = await api.op('labels.preview', { outlet: gb.id, stock_item: sauce.id, shelf_life: life3.id, made_at: '2026-03-28T10:00:00Z' }, O);
t('days across the start of daylight saving: day 1 is 28 Mar, used by 30 Mar 23:59 BST', pv2.use_by.startsWith('2026-03-30 22:59') && pv2.use_by_local.time === '23:59' && pv2.use_by_local.day === '2026-03-30', pv2);
const pv3 = await api.op('labels.preview', { stock_item: sauce.id, shelf_life: life.id, made_at: iso(localMs('2026-11-19', '23:30')) }, O);
t('across midnight at the outlet (' + ZONE + '): 23:30 + 4 h = 03:30 the next day', pv3.made_local.day === '2026-11-19' && pv3.made_local.time === '23:30' && pv3.use_by_local.day === '2026-11-20' && pv3.use_by_local.time === '03:30', pv3);
const pr = await api.op('labels.print', { stock_item: sauce.id, shelf_life: life3.id, copies: 3, qty: '2 kg' }, COOK);
const lg = await api.op('labels.get', { batch: pr.batch }, COOK);
t('labels.print keeps one record with copies; labels.get has local times', pr.copies === 3 && lg.labels.length === 1 && lg.labels[0].copies === 3 && lg.labels[0].staff === 'Siti Cook' && lg.labels[0].use_by_local.time === '23:59', lg);
const agentPrint = await api.call('labels.print', { stock_item: sauce.id }, A);
t('your AI agent cannot print labels', agentPrint.status === 403, agentPrint.body);
for (const [name, zone, made, hours, basis, day, time] of [
  ['New York, end of daylight saving: 24 h from 23:00 EDT is 22:00 EST', 'America/New_York', '2026-11-01T03:00:00Z', 24, 'hours', '2026-11-01', '22:00'],
  ['New York, 7 days (FDA day 1 = the day made)', 'America/New_York', '2026-11-19T15:00:00Z', 168, 'days', '2026-11-25', '23:59'],
  ['Sydney, start of daylight saving: 3 h from 01:00 AEST is 05:00 AEDT', 'Australia/Sydney', '2026-10-03T15:00:00Z', 3, 'hours', '2026-10-04', '05:00'],
  ['Kuala Lumpur, 1 day made at 23:30 is used by 23:59 the same day', 'Asia/Kuala_Lumpur', '2026-11-19T15:30:00Z', 24, 'days', '2026-11-19', '23:59'],
]) {
  const r = await api.op('test.safety-useby', { zone, made, hours, basis }, O);
  t(name, r.local.day === day && r.local.time === time, r);
}

/* ------------------------------------------------- allergen matrix */
const us = await api.op('outlets.add', { name: 'Brooklyn', country: 'US', region: 'NY', timezone: 'America/New_York', taxes: [{ class: 'food', name: 'Sales tax', label: 'Tax', rate_bp: 888 }, { class: 'drink', name: 'Sales tax', label: 'Tax', rate_bp: 888 }] }, O);
const jp = await api.op('outlets.add', { name: 'Shibuya', country: 'JP' }, O);
const usRules = await api.op('safety.rules', { outlet: us.id }, O);
t('US: unit f, fridge 41 F, 7 day date marking', usRules.unit === 'f' && usRules.temps.fridge.max.f === 41 && usRules.labels.max_days === 7, usRules);
const add = (name, allergens) => api.op('stock-edit.add', { name, count_unit: 'kg', allergens: JSON.stringify(allergens), outlet }, O);
const flour = await add('Wheat flour', ['gluten', 'wheat']);
const butter = await add('Butter', ['milk']);
const egg = await add('Eggs', ['eggs']);
const prawn = await add('Prawns', ['crustaceans', 'shrimp']);
const soy = await add('Soy sauce', ['soy', 'wheat', 'gluten']);
const pan = await api.op('items.add', { name: 'Pancakes', category: 'Desserts', price: '12.00' }, O);
const toast = await api.op('items.add', { name: 'Prawn toast', category: 'Starters', price: '15.00', allergens: JSON.stringify(['sesame']) }, O);
const salad = await api.op('items.add', { name: 'Green salad', category: 'Starters', price: '9.00', allergens: JSON.stringify(['mustard']) }, O);
const L = (id, qty) => ({ stock_item: id, qty, unit: 'kg' });
await api.op('recipes.save', { item: pan.id, lines: JSON.stringify([L(flour.id, 0.1), L(butter.id, 0.02), L(egg.id, 0.05)]), outlet }, O);
await api.op('recipes.save', { item: toast.id, lines: JSON.stringify([L(prawn.id, 0.08), L(flour.id, 0.05), L(soy.id, 0.01)]), outlet }, O);
const pnut = await add('Peanuts', ['peanuts']);
const baseR = await api.op('recipes.save', { name: 'Peanut sauce', yield_qty: 1, yield_unit: 'kg', lines: JSON.stringify([L(pnut.id, 0.5), L(soy.id, 0.05)]) }, O);
const satay = await api.op('items.add', { name: 'Satay', category: 'Starters', price: '14.00' }, O);
await api.op('recipes.save', { item: satay.id, lines: JSON.stringify([{ recipe: baseR.recipe ?? baseR.id, qty: 0.08, unit: 'kg' }]), outlet }, O);
const expect = {
  eu14: { Satay: { codes: ['gluten', 'peanuts', 'soy'], other: ['wheat'] }, Pancakes: { codes: ['eggs', 'gluten', 'milk'], other: ['wheat'] }, 'Prawn toast': { codes: ['crustaceans', 'gluten', 'sesame', 'soy'], other: ['shrimp', 'wheat'] }, 'Green salad': { codes: ['mustard'], other: [] } },
  us9: { Satay: { codes: ['peanuts', 'soy', 'wheat'], other: ['gluten'] }, Pancakes: { codes: ['eggs', 'milk', 'wheat'], other: ['gluten'] }, 'Prawn toast': { codes: ['crustaceans', 'sesame', 'soy', 'wheat'], other: ['gluten', 'shrimp'] }, 'Green salad': { codes: [], other: ['mustard'] } },
  jp: { Satay: { codes: ['peanuts', 'soy', 'wheat'], other: ['gluten'] }, Pancakes: { codes: ['eggs', 'milk', 'wheat'], other: ['gluten'] }, 'Prawn toast': { codes: ['sesame', 'shrimp', 'soy', 'wheat'], other: ['crustaceans', 'gluten'] }, 'Green salad': { codes: [], other: ['mustard'] } },
};
for (const [o, list] of [[gb.id, 'eu14'], [us.id, 'us9'], [jp.id, 'jp']]) {
  const m = await api.op('allergens.matrix', { outlet: o }, O);
  const known = new Set(m.allergens.map((a) => a.code));
  let ok = m.list === list && m.allergens.length === { eu14: 14, us9: 9, jp: 29 }[list];
  const got = {};
  for (const r of m.rows) {
    const codes = r.contains.filter((c) => known.has(c)).sort();
    got[r.name] = { codes, other: r.other.slice().sort() };
    const e = expect[list][r.name];
    if (!e || JSON.stringify(e.codes) !== JSON.stringify(codes) || JSON.stringify(e.other) !== JSON.stringify(r.other.slice().sort())) ok = false;
  }
  t('allergen matrix matches the hand-checked fixture (' + list + '), a base sub-recipe rolled up', ok && m.rows.length === 4, got);
}
const grp = await api.op('modifiers.add-group', { name: 'Extras', min: 0, max: 2, outlet: gb.id, options: JSON.stringify([{ name: 'Sesame drizzle', price: '1.00', allergens: ['sesame'] }]) }, O);
await api.op('items.update', { item: pan.id, modifier_groups: JSON.stringify([grp.id]) }, O);
const mg = await api.op('allergens.matrix', { outlet: gb.id }, O);
t('an allergen that only comes with an option is shown apart', JSON.stringify(mg.rows.find((r) => r.name === 'Pancakes').options) === JSON.stringify({ sesame: ['Sesame drizzle'] }) && mg.rows.find((r) => r.name === 'Pancakes').codes.sesame === undefined, mg.rows.find((r) => r.name === 'Pancakes'));
const toastRow = mg.rows.find((r) => r.name === 'Prawn toast');
t('sources per cell: recipe, manual and both', toastRow.codes.crustaceans === 'recipe' && toastRow.codes.sesame === 'manual' && mg.rows.find((r) => r.name === 'Green salad').codes.mustard === 'manual', toastRow.codes);
const chk = await api.op('allergens.check', { outlet: gb.id, item: toast.id, may_contain: JSON.stringify(['peanuts']) }, MGR);
t('a manager signs off a row with may contain', chk.checked && chk.checked.by === 'Mona Manager' && chk.checked.changed === false && chk.may[0] === 'peanuts', chk);
await api.op('items.update', { item: toast.id, allergens: JSON.stringify(['sesame', 'mustard']) }, O);
const mg2 = await api.op('allergens.matrix', { outlet: gb.id }, O);
t('a change after the sign-off shows as changed since checked', mg2.rows.find((r) => r.name === 'Prawn toast').checked.changed === true, mg2.rows.find((r) => r.name === 'Prawn toast').checked);
const agentChk = await api.call('allergens.check', { outlet: gb.id, item: toast.id }, A);
t('your AI agent cannot sign off allergens', agentChk.status === 403, agentChk.body);
const csv = await fetch(base + '/api/ops/allergens/export?outlet=' + gb.id, { headers: { authorization: api.tokens.get(DEMO.owner), Origin: base } });
const csvText = await csv.text();
t('the matrix exports as CSV', csv.status === 200 && csvText.indexOf('Prawn toast') > 0 && csvText.split('\r\n')[0].indexOf('Celery') > 0, csvText.slice(0, 200));
const contract = await api.op('test.safety-matrix', { outlet: jp.id }, O);
t('the contract lib_safety.allergenMatrix(app, outletId), same roll-up as lib_stock.allergensOf', contract.list === 'jp' && contract.rows === 4 && contract.diff.length === 0, contract);

/* ------------------------------------------------------- records, search, guide */
const rec = await api.op('safety.records', { from: today, to: today }, O);
t('records: runs, logs with corrective actions, labels, plans, who did what', rec.summary.runs === 4 && rec.summary.missed === 2 && rec.summary.out >= 2 && rec.logs.some((l) => !l.ok && l.action !== '' && l.point_name === 'Walk-in fridge') && rec.plans.length === 1 && rec.activity.length > 5 && rec.labels.length === 1, rec.summary);
const exp = await api.call('safety.export', { what: 'runs' }, A);
t('your AI agent cannot export records', exp.status === 403, exp.body);
const sr = await api.op('search.query', { q: 'Walk' }, O);
t('search finds the temperature point', sr.some((x) => x.kind === 'temp_point'), sr);
const guide = await api.op('app.guide', { topic: 'safety' }, A);
t('the guide has a food safety section', String(guide.text).indexOf('Food safety') >= 0, String(guide.text).slice(0, 120));
const trig = await api.op('agent.triggers', {}, O);
t('the job is listed with no automatic switch', trig.jobs.some((j) => j.job === 'safety_plan_draft' && j.automatic === null), trig.jobs.map((j) => j.job));

/* ------------------------------------------- across midnight and the cutoff */
// A checklist due at 02:30, before the 04:00 cutoff, belongs to the trading day that began the morning before.
const clNight = await api.op('checklists.save', { name: 'Night close', kind: 'closing', due: '02:30', items: [{ text: 'Fryers off and covered', kind: 'check' }] }, O);
t('due 02:30 and saved at midday: live from today, its time still ahead (after midnight)', clNight.status === 'active' && clNight.active_from === today, clNight);
const nightDue = localMs(dayAdd(today, 1), '02:30');
const nightRow = (x) => x.checklists.find((c) => c.checklist === clNight.id);
const nt1 = await api.op('test.safety-today', { at: iso(nightDue - H) }, O);
t("at 01:30 the next date it is still today's trading day: to do, due 02:30 that date", nt1.day === today && nightRow(nt1).state === 'todo' && Date.parse(nightRow(nt1).due_at.replace(' ', 'T')) === nightDue, { day: nt1.day, row: nightRow(nt1) });
const nt2 = await api.op('test.safety-today', { at: iso(nightDue + 30 * 60000) }, O);
t('at 03:00, before the cutoff, it is late on the same trading day', nt2.day === today && nightRow(nt2).state === 'late', { day: nt2.day, row: nightRow(nt2) });
const nm1 = await api.op('test.safety-cron', { what: 'missed', at: iso(nightDue + 60 * 60000) }, O);
t('at 03:30 the day is not over: the cron marks nothing', nm1.n === 0, nm1);
const nm2 = await api.op('test.safety-cron', { what: 'missed', at: iso(nightDue + 2 * H) }, O);
const nightMissed = await api.op('runs.list', { status: 'missed', from: today, to: today }, O);
t('at 04:30, past the cutoff, it is missed for today (and nothing else)', nm2.n === 1 && nightMissed.runs.some((r) => r.checklist === clNight.id && r.day === today), { nm2, runs: nightMissed.runs.map((r) => [r.name, r.day]) });

/* ------------------------------------------------------- agent: undo of a direct change */
const audit = await api.op('audit.list', { actor: 'agent' }, O);
const pointRow = audit.entries.find((r) => r.op === 'temps.point-save');
const rv = await api.call('audit.revert', { entry: pointRow && pointRow.id }, O);
const after = await api.op('temps.points', { all: true }, O);
t("a person puts back the agent's point (Activity): it has readings, so it is archived", rv.status === 200 && after.points.some((p) => p.id === agentPoint.id && p.active === false), { rv: rv.status, pts: after.points.map((p) => [p.name, p.active]) });

console.log(`\n${pass} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
