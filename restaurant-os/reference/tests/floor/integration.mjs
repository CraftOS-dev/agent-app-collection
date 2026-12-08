// The floor with the register's real operations (APP with menu, register and
// floor merged): live states from real checks, fire by course, print, move,
// merge, transfer, payment making the table dirty, seating clearing it, the
// register's own table list reading the floor, and the floor's refusals.
//   node integration.mjs <app dir> <port>   (on a freshly reset database)
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { t, done } from './harness.mjs';

const [appDir, portArg] = process.argv.slice(2);
const { client } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port: Number(portArg || 3259), app: appDir });
const s = await api.setup();
const outlet = s.outlet.id;
const roles = await api.op('roles.list', {}, { as: 'owner' });
const role = (code) => roles.find((r) => r.code === code).id;
const ben = await api.op('staff.add', { name: 'Ben Tan', display_name: 'Ben', role: role('server'), pin: '4321' }, { as: 'owner' });
const cara = await api.op('staff.add', { name: 'Cara Lim', display_name: 'Cara', role: role('server'), pin: '4322' }, { as: 'owner' });
await api.device('register');
t('Ben switches in on the register', (await api.unlock('register', ben.id, '4321')).status === 200);

const area = (await api.op('areas.list', {}, { as: 'owner' }))[0];
await api.op('floor.save', { area: area.id, expected_version: 0, edits: [1, 2, 3, 4].map((n) => ({ op: 'add', kind: 'table', label: 'T' + n, shape: 'square', seats: 4, x: n * 150, y: 100 })) }, { as: 'owner' });
const menu = {};
for (const [cat, course, name, price] of [
  ['Drinks', 'drinks', 'Teh tarik', '6.50'],
  ['Mains', 'mains', 'Nasi lemak', '22.00'],
]) {
  await api.op('categories.add', { name: cat, course }, { as: 'owner' });
  menu[course] = (await api.op('items.add', { name, category: cat, prices: { default: price }, course, status: 'live' }, { as: 'owner' })).id;
}
const live = () => api.op('floor.live', {}, { as: 'owner' });
const tbl = async (label) => (await live()).items.find((x) => x.label === label);
const T = {};
for (const it of (await live()).items) T[it.label] = it.id;

const state = await api.op('register.state', {}, { as: 'device:register' });
t("the register's table list reads the floor", Array.isArray(state.tables) && state.tables.length === 4 && state.tables.some((x) => x.label === 'T1'), state.tables);

const c1 = await api.op('checks.open', { table: T.T1, covers: 2 }, { as: 'device:register' });
let it = await tbl('T1');
t('real checks.open: T1 seated, 2 covers, Ben owns it', it.state === 'seated' && it.check.id === c1.id && it.check.covers === 2 && it.owner === ben.id, it);
await api.op('checks.add-lines', { check: c1.id, lines: [{ item: menu.drinks, qty: 2 }, { item: menu.mains, qty: 2 }] }, { as: 'device:register' });
it = await tbl('T1');
t('lines added, nothing sent: still seated, total from the register, 0 / 2 courses', it.state === 'seated' && it.check.total_minor > 0 && it.check.courses_total === 2 && it.check.courses_fired === 0, it.check);
await api.op('checks.fire', { check: c1.id, course: 'drinks' }, { as: 'device:register' });
it = await tbl('T1');
t('fire drinks: ordered, 1 / 2', it.state === 'ordered' && it.check.courses_fired === 1, it.check);
await api.op('checks.print', { check: c1.id }, { as: 'device:register' });
t('print: printed', (await tbl('T1')).state === 'printed');

await api.op('checks.move', { check: c1.id, table: T.T2 }, { as: 'device:register' });
t('move T1 to T2', (await tbl('T1')).state === 'free' && (await tbl('T2')).check.id === c1.id);
const c3 = await api.op('checks.open', { table: T.T3, covers: 3 }, { as: 'device:register' });
const busy = await api.call('checks.move', { check: c3.id, table: T.T2 }, { as: 'device:register' });
t('move onto a busy table: 409 table_busy', busy.status === 409 && busy.body.code === 'table_busy', busy.body);
await api.op('checks.merge', { check: c1.id, from: c3.id }, { as: 'device:register' });
it = await tbl('T2');
t('merge T3 into T2: T3 free, 5 covers', (await tbl('T3')).state === 'free' && it.check.covers === 5, it.check);
await api.op('checks.transfer', { check: c1.id, to_staff: cara.id }, { as: 'owner' });
t('transfer to Cara', (await tbl('T2')).owner === cara.id);

const blockBusy = await api.call('tables.status', { table: 'T2', status: 'blocked' }, { as: 'owner' });
t('a table with a real open check cannot be blocked', blockBusy.status === 409 && blockBusy.body.code === 'table_busy', blockBusy.body);
const items = await api.op('floor.items', { area: area.id }, { as: 'owner' });
const del = await api.call('floor.save', { area: area.id, expected_version: items.version, edits: [{ op: 'delete', id: T.T2 }] }, { as: 'owner' });
t('a table with a real open check cannot be deleted', del.status === 409 && del.body.code === 'table_busy', del.body);

// Pay in full by card: check.closed marks the table dirty.
const o = await api.op('outlets.get', {}, { as: 'owner' });
const card = o.tenders.find((x) => x.kind === 'card' && x.active) ?? o.tenders.find((x) => x.kind !== 'cash');
const chk = await api.op('checks.get', { check: c1.id }, { as: 'owner' });
const due = chk.balance_minor ?? chk.total_minor ?? chk.check?.balance_minor;
const paid = await api.call('checks.pay', { check: c1.id, payments: [{ tender: card.code, amount_minor: due, ref: 'test 1' }], key: 'pay-1' }, { as: 'device:register' });
t('pay in full by card', paid.status === 200, paid.body);
it = await tbl('T2');
t('after payment T2 is dirty (check.closed)', it.state === 'dirty' && it.check === null, it);
const c4 = await api.op('checks.open', { table: T.T2, covers: 2 }, { as: 'device:register' });
t('seating T2 again clears dirty (check.opened)', (await api.op('tables.get', { table: 'T2' }, { as: 'owner' })).status === 'free');
void c4;
const step = (await api.op('app.shell', {}, { as: 'owner' })).business.setup.steps.find((x) => x.key === 'floor');
t('setup step floor done', step.done === true, step);
done('floor with the real register');
