// Kernel flows end to end (BUILD_SPEC 14.3), on a freshly reset database:
// setup, login, outlets and taxes, staff with PINs, devices with pairing,
// tiles, unlock and lockout, manager approvals (one-time), the sign-up rule,
// proposals (accept, stale, undo), asking your AI agent once per record with
// Retry after 24 hours, and the agent refused on people-only ops.
//
// Needs the scratch-only test ops (testhooks/cat_app_test.js, lib_test.js)
// and events.json (tools/framework.mjs) in the app copy.
//   node flows.mjs <app dir> <port>
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { t, done, sleep } from './harness.mjs';

const [appDir, portArg] = process.argv.slice(2);
const port = Number(portArg || 3241);
const { client, DEMO } = await import(pathToFileURL(join(appDir, 'tools', 'dev', 'api.mjs')).href);
const api = client({ port, app: appDir });
const base = 'http://127.0.0.1:' + port;
const agentToken = readFileSync(join(appDir, '.agent-token'), 'utf8').trim();

/* --------------------------------------------------------------- setup */

const before = await api.call('setup.complete', { business_name: 'X', outlet: { name: 'X', country: 'ZZ' }, owner: { name: 'A', email: 'a@b.co', password: 'short' }, pin: '135792' }, { as: 'anon' });
t('setup refuses a bad country, nothing created', before.status === 400 && (await api.op('setup.status', {}, { as: 'anon' })).needed === true, before.body);
const s = await api.setup();
t('setup answers token, member, outlet, recovery code, owner device PIN', s.token && s.member.role.code === 'owner' && s.outlet.id && /^[A-Z0-9-]{20,}$/.test(s.recovery_code) && /^\d{4}$/.test(s.staff.pin_once), { member: s.member.role, staff: s.staff });
t('setup outlet has MY taxes, tenders, rounding from the country data', s.outlet.currency === 'MYR' && s.outlet.tax_mode === 'exclusive' && s.outlet.tax_rates.length === 3 && s.outlet.tax_rates.every((r) => r.rate_bp === 600) && s.outlet.tenders.some((x) => x.code === 'duitnow_qr') && s.outlet.rounding.cash_step_minor === 5, s.outlet);
t('setup only once', (await api.call('setup.complete', { business_name: 'Y', outlet: { name: 'Y', country: 'MY' }, owner: { name: 'B', email: 'b@b.co', password: 'longenough1' }, pin: '135792' }, { as: 'anon' })).body.code === 'already_set_up');
const outlet = s.outlet.id;
const ownerStaff = s.staff.id;

/* --------------------------------------------------------------- login */

api.forget(DEMO.owner);
const bad = await api.call('auth.login', { email: DEMO.owner, password: 'wrong-pass' }, { as: 'anon' });
t('login refuses a wrong password', bad.status === 401 && bad.body.code === 'wrong_password', bad.body);
const login = await api.login(DEMO.owner);
t('login answers token and member', login.token && login.member.email === DEMO.owner && login.member.role.code === 'owner', login.member);
const shell = await api.op('app.shell', {}, { as: 'owner' });
t('shell: member, business, outlet, setup steps, counts, agent, today', shell.who.kind === 'member' && shell.business.name === DEMO.business && shell.outlet === outlet && shell.business.setup.steps.length >= 3 && shell.counts && shell.agent && /^\d{4}-\d{2}-\d{2}$/.test(shell.today), shell);

/* -------------------------------------------------------- outlets, tax */

const us = await api.call('outlets.add', { name: 'Austin', country: 'US', region: 'TX' }, { as: 'owner' });
t('outlets.add US without rates: 409 tax_rates_needed', us.status === 409 && us.body.code === 'tax_rates_needed', us.body);
const us2 = await api.call('outlets.add', { name: 'Austin', country: 'US', region: 'TX', taxes: [{ class: 'food', name: 'Sales tax', label: 'Tax', rate_bp: 825 }, { class: 'drink', name: 'Sales tax', label: 'Tax', rate_bp: 825 }] }, { as: 'owner' });
t('outlets.add US with rates', us2.status === 200 && us2.body.currency === 'USD' && us2.body.tax_mode === 'exclusive' && us2.body.tax_rates.length === 2, us2.body);
const gb = await api.op('outlets.add', { name: 'Soho', country: 'GB', code: 'LDN1' }, { as: 'owner' });
const gbTake = gb.tax_rates.filter((r) => r.class_code === 'food_cold' && r.mode === 'takeaway')[0];
t('outlets.add GB: cold takeaway zero rated, its own class', gbTake && gbTake.rate_bp === 0 && gb.tax_mode === 'inclusive', gb.tax_rates);
const qc = await api.op('outlets.add', { name: 'Montreal', country: 'CA', region: 'QC' }, { as: 'owner' });
t('outlets.add CA QC: GST plus QST 997.5 bp stacked, WEB-SRM fiscal', qc.tax_rates.some((r) => r.name === 'QST' && r.rate_bp === 997.5 && r.stack_order === 2) && qc.fiscal.kind === 'websrm' && qc.fiscal.required === true, { rates: qc.tax_rates, fiscal: qc.fiscal });
const dup = await api.call('outlets.add', { name: 'soho', country: 'GB' }, { as: 'owner' });
t('outlets.add refuses a duplicate name', dup.status === 409, dup.body);
const upd = await api.op('outlets.update', { outlet: outlet, address: '1 Jalan Telawi, Bangsar', phone: '+60 3 1234 5678', tips: { enabled: true, presets_pct: [5, 10], basis: 'pre_tax' } }, { as: 'owner' });
t('outlets.update', upd.address.indexOf('Telawi') > 0 && upd.tips.enabled === true, upd);
const steps = (await api.op('app.shell', {}, { as: 'owner' })).business.setup.steps;
t('setup step outlet done after the address', steps.filter((x) => x.key === 'outlet')[0].done === true, steps);
const tomorrow = new Date(Date.now() + 86400000 * 2).toISOString().slice(0, 10);
const rates = await api.op('tax.list', { outlet }, { as: 'owner' });
const saved = await api.op('tax.save', { outlet, from: tomorrow, rates: rates.map((r) => ({ id: r.id, class: r.class_code, name: r.name, label: r.class_code === 'alcohol' ? 'SST 8%' : r.label, rate_bp: r.class_code === 'alcohol' ? 800 : r.rate_bp, mode: r.mode, stack_order: r.stack_order })) }, { as: 'owner' });
const now = await api.op('tax.list', { outlet }, { as: 'owner' });
const alc = now.filter((r) => r.class_code === 'alcohol');
t('tax.save from a later day keeps today and adds an upcoming rate', alc.some((r) => r.rate_bp === 600 && r.in_force && r.effective_to !== '') && alc.some((r) => r.rate_bp === 800 && r.upcoming && r.effective_from === tomorrow), { saved, now: alc });
t('tax.classes lists food_cold and milk_drink when used', (await api.op('tax.classes', {}, { as: 'owner' })).some((c) => c.code === 'food_cold'));
const hol = await api.op('holidays.list', { outlet, from: '2026-12-01', to: '2026-12-31' }, { as: 'owner' });
t('holidays.list: Christmas Day in Kuala Lumpur', hol.some((h) => h.day === '2026-12-25'), hol);
const al = await api.op('allergens.list', { outlet: gb.id }, { as: 'owner' });
t('allergens.list: EU 14 for a GB outlet', al.list === 'eu14' && al.allergens.length === 14, al);

/* ------------------------------------------------------- staff, roles */

const ben = await api.op('staff.add', { name: 'Ben Tan', role: 'server', pin: '4821', outlets: [outlet] }, { as: 'owner' });
t('staff.add with a PIN (no pin_once)', ben.id && ben.pin_set && ben.pin_once === undefined && ben.role.code === 'server', ben);
const maria = await api.op('staff.add', { name: 'Maria Lopez', display_name: 'Maria', role: 'manager' }, { as: 'owner' });
t('staff.add without a PIN answers pin_once', /^\d{4}$/.test(maria.pin_once), maria);
const clash = await api.call('staff.add', { name: 'Chen', role: 'cashier', pin: '4821' }, { as: 'owner' });
t('a PIN is unique at the outlet', clash.status === 409 && clash.body.code === 'pin_taken', clash.body);
const cook = await api.op('staff.add', { name: 'Kumar', role: 'cook', pin: '7310' }, { as: 'owner' });
const roles = await api.op('roles.list', {}, { as: 'owner' });
t('eight seeded roles with levels, devices and limits', ['owner', 'manager', 'host', 'server', 'bartender', 'cashier', 'cook', 'expo'].every((c) => roles.some((r) => r.code === c && r.system)) && roles.filter((r) => r.code === 'server')[0].limits.void_after_fire === false, roles.map((r) => r.code));
const pinAgain = await api.op('staff.set-pin', { staff: maria.id }, { as: 'owner' });
t('staff.set-pin makes a new PIN once', /^\d{4}$/.test(pinAgain.pin_once) && pinAgain.pin_once !== maria.pin_once, pinAgain);
const mariaPin = pinAgain.pin_once;
const list = await api.op('staff.list', { outlet }, { as: 'owner' });
t('staff.list: owner sees pay field (team full)', list.length >= 4 && 'pay' in list[0], list.length);
const agentList = await api.op('staff.list', {}, { as: 'agent' });
t('staff.list: the agent does not see pay (owner switch off)', agentList.every((x) => !('pay' in x)));

/* ---------------------------------------------------------- devices */

const added = await api.op('devices.add', { outlet, name: 'Front register', kind: 'register' }, { as: 'owner' });
t('devices.add answers a 6-character code valid 15 minutes', /^[A-Z0-9]{6}$/.test(added.code) && Date.parse(added.expires) > Date.now() + 14 * 60000, added);
const wrongCode = await api.call('devices.pair', { code: 'ZZZZZZ' }, { as: 'anon' });
t('devices.pair refuses a wrong code', wrongCode.status === 400 && wrongCode.body.code === 'bad_code', wrongCode.body);
const paired = await api.op('devices.pair', { code: added.code }, { as: 'anon' });
t('devices.pair answers the device token', paired.device_token && paired.device.kind === 'register', paired.device);
const reuse = await api.call('devices.pair', { code: added.code }, { as: 'anon' });
t('a pairing code works once', reuse.status === 400, reuse.body);
const dev = { device: paired.device_token };
const tiles = await api.op('devices.tiles', {}, { as: dev });
t('tiles: staff whose role may use a register at this outlet (not the cook)', tiles.some((x) => x.id === ben.id) && tiles.some((x) => x.id === maria.id) && !tiles.some((x) => x.id === cook.id), tiles);
const lockedShell = await api.op('app.shell', {}, { as: dev });
t('shell on a locked device: kind device, no person', lockedShell.who.kind === 'device' && lockedShell.who.staff === null && lockedShell.outlet === outlet, lockedShell.who);
const locked = await api.call('test.void', {}, { as: dev });
t('a locked register cannot void: 401 device_locked', locked.status === 401 && locked.body.code === 'device_locked', locked.body);
const notHere = await api.call('settings.get', {}, { as: dev });
t('back-office ops refuse a device', notHere.status === 403 && notHere.body.code === 'not_on_device', notHere.body);
let last = null;
for (let i = 1; i <= 5; i++) last = await api.call('devices.unlock', { staff: ben.id, pin: '0000' }, { as: dev });
t('five wrong PINs lock the person: 409 pin_locked with until', last.status === 409 && last.body.code === 'pin_locked' && last.body.data.until, last.body);
const stillLocked = await api.call('devices.unlock', { staff: ben.id, pin: '4821' }, { as: dev });
t('the right PIN is refused while locked', stillLocked.status === 409 && stillLocked.body.code === 'pin_locked', stillLocked.body);
await api.op('staff.set-pin', { staff: ben.id, pin: '4821' }, { as: 'owner' });
const one = await api.call('devices.unlock', { staff: ben.id, pin: '1111' }, { as: dev });
t('a wrong PIN answers 403 pin_wrong with tries left', one.status === 403 && one.body.code === 'pin_wrong' && one.body.data.left === 4, one.body);
const ok = await api.op('devices.unlock', { staff: ben.id, pin: '4821' }, { as: dev });
t('devices.unlock answers a session and the person', ok.session_token && ok.staff.id === ben.id && ok.staff.role.code === 'server', ok.staff);
const asBen = { device: paired.device_token, session: ok.session_token };
const benShell = await api.op('app.shell', {}, { as: asBen });
t('shell on the device names the person switched in', benShell.who.staff && benShell.who.staff.id === ben.id, benShell.who);
const me = await api.op('devices.me', {}, { as: asBen });
t('devices.me: device, outlet, staff', me.device.id === paired.device.id && me.outlet.id === outlet && me.staff.id === ben.id, me);
const cookTry = await api.call('devices.unlock', { staff: cook.id, pin: '7310' }, { as: dev });
t('a cook cannot switch in on a register', cookTry.status === 403, cookTry.body);

/* --------------------------------------------------------- approvals */

const need = await api.call('test.void', {}, { as: asBen });
t('a server voiding a fired line: 409 needs_approval with rule, reasons, approvers', need.status === 409 && need.body.code === 'needs_approval' && need.body.data.rule === 'void_fired' && need.body.data.reasons.length > 0 && need.body.data.approvers.some((a) => a.id === maria.id) && !need.body.data.approvers.some((a) => a.id === ben.id), need.body);
const wrongPin = await api.call('test.void', { approver: maria.id, approver_pin: '0000', reason: 'wrong_item' }, { as: asBen });
t('a wrong approver PIN: 403 approver_pin_wrong', wrongPin.status === 403 && wrongPin.body.code === 'approver_pin_wrong', wrongPin.body);
const noReason = await api.call('test.void', { approver: maria.id, approver_pin: mariaPin, reason: 'nope' }, { as: asBen });
t('an unknown reason is refused', noReason.status === 400 && noReason.body.data.param === 'reason', noReason.body);
const benAsApprover = await api.call('test.void', { approver: ben.id, approver_pin: '4821', reason: 'wrong_item' }, { as: asBen });
t('nobody approves their own action', benAsApprover.status === 409 && benAsApprover.body.code === 'self_approval', benAsApprover.body);
const approved = await api.call('test.void', { approver: maria.id, approver_pin: mariaPin, reason: 'wrong_item' }, { as: asBen });
t('the manager PIN and a reason pass it', approved.status === 200 && approved.body.voided && approved.body.approval.approver.id === maria.id && approved.body.approval.reason.code === 'wrong_item', approved.body);
const again = await api.call('test.void', {}, { as: asBen });
t('the approval is one-time: the next void needs approval again', again.status === 409 && again.body.code === 'needs_approval', again.body);
const trail = await api.op('audit.list', { op: 'test.void' }, { as: 'owner' });
const voidRow = trail.entries.filter((e) => e.actor_kind === 'staff');
t('the audit row names the staff member, the approver and the reason', voidRow.length === 1 && voidRow[0].staff === ben.id && voidRow[0].approver === maria.id && voidRow[0].reason === 'Wrong item rung', trail.entries);
t('the wrong approver PIN is in the trail too', trail.entries.some((e) => e.actor_kind === 'system' && e.summary.indexOf('manager approval') > 0));
const small = await api.call('test.discount', { pct: 5 }, { as: asBen });
t('a discount within the role limit needs nobody', small.status === 200 && small.body.approval === null, small.body);
const big = await api.call('test.discount', { pct: 25 }, { as: asBen });
t('a discount over the limit: needs_approval discount_over', big.status === 409 && big.body.data.rule === 'discount_over', big.body);
const bigOk = await api.call('test.discount', { pct: 25, approver: maria.id, approver_pin: mariaPin, reason: 'regular' }, { as: asBen });
t('a discount over the limit with a manager', bigOk.status === 200 && bigOk.body.approval.approver.id === maria.id, bigOk.body);
await api.op('devices.lock', {}, { as: asBen });
const afterLock = await api.call('test.void', {}, { as: asBen });
t('Switch ends the session (the device is locked again)', afterLock.status === 401 && afterLock.body.code === 'device_locked', afterLock.body);
const mSes = await api.op('devices.unlock', { staff: maria.id, pin: mariaPin }, { as: dev });
const mVoid = await api.call('test.void', {}, { as: { device: paired.device_token, session: mSes.session_token } });
t('a manager voids without an approval', mVoid.status === 200 && mVoid.body.approval === null, mVoid.body);
const reasons = await api.op('approve.reasons', { rule: 'void_fired' }, { as: dev });
t('approve.reasons on a device', reasons.length >= 5 && reasons[0].rule === 'void_fired', reasons);
const saveR = await api.op('approve.reasons-save', { rule: 'no_sale', reasons: [{ code: 'change_given', label: 'Change for a guest' }, { code: 'float_check', label: 'Float check' }] }, { as: 'owner' });
t('approve.reasons-save replaces the list', saveR.length === 2 && saveR[1].code === 'float_check', saveR);
const idle = await api.op('test.idle', { device: paired.device.id, minutes: 30 }, { as: 'owner' });
const afterIdle = await api.call('app.shell', {}, { as: { device: paired.device_token, session: mSes.session_token } });
t('auto-lock: an idle session ends (the minute job)', idle.ended >= 1 && afterIdle.body.who.staff === null, { idle, who: afterIdle.body.who });
const kitchen = await api.op('devices.add', { outlet, name: 'Hot line', kind: 'kitchen' }, { as: 'owner' });
const kPair = await api.op('devices.pair', { code: kitchen.code }, { as: 'anon' });
t('a kitchen screen works without a person (personless kind, auto-lock off)', kPair.device.prefs.auto_lock_min === 0, kPair.device);
await api.op('devices.remove', { device: kPair.device.id }, { as: 'owner' });
const gone = await api.call('app.shell', {}, { as: { device: kPair.device_token } });
t('a removed device stops at once: 401 device_unknown', gone.status === 401 && gone.body.code === 'device_unknown', gone.body);
const here = await api.op('devices.pair-here', { outlet, name: 'Owner tablet', kind: 'host' }, { as: 'owner' });
t('devices.pair-here pairs this browser', here.device_token && here.device.kind === 'host', here.device);
const dl = await api.op('devices.list', { outlet }, { as: 'owner' });
t('devices.list shows online and the person', dl.length >= 2 && dl.some((d) => d.online), dl.map((d) => ({ name: d.name, online: d.online, person: d.person })));

/* ------------------------------------------------------------- sign-up */

const local = await api.call('auth.signup', { name: 'Lina Local', email: 'lina@restaurant.test', password: 'local-pass-1' }, { as: 'anon' });
t('a sign-up on this computer joins at once in the lowest role', local.status === 200 && local.body.status === 'active' && local.body.token && local.body.member.role.code === 'cook', local.body);
const raw = async (name, params, headers) => {
  const r = await fetch(base + '/api/ops/' + name.replace('.', '/'), { method: 'POST', headers: Object.assign({ 'content-type': 'application/json', Origin: base }, headers), body: JSON.stringify(params) });
  return { status: r.status, body: await r.json() };
};
const shared = await raw('auth.signup', { name: 'Sam Shared', email: 'sam@restaurant.test', password: 'shared-pass-1' }, { 'X-Forwarded-For': '203.0.113.7' });
t('a shared-link sign-up joins at once by default', shared.status === 200 && shared.body.status === 'active' && shared.body.member.joined_via === 'shared', shared.body);
await api.op('settings.update', { signup: 'approval_shared' }, { as: 'owner' });
const waits = await raw('auth.signup', { name: 'Wendy Waiting', email: 'wendy@restaurant.test', password: 'shared-pass-2' }, { 'X-Forwarded-For': '203.0.113.8' });
t('with approval on, a shared-link sign-up waits and names the admins', waits.status === 200 && waits.body.status === 'waiting' && !waits.body.token && waits.body.admins.indexOf(DEMO.owner_name) >= 0, waits.body);
const local2 = await api.call('auth.signup', { name: 'Leo Local', email: 'leo@restaurant.test', password: 'local-pass-2' }, { as: 'anon' });
t('with approval on, a sign-up on this computer still joins at once', local2.body.status === 'active', local2.body);
const cantLogin = await api.call('auth.login', { email: 'wendy@restaurant.test', password: 'shared-pass-2' }, { as: 'anon' });
t('a waiting account cannot sign in yet (names the admins)', cantLogin.status === 403 && cantLogin.body.code === 'waiting_approval' && cantLogin.body.data.admins.length >= 1, cantLogin.body);
const note = await api.op('notifications.list', {}, { as: 'owner' });
t('every admin is told at once', note.notifications.some((n) => n.kind === 'signup' && n.title.indexOf('Wendy') >= 0), note.notifications.map((n) => n.title));
const inbox = await api.op('inbox.list', {}, { as: 'owner' });
const waitItem = inbox.sections.filter((x) => x.key === 'signups')[0].items[0];
t('the Inbox lists the waiting sign-up with approve', waitItem && waitItem.kind === 'signup' && waitItem.actions.indexOf('approve') >= 0, inbox.sections);
await api.op('members.approve', { member: waitItem.id }, { as: 'owner' });
const nowIn = await api.call('auth.login', { email: 'wendy@restaurant.test', password: 'shared-pass-2' }, { as: 'anon' });
t('members.approve lets them in', nowIn.status === 200, nowIn.body);
const cookMember = await api.call('settings.update', { business_name: 'Hacked' }, { as: { email: 'lina@restaurant.test', password: 'local-pass-1' } });
t('the lowest role cannot change settings', cookMember.status === 403, cookMember.body);
await api.op('settings.update', { signup: 'open' }, { as: 'owner' });

/* -------------------------------------------------------- proposals */

const prop = await api.op('test.set-phone', { outlet, phone: '+60 3 9999 0000', why: 'The number on Google changed' }, { as: 'agent' });
t('the agent calling a propose op makes a proposal (nothing changes)', prop.proposed === true && prop.proposal && (await api.op('outlets.get', { outlet }, { as: 'owner' })).phone === '+60 3 1234 5678', prop);
const same = await api.op('test.set-phone', { outlet, phone: '+60 3 9999 0000' }, { as: 'agent' });
t('the same change proposed twice adds nothing', same.duplicate_of === prop.proposal, same);
const pget = (await api.op('proposals.get', { proposal: prop.proposal }, { as: 'owner' })).proposal;
t('proposal shape: changes with before and after, stale false', pget.changes.length === 1 && pget.changes[0].before.phone === '+60 3 1234 5678' && pget.changes[0].after.phone === '+60 3 9999 0000' && pget.stale === false, pget);
const agentAccept = await api.call('proposals.accept', { proposal: prop.proposal }, { as: 'agent' });
t('the agent cannot accept its own proposal', agentAccept.status === 403 && agentAccept.body.code === 'agent_not_permitted', agentAccept.body);
const acc = await api.op('proposals.accept', { proposal: prop.proposal }, { as: 'owner' });
t('accept applies it as the person, with an undo window', acc.applied === 1 && acc.proposal.status === 'accepted' && acc.proposal.undo_until !== '' && (await api.op('outlets.get', { outlet }, { as: 'owner' })).phone === '+60 3 9999 0000', acc.proposal);
const und = await api.op('proposals.undo', { proposal: prop.proposal }, { as: 'owner' });
t('undo puts the old value back', und.undone === 1 && und.proposal.status === 'undone' && (await api.op('outlets.get', { outlet }, { as: 'owner' })).phone === '+60 3 1234 5678', und);
const p2 = await api.op('test.set-phone', { outlet, phone: '+60 3 7777 0000' }, { as: 'agent' });
await api.op('outlets.update', { outlet, phone: '+60 3 5555 0000' }, { as: 'owner' });
const p2get = (await api.op('proposals.get', { proposal: p2.proposal }, { as: 'owner' })).proposal;
t('a proposal whose value moved shows stale', p2get.stale === true, p2get);
const acc2 = await api.op('proposals.accept', { proposal: p2.proposal }, { as: 'owner' });
t('accepting a stale change skips it', acc2.applied === 0 && acc2.proposal.changes[0].state === 'stale' && (await api.op('outlets.get', { outlet }, { as: 'owner' })).phone === '+60 3 5555 0000', acc2.proposal);
const set = await api.op('proposals.create', { title: 'Two phones', why: 'test', items: [{ op: 'test.set-phone', params: { outlet, phone: '1' } }, { op: 'test.set-phone', params: { outlet: gb.id, phone: '2' } }] }, { as: 'agent' });
t('proposals.create groups changes', set.proposal.changes.length === 2, set);
const bad2 = await api.call('proposals.create', { items: [{ op: 'staff.add', params: { name: 'x', role: 'server' } }] }, { as: 'agent' });
t('proposals.create refuses ops that are not proposals', bad2.status === 400, bad2.body);
const dis = await api.op('proposals.dismiss', { proposal: set.proposal.id, note: 'Not now' }, { as: 'owner' });
t('dismiss with a note', dis.proposal.status === 'dismissed' && dis.proposal.note === 'Not now', dis.proposal);
await api.op('settings.autonomy', { kind: 'menu', mode: 'auto' }, { as: 'owner' });
const auto = await api.op('test.set-phone', { outlet, phone: '+60 3 4444 0000' }, { as: 'agent' });
t('kind set to auto: the agent call runs directly', auto.phone === '+60 3 4444 0000', auto);
await api.op('settings.autonomy', { kind: 'menu', mode: 'propose' }, { as: 'owner' });

/* -------------------------------------------------- asking the agent */

const tasks = async () => {
  const r = await fetch(base + '/api/_a2app/tasks', { headers: { 'X-A2App-Token': agentToken } });
  const j = await r.json();
  return (j.tasks || (j.result && j.result.tasks) || j.items || []).concat([]);
};
const q = (await api.op('questions.ask', { question: 'How many staff work at Bangsar?', context: 'settings:staff', outlet }, { as: 'owner' })).question;
t('questions.ask fires question_asked once (a request id on the record)', q.ask && q.ask.request !== '' && q.ask.open === true, q.ask);
const shell2 = await api.op('app.shell', {}, { as: 'owner' });
t('the shell counts the open ask', shell2.counts.asks_open >= 1 && shell2.agent.open_asks >= 1, shell2.counts);
const retryOpen = await api.call('agent.retry', { job: 'question_asked', record: q.id }, { as: 'owner' });
t('while the ask is open, Retry is refused (no second fire)', retryOpen.status === 409 && retryOpen.body.code === 'ask_open', retryOpen.body);
const tl = await tasks();
const mine = tl.filter((x) => JSON.stringify(x).indexOf(q.id) >= 0);
t('exactly one task for the question', mine.length === 1, { count: mine.length, sample: tl.slice(0, 2) });
await api.op('test.age-ask', { job: 'question_asked', record: q.id, hours: 25 }, { as: 'owner' });
const inbox2 = await api.op('inbox.list', {}, { as: 'owner' });
const retryItem = inbox2.sections.filter((x) => x.key === 'retry')[0].items.filter((x) => x.data.record === q.id)[0];
t('after 24 hours unpicked the Inbox offers Retry', retryItem && retryItem.actions.indexOf('retry') >= 0, inbox2.sections);
await sleep(16000);
const retried = await api.op('agent.retry', { job: 'question_asked', record: q.id, collection: 'agent_questions' }, { as: 'owner' });
t('Retry fires once more', retried.asked === true && retried.ask.request !== '' && retried.ask.request !== q.ask.request, retried);
const retry2 = await api.call('agent.retry', { job: 'question_asked', record: q.id }, { as: 'owner' });
t('a second Retry right after is refused (one fire)', retry2.status === 409 && retry2.body.code === 'ask_open', retry2.body);
const tl2 = (await tasks()).filter((x) => JSON.stringify(x).indexOf(q.id) >= 0);
t('two tasks in all for that question (the first and the Retry)', tl2.length === 2, tl2.length);
const ans = await api.op('questions.answer', { question: q.id, answer: 'Five people work at Bangsar.' }, { as: 'agent' });
t('the agent answers; the ask closes', ans.question.status === 'answered' && ans.question.ask.ended_at !== '' && ans.question.ask.open === false, ans.question.ask);
const n2 = await api.op('notifications.list', {}, { as: 'owner' });
t('the person who asked is told', n2.notifications.some((n) => n.kind === 'agent' && n.body.indexOf('Five people') >= 0));
const ownAnswer = await api.call('questions.answer', { question: q.id, answer: 'x' }, { as: 'owner' });
t('a person cannot answer as the agent', ownAnswer.status === 403, ownAnswer.body);
const trig = await api.op('agent.triggers', {}, { as: 'agent' });
t('agent.triggers lists question_asked', trig.jobs.some((j) => j.job === 'question_asked' && j.param === 'question_id'), trig);

/* ----------------------------------------------- the agent on deny ops */

for (const [name, params] of [
  ['staff.add', { name: 'X', role: 'server' }],
  ['settings.update', { business_name: 'X' }],
  ['settings.automatic', { key: 'x', on: true }],
  ['tax.save', { outlet, rates: [] }],
  ['outlets.update', { outlet, phone: '1' }],
  ['devices.add', { outlet, name: 'x', kind: 'register' }],
  ['members.invite', { email: 'x@y.co', name: 'X', role: 'manager' }],
  ['roles.add', { name: 'X' }],
  ['test.void', {}],
  ['proposals.undo', { proposal: prop.proposal }],
  ['data.export', { what: 'audit' }],
]) {
  const r = await api.call(name, params, { as: 'agent' });
  t('the agent is refused ' + name + ' (403 agent_not_permitted with the hand-off)', r.status === 403 && r.body.code === 'agent_not_permitted' && r.body.message.indexOf('inbox.route') >= 0, r.body);
}
const route = await api.op('inbox.route', { op: 'test.void', request: 'Table 4 asks to void the second steak', record: outlet }, { as: 'agent' });
t('inbox.route hands it to the people who can', route.routed >= 1, route);

/* ------------------------------------------------- members, PIN, misc */

const inv = await api.op('members.invite', { email: 'mgr@restaurant.test', name: 'Mona Manager', role: 'manager', outlets: [outlet] }, { as: 'owner', pin: true });
t('members.invite (needs the PIN) answers a code', inv.code && inv.member.status === 'invited', inv);
const noPin = await api.call('members.invite', { email: 'x2@restaurant.test', name: 'X', role: 'manager' }, { as: 'owner' });
t('a confirm op without the PIN is refused', noPin.status === 400 && noPin.body.data.param === 'pin', noPin.body);
const joined = await api.op('auth.accept-invite', { email: 'mgr@restaurant.test', code: inv.code, password: 'mona-pass-1' }, { as: 'anon' });
t('the invite is accepted', joined.token && joined.member.status === 'active');
const monaShell = await api.op('app.shell', {}, { as: { email: 'mgr@restaurant.test', password: 'mona-pass-1' } });
t('a manager limited to one outlet sees only it', monaShell.outlets.length === 1 && monaShell.outlets[0].id === outlet, monaShell.outlets);
const monaUs = await api.call('outlets.get', { outlet: us2.body.id }, { as: { email: 'mgr@restaurant.test', password: 'mona-pass-1' } });
t('and cannot read another outlet', monaUs.status === 403, monaUs.body);
const search = await api.op('search.query', { q: 'Maria' }, { as: 'owner' });
t('search finds staff', search.some((x) => x.kind === 'staff' && x.id === maria.id && x.to.indexOf(maria.id) > 0), search);
const exp = await fetch(base + '/api/ops/data/export?what=staff', { headers: { authorization: api.tokens.get(DEMO.owner), Origin: base } });
const csv = await exp.text();
t('data.export downloads CSV', exp.status === 200 && /attachment/.test(exp.headers.get('content-disposition') || '') && csv.split('\n')[0].indexOf('name') >= 0 && csv.indexOf('Maria Lopez') > 0, csv.slice(0, 200));
const guide = await api.op('app.guide', {}, { as: 'agent' });
t('app.guide answers text with the rules', typeof guide.text === 'string' && guide.text.indexOf('inbox.route') > 0 && guide.topics.indexOf('question_asked') >= 0, guide.topics);
const recipe = await api.op('app.guide', { topic: 'question_asked' }, { as: 'agent' });
t('app.guide --topic {job} gives its recipe', recipe.text.indexOf('questions.answer') > 0);
const status = await api.op('app.status', {}, { as: 'anon' });
t('app.status', status.setup_needed === false && status.business_name === DEMO.business, status);
const rec = await api.call('auth.recover', { email: DEMO.owner, recovery_code: s.recovery_code, password: 'new-owner-pass-1' }, { as: 'anon' });
t('the owner recovery code signs in and is replaced', rec.status === 200 && rec.body.recovery_code && rec.body.recovery_code !== s.recovery_code, rec.body);
if (rec.status === 200) api.setToken(DEMO.owner, rec.body.token);
const rec2 = await api.call('auth.recover', { email: DEMO.owner, recovery_code: s.recovery_code, password: 'new-owner-pass-2' }, { as: 'anon' });
t('the old recovery code no longer works', rec2.status === 400, rec2.body);
const act = await api.op('audit.list', { actor: 'staff' }, { as: 'owner' });
t('activity filters by actor kind', act.entries.length > 0 && act.entries.every((e) => e.actor_kind === 'staff'), act.total);

done('flows');
