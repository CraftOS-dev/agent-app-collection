// Floor builder backend tests (BUILD_SPEC 14.3): an empty-database sweep of
// every read op (anon, agent, owner, a server on a paired register, a host
// device), then the floor flows end to end.
//   node backend.mjs <app dir> <port>   (on a freshly reset database)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { t, done } from './harness.mjs';

const [appDir, portArg] = process.argv.slice(2);
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port: Number(portArg || 3259), app: appDir });
const catalog = JSON.parse(readFileSync(join(appDir, 'tools', 'operations.catalog.json'), 'utf8')).operations.filter((o) => !o.system);
const reads = catalog.filter((o) => o.executor.method === 'GET');
const mine = reads.filter((o) => /^(floor|areas|tables|sections)\./.test(o.name));
console.log(reads.length + ' read ops, ' + mine.length + ' of the floor');

const fx = {};
function paramsFor(op) {
  const p = {};
  for (const k of Object.keys(op.params || {})) {
    if (k === 'outlet') p.outlet = fx.outlet || 'nowhere';
    else if (k === 'area') p.area = fx.area || 'Main';
    else if (k === 'table') p.table = fx.table || 'T1';
    else if (k === 'covers') p.covers = 4;
    else if (k === 'state') p.state = 'free';
    else if (k === 'staff') p.staff = fx.staff || 'nobody';
    else if (k === 'code') p.code = 'MY';
    else if (k === 'q') p.q = 'T1';
    else if (k === 'check') p.check = 'aaaaaaaaaaaaaaa';
    else if (k === 'what') p.what = 'audit';
    else if (k === 'topic') p.topic = 'floor';
    else if (k === 'rule') p.rule = 'void_fired';
    else if (k === 'day' || k === 'from') p[k] = '2026-12-01';
    else if (k === 'to') p.to = '2027-01-31';
  }
  return p;
}

async function sweep(label, as, ops) {
  let n = 0;
  const bad = [];
  for (const op of ops) {
    for (const params of [{}, paramsFor(op)]) {
      const r = await api.call(op.name, params, { as });
      n++;
      if (r.status >= 500) bad.push(op.name + ' ' + r.status + ' ' + JSON.stringify(r.body).slice(0, 200));
    }
  }
  t(label + ': ' + n + ' read calls, no 5xx', bad.length === 0, bad);
}

const st = await api.op('setup.status', {}, { as: 'anon' });
t('setup needed on an empty database', st.needed === true, st);
await sweep('empty, anon', 'anon', reads);
await sweep('empty, agent', 'agent', reads);

const s = await api.setup();
fx.outlet = s.outlet.id;
const ownerStaff = s.staff.id;

// A server and a host with PINs; a paired register and host stand.
const roles = await api.op('roles.list', {}, { as: 'owner' });
const roleId = (code) => roles.find((r) => r.code === code).id;
const server = await api.op('staff.add', { name: 'Ben Server', display_name: 'Ben', role: roleId('server'), pin: '4321' }, { as: 'owner' });
const server2 = await api.op('staff.add', { name: 'Cara Server', display_name: 'Cara', role: roleId('server'), pin: '4322' }, { as: 'owner' });
const host = await api.op('staff.add', { name: 'Hana Host', display_name: 'Hana', role: roleId('host'), pin: '4323' }, { as: 'owner' });
const cook = await api.op('staff.add', { name: 'Kai Cook', display_name: 'Kai', role: roleId('cook'), pin: '4324' }, { as: 'owner' });
fx.staff = server.id;
await api.device('register');
await api.device('host');
await api.device('kitchen');
t('server switches in on the register', (await api.unlock('register', server.id, '4321')).status === 200);
t('host switches in on the host stand', (await api.unlock('host', host.id, '4323')).status === 200);

// A fresh outlet: one area "Main", no tables, setup step not done.
const areas0 = await api.op('areas.list', {}, { as: 'owner' });
t('a fresh outlet has one area Main', areas0.length === 1 && areas0[0].name === 'Main' && areas0[0].tables === 0, areas0);
fx.area = areas0[0].id;
let shell = await api.op('app.shell', {}, { as: 'owner' });
let step = shell.business.setup.steps.find((x) => x.key === 'floor');
t('setup step floor listed and not done', step && step.done === false && step.to === '#/service/edit', shell.business.setup.steps);

await sweep('set up, owner', 'owner', reads);
await sweep('set up, agent', 'agent', reads);
await sweep('set up, server on register', 'device:register', mine);
await sweep('set up, host device', 'device:host', mine);
await sweep('set up, kitchen device', 'device:kitchen', mine);

// Build 12 tables over 2 areas through floor.save batches.
let items = await api.op('floor.items', { area: 'Main' }, { as: 'owner' });
t('floor.items: version 0, no layers', items.version === 0 && items.items.length === 0, items);
const main = [];
for (let i = 0; i < 8; i++) main.push({ op: 'add', kind: 'table', shape: i % 2 === 0 ? 'round' : 'square', seats: i < 4 ? 2 : 4, x: 100 + (i % 4) * 200, y: 100 + Math.floor(i / 4) * 220 });
main.push({ op: 'add', kind: 'wall', x: 0, y: 0, w: 1600, h: 12 });
main.push({ op: 'add', kind: 'label', label: 'Kitchen', x: 1300, y: 40 });
main.push({ op: 'add', kind: 'zone', label: 'Window', x: 80, y: 80, w: 840, h: 220 });
main.push({ op: 'add', kind: 'door', x: 1500, y: 900, id: 'door00000000001' });
let saved = await api.op('floor.save', { area: fx.area, expected_version: 0, edits: main }, { as: 'owner' });
t('floor.save: 12 layers added, version 1', saved.version === 1 && saved.counts.added === 12 && saved.items.length === 12, saved.counts);
const tables = saved.items.filter((x) => x.kind === 'table');
t('tables numbered T1 to T8', tables.map((x) => x.label).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).join(',') === 'T1,T2,T3,T4,T5,T6,T7,T8', tables.map((x) => x.label));
t('a given id is kept', saved.items.some((x) => x.id === 'door00000000001'));
const zone = saved.items.find((x) => x.kind === 'zone');
t('a zone goes under the tables', zone.z < Math.min(...tables.map((x) => x.z)), saved.items.map((x) => x.kind + ':' + x.z));
const patio = await api.op('areas.add', { name: 'Patio' }, { as: 'owner' });
t('areas.add Patio', patio.name === 'Patio' && patio.version === 0, patio);
const dupArea = await api.call('areas.add', { name: 'patio' }, { as: 'owner' });
t('area names are unique', dupArea.status === 409 && dupArea.body.code === 'duplicate_name', dupArea.body);
saved = await api.op('floor.save', { area: patio.id, expected_version: 0, edits: [9, 10, 11, 12].map((n, i) => ({ op: 'add', kind: 'table', label: 'P' + n, shape: 'rect', seats: 6, seats_min: 3, x: 100 + i * 250, y: 300, w: 160, h: 90 })) }, { as: 'owner' });
t('Patio: 4 tables', saved.version === 1 && saved.items.length === 4, saved.counts);
const live0 = await api.op('floor.live', {}, { as: 'owner' });
t('floor.live: 12 tables over 2 areas, all free', live0.counts.tables === 12 && live0.counts.free === 12 && live0.areas.length === 2, live0.counts);
shell = await api.op('app.shell', {}, { as: 'owner' });
step = shell.business.setup.steps.find((x) => x.key === 'floor');
t('setup step floor done', step && step.done === true, step);

// Stale, invalid and duplicate edits are refused; nothing changes.
const T = (label) => live0.items.find((x) => x.label === label);
fx.table = T('T1').id;
const stale = await api.call('floor.save', { area: fx.area, expected_version: 0, edits: [{ op: 'update', id: T('T1').id, x: 500 }] }, { as: 'owner' });
t('stale version refused with the current version', stale.status === 409 && stale.body.code === 'stale_version' && stale.body.data.version === 1, stale.body);
const dup = await api.call('floor.save', { area: fx.area, expected_version: 1, edits: [{ op: 'update', id: T('T2').id, label: 't1' }] }, { as: 'owner' });
t('duplicate label refused', dup.status === 409 && dup.body.code === 'duplicate_label', dup.body);
const badKey = await api.call('floor.save', { area: fx.area, expected_version: 1, edits: [{ op: 'update', id: T('T2').id, colour: 'red' }] }, { as: 'owner' });
t('unknown edit key refused', badKey.status === 400 && badKey.body.code === 'unknown_key', badKey.body);
const badW = await api.call('floor.save', { area: fx.area, expected_version: 1, edits: [{ op: 'update', id: T('T2').id, x: 10 }, { op: 'update', id: T('T3').id, w: 1 }] }, { as: 'owner' });
t('a bad edit refuses the whole batch', badW.status === 400 && badW.body.data.index === 1, badW.body);
const kindChange = await api.call('floor.save', { area: fx.area, expected_version: 1, edits: [{ op: 'update', id: T('T2').id, kind: 'wall' }] }, { as: 'owner' });
t('a layer keeps its kind', kindChange.status === 400, kindChange.body);
const otherArea = await api.call('floor.save', { area: patio.id, expected_version: 1, edits: [{ op: 'update', id: T('T2').id, x: 1 }] }, { as: 'owner' });
t('a layer of another area is not found', otherArea.status === 404, otherArea.body);
items = await api.op('floor.items', { area: fx.area }, { as: 'owner' });
t('nothing changed after refusals (version 1, T2 at x 300)', items.version === 1 && items.items.find((x) => x.id === T('T2').id).x === 300, items.items.find((x) => x.id === T('T2').id));

// Move, resize, rotate, restack, lock, hide, delete.
const wall = items.items.find((x) => x.kind === 'wall');
saved = await api.op('floor.save', { area: fx.area, expected_version: 1, edits: [{ op: 'update', id: T('T2').id, x: 320.4, y: 140, rotation: -45 }, { op: 'update', id: T('T3').id, w: 120, h: 80, shape: 'rect', seats: 6, z: 99 }, { op: 'update', id: T('T4').id, locked: true, label: 'Bar 1' }, { op: 'delete', id: wall.id }] }, { as: 'owner' });
const t2 = saved.items.find((x) => x.id === T('T2').id);
const t3 = saved.items.find((x) => x.id === T('T3').id);
t('move rounds to whole units and rotation wraps to 315', t2.x === 320 && t2.y === 140 && t2.rotation === 315, t2);
t('resize, reshape and restack', t3.w === 120 && t3.h === 80 && t3.shape === 'rect' && t3.z === 99 && t3.seats === 6, t3);
t('delete removes the wall; version 2', saved.version === 2 && !saved.items.some((x) => x.id === wall.id), saved.counts);
saved = await api.op('floor.save', { area: fx.area, expected_version: 2, edits: [{ op: 'update', id: T('T8').id, hidden: true }] }, { as: 'owner' });
let live = await api.op('floor.live', { area: 'Main' }, { as: 'owner' });
t('hidden tables leave the live floor', !live.items.some((x) => x.id === T('T8').id) && live.items.some((x) => x.id === T('T7').id), live.items.map((x) => x.label));
saved = await api.op('floor.save', { area: fx.area, expected_version: 3, edits: [{ op: 'update', id: T('T8').id, hidden: false }] }, { as: 'owner' });

// Live states from checks (through the register's ops: the real ones, or the scratch stub before the register lands).
const stub = catalog.some((o) => o.name === 'checks.stub-ready');
const menu = {};
if (!stub) {
  for (const [cat, course, name, price] of [
    ['Drinks', 'drinks', 'Teh tarik', '4.50'],
    ['Starters', 'starters', 'Satay', '18.00'],
    ['Mains', 'mains', 'Nasi lemak', '16.00'],
  ]) {
    await api.op('categories.add', { name: cat, course }, { as: 'owner' });
    menu[course] = (await api.op('items.add', { name, category: cat, prices: { default: price }, course, status: 'live' }, { as: 'owner' })).id;
  }
}
const lineOf = (name, qty, unit, course) => (stub ? { name, qty, unit_minor: unit, course } : { item: menu[course], qty });
const pay = async (check) => {
  if (stub) return api.op('checks.pay', { check }, { as: 'device:register' });
  const o = await api.op('outlets.get', {}, { as: 'owner' });
  const card = o.tenders.find((x) => x.kind === 'card' && x.active) ?? o.tenders.find((x) => x.kind !== 'cash');
  const c = await api.op('checks.get', { check }, { as: 'owner' });
  return api.op('checks.pay', { check, payments: [{ tender: card.code, amount_minor: c.balance_minor ?? c.total_minor, ref: 'test' }], key: 'k-' + check }, { as: 'device:register' });
};
const c1 = await api.op('checks.open', { table: T('T1').id, covers: 2 }, { as: 'device:register' });
live = await api.op('floor.live', {}, { as: 'device:register' });
let it = live.items.find((x) => x.id === T('T1').id);
t('open check: T1 seated, 2 covers, owner the server', it.state === 'seated' && it.check.covers === 2 && it.owner === server.id && live.staff[server.id].colour > 0, it);
await api.op('checks.add-lines', { check: c1.id, lines: [lineOf('Teh tarik', 2, 450, 'drinks'), lineOf('Satay', 1, 1800, 'starters'), lineOf('Nasi lemak', 2, 1600, 'mains')] }, { as: 'device:register' });
live = await api.op('floor.live', {}, { as: 'owner' });
it = live.items.find((x) => x.id === T('T1').id);
t('lines held: still seated, the total (5900 before tax), courses 0 / 3', it.state === 'seated' && it.check.total_minor >= 5900 && it.check.courses_fired === 0 && it.check.courses_total === 3, it.check);
await api.op('checks.fire', { check: c1.id, course: 'drinks' }, { as: 'device:register' });
live = await api.op('floor.live', {}, { as: 'owner' });
it = live.items.find((x) => x.id === T('T1').id);
t('fired drinks: ordered, courses 1 / 3', it.state === 'ordered' && it.check.courses_fired === 1 && it.check.courses_total === 3, it.check);
await api.op('checks.print', { check: c1.id }, { as: 'device:register' });
live = await api.op('floor.live', {}, { as: 'owner' });
it = live.items.find((x) => x.id === T('T1').id);
t('printed check: printed', it.state === 'printed' && live.counts.printed === 1, it.state);

// Move, merge, transfer.
const mv = await api.call('checks.move', { check: c1.id, table: T('T2').id }, { as: 'device:register' });
live = await api.op('floor.live', {}, { as: 'owner' });
t('move T1 to T2: T1 free, T2 printed', mv.status === 200 && live.items.find((x) => x.id === T('T1').id).state === 'free' && live.items.find((x) => x.id === T('T2').id).state === 'printed', mv.body);
const c3 = await api.op('checks.open', { table: T('T3').id, covers: 3 }, { as: 'device:register' });
const busy = await api.call('checks.move', { check: c3.id, table: T('T2').id }, { as: 'device:register' });
t('move onto a busy table asks to merge (409 table_busy)', busy.status === 409 && busy.body.code === 'table_busy', busy.body);
await api.op('checks.merge', { check: c1.id, from: c3.id }, { as: 'device:register' });
live = await api.op('floor.live', {}, { as: 'owner' });
it = live.items.find((x) => x.id === T('T2').id);
t('merge T3 into T2: T3 free, T2 has 5 covers', live.items.find((x) => x.id === T('T3').id).state === 'free' && it.check.covers === 5, it.check);
await api.op('checks.transfer', { check: c1.id, to_staff: server2.id }, { as: 'device:register' });
live = await api.op('floor.live', {}, { as: 'owner' });
it = live.items.find((x) => x.id === T('T2').id);
t('transfer: T2 owned by Cara', it.owner === server2.id && live.staff[server2.id].display_name === 'Cara', it.owner);

// Dirty after payment (on by default), clean, block.
await pay(c1.id);
live = await api.op('floor.live', {}, { as: 'owner' });
t('paid: T2 goes dirty', live.items.find((x) => x.id === T('T2').id).state === 'dirty', live.items.find((x) => x.id === T('T2').id));
const clean = await api.op('tables.status', { table: 'T2', status: 'free' }, { as: 'device:host' });
t('host marks T2 clean', clean.state === 'free' && clean.status === 'free', clean);
const prefs = await api.op('floor.prefs-save', { dirty_after_paid: false }, { as: 'owner' });
t('prefs: dirty after payment off', prefs.dirty_after_paid === false, prefs);
const c5 = await api.op('checks.open', { table: T('T5').id, covers: 4 }, { as: 'device:register' });
await api.op('checks.add-lines', { check: c5.id, lines: [lineOf('Teh tarik', 1, 450, 'drinks')] }, { as: 'device:register' });
await pay(c5.id);
live = await api.op('floor.live', {}, { as: 'owner' });
t('with the pref off a paid table stays free', live.items.find((x) => x.id === T('T5').id).state === 'free');
await api.op('floor.prefs-save', { dirty_after_paid: true }, { as: 'owner' });
await api.op('tables.status', { table: 'T6', status: 'dirty' }, { as: 'device:host' });
const c6 = await api.op('checks.open', { table: T('T6').id, covers: 2 }, { as: 'device:register' });
let t6 = await api.op('tables.get', { table: 'T6' }, { as: 'owner' });
t('seating a dirty table clears it (check.opened)', t6.state === 'seated' && t6.status === 'free', t6);
const blockBusy = await api.call('tables.status', { table: 'T6', status: 'blocked' }, { as: 'device:host' });
t('a table with an open check cannot be blocked', blockBusy.status === 409 && blockBusy.body.code === 'table_busy', blockBusy.body);
const blocked = await api.op('tables.status', { table: 'T7', status: 'blocked', note: 'Wobbly leg' }, { as: 'device:host' });
t('block T7 with a note', blocked.state === 'blocked' && blocked.status_note === 'Wobbly leg' && blocked.status_by === 'Hana', blocked);
const delBusy = await api.call('floor.save', { area: fx.area, expected_version: 4, edits: [{ op: 'delete', id: T('T6').id }] }, { as: 'owner' });
t('a table with an open check cannot be deleted', delBusy.status === 409 && delBusy.body.code === 'table_busy', delBusy.body);

// Suggest a table for a walk-in.
const sug = await api.op('tables.suggest', { covers: 3 }, { as: 'device:host' });
t('suggest 3 covers: a free table seating 3 with the fewest empty seats', sug.best !== null && sug.best.seats >= 3 && sug.tables.every((x) => x.seats >= sug.best.seats), sug);
const sug2 = await api.op('tables.suggest', { covers: 2, area: 'Patio' }, { as: 'device:host' });
t('suggest respects seats_min (patio tables seat 3 to 6)', sug2.best === null && sug2.free === 4, sug2);
const sug9 = await api.op('tables.suggest', { covers: 9 }, { as: 'device:host' });
t('nothing seats 9', sug9.best === null && sug9.fits === 0, sug9);

// Sections.
const secA = await api.op('sections.add', { name: 'Window', tables: ['T1', 'T2', 'T3', 'Bar 1'], staff: server.id }, { as: 'owner' });
t('section Window with 4 tables and Ben', secA.tables.length === 4 && secA.staff_name === 'Ben', secA);
const secB = await api.op('sections.add', { name: 'Back', tables: JSON.stringify(['bar 1', 'T5']), staff: server2.id }, { as: 'owner' });
const listS = await api.op('sections.list', {}, { as: 'device:host' });
t('a table sits in one section (Bar 1 moved to Back)', listS.find((x) => x.id === secA.id).labels.join(',') === 'T1,T2,T3' && listS.find((x) => x.id === secB.id).labels.join(',') === 'Bar 1,T5', listS);
live = await api.op('floor.live', {}, { as: 'owner' });
t('a free table in a section is owned by its server', live.items.find((x) => x.id === T('T1').id).owner === server.id && live.items.find((x) => x.id === T('T5').id).owner === server2.id);
const upd = await api.op('sections.update', { section: secA.id, staff: '' }, { as: 'owner' });
t('section without a server', upd.staff === '', upd);
await api.op('sections.delete', { section: secB.id }, { as: 'owner' });
t('section deleted', (await api.op('sections.list', {}, { as: 'owner' })).length === 1);

// Areas: reorder, rename, delete rules.
const terrace = await api.op('areas.add', { name: 'Terrace' }, { as: 'owner' });
const order = await api.op('areas.reorder', { areas: [terrace.id, fx.area, patio.id] }, { as: 'owner' });
t('areas reordered', order.map((a) => a.name).join(',') === 'Terrace,Main,Patio', order.map((a) => a.name));
const ren = await api.op('areas.update', { area: terrace.id, name: 'Roof terrace', width: 1200 }, { as: 'owner' });
t('area renamed and resized', ren.name === 'Roof terrace' && ren.width === 1200, ren);
const delFull = await api.call('areas.delete', { area: patio.id }, { as: 'owner' });
t('an area with tables cannot be deleted', delFull.status === 409 && delFull.body.code === 'area_not_empty', delFull.body);
const delEmpty = await api.op('areas.delete', { area: terrace.id }, { as: 'owner' });
t('an empty area is deleted', delEmpty.length === 2, delEmpty);

// Permissions.
for (const [name, params] of [
  ['floor.save', { area: fx.area, expected_version: 4, edits: [] }],
  ['areas.add', { name: 'X' }],
  ['tables.status', { table: 'T1', status: 'dirty' }],
  ['sections.add', { name: 'X' }],
  ['floor.prefs-save', { dirty_after_paid: true }],
]) {
  const r = await api.call(name, params, { as: 'agent' });
  t('agent refused on ' + name, r.status === 403 && r.body.code === 'agent_not_permitted', r.body);
}
const agentLive = await api.call('floor.live', {}, { as: 'agent' });
t('agent reads floor.live', agentLive.status === 200 && agentLive.body.counts.tables === 12, agentLive.body.counts);
const agentSug = await api.call('tables.suggest', { covers: 2 }, { as: 'agent' });
t('agent reads tables.suggest', agentSug.status === 200);
const devSave = await api.call('floor.save', { area: fx.area, expected_version: 4, edits: [{ op: 'update', id: T('T1').id, x: 1 }] }, { as: 'device:register' });
t('floor.save is back office only', devSave.status === 403 && devSave.body.code === 'not_on_device', devSave.body);
const serverSec = await api.call('sections.add', { name: 'Y' }, { as: 'device:register' });
t('a server cannot change sections (service full)', serverSec.status === 403, serverSec.body);
const kd = await api.call('floor.live', {}, { as: 'device:kitchen' });
t('a kitchen screen reads the floor', kd.status === 200, kd.body);
const kds = await api.call('tables.status', { table: 'T1', status: 'dirty' }, { as: 'device:kitchen' });
t('a kitchen screen cannot mark tables', kds.status === 401 || kds.status === 403, kds.body);
await api.call('devices.lock', {}, { as: 'device:host' });
const locked = await api.call('floor.live', {}, { as: 'device:host' });
t('a locked host stand needs a person', locked.status === 401 && locked.body.code === 'device_locked', locked.body);

// Search and guide.
const found = await api.op('search.query', { q: 'T1' }, { as: 'owner' });
t('search finds tables by label', found.some((x) => x.kind === 'table' && x.label === 'T1' && x.to.startsWith('#/service?table=')), found);
const guide = await api.op('app.guide', { topic: 'floor' }, { as: 'agent' });
t('app.guide has the floor section', String(guide.text).indexOf('floor.live') >= 0, String(guide.text).slice(0, 200));
const auditRows = await api.op('audit.list', { op: 'floor.save' }, { as: 'owner' });
t('floor.save is audited', (auditRows.entries || []).length >= 3, auditRows);

// A second outlet gets its own Main.
const o2 = await api.op('outlets.add', { name: 'Second', country: 'GB' }, { as: 'owner' });
const a2 = await api.op('areas.list', { outlet: o2.id }, { as: 'owner' });
t('a new outlet gets one area Main', a2.length === 1 && a2[0].name === 'Main', a2);
const cross = await api.call('floor.save', { area: a2[0].id, expected_version: 0, edits: [{ op: 'add', kind: 'table', label: 'T1', x: 0, y: 0 }] }, { as: 'owner' });
t('labels are unique per outlet only', cross.status === 200, cross.body);

void ownerStaff;
void cook;
void c6;
done('floor backend');
