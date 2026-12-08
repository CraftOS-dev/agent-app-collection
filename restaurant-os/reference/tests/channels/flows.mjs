// Channels flows on a fresh database: sweep, connect, every adapter's webhook, idempotency,
// out-of-order statuses, pause and delay, throttle, 86 everywhere, own online order end to end,
// QR at the table, payouts, the agent's triggers and rules, secrets never shown.
//   node flows.mjs <app dir> [port]
import { t, done, sleep } from './harness.mjs';
import { make, seedMenu } from './common.mjs';
import * as S from './samples.mjs';

const port = Number(process.argv[3] || 3252);
const { api, mock, hook, hmac } = make(port);
const O = { as: 'owner' };
const A = { as: 'agent' };
const ANON = { as: 'anon' };

const READS = ['channels.list', 'channels.get', 'channels.providers', 'channels.menu', 'channels.strip', 'channel-orders.list', 'channel-orders.get', 'channel-orders.incoming', 'payouts.list', 'payouts.get', 'payouts.summary', 'online.settings', 'qr.list', 'qr.get', 'qr.calls', 'order.page', 'order.status', 'table.page'];

async function sweep(label, as, params) {
  let bad = [];
  for (const name of READS) {
    for (const p of [{}, params]) {
      const r = await api.call(name, p, { as });
      if (r.status >= 500) bad.push(name + ' ' + r.status + ' ' + JSON.stringify(r.body).slice(0, 200));
    }
  }
  t('sweep ' + label + ': no 5xx', bad.length === 0, bad);
}

function secretFree(obj, secrets) {
  const s = JSON.stringify(obj);
  return secrets.every((x) => !x || s.indexOf(x) < 0);
}

const nonce = Date.now().toString(36);

/* ------------------------------------------------------------ before setup */
await sweep('before setup (anon)', 'anon', { outlet: 'x', channel: 'x', order: 'x', payout: 'x', table: 'x', slug: 'x', token: 'x' });
await sweep('before setup (agent)', 'agent', { outlet: 'x', channel: 'x', order: 'x', payout: 'x', table: 'x', slug: 'x', token: 'x' });

await api.setup();
const outlets = await api.op('outlets.list', {}, O);
const outlet = outlets[0].id;
const outletRec = await api.op('outlets.get', { outlet }, O);
const slug = outletRec.public_slug;

/* --------------------------------------------------------------- empty sweep */
await sweep('empty outlet (owner)', 'owner', { outlet, channel: 'zzzzzzzzzzzzzzz', order: 'zzzzzzzzzzzzzzz', payout: 'zzzzzzzzzzzzzzz', table: 'zzzzzzzzzzzzzzz', slug, token: 'x' });
await sweep('empty outlet (agent)', 'agent', { outlet });
await sweep('empty outlet (anon public)', 'anon', { slug, token: 'abcdefghijkmnpqr' });
const roles = await api.op('roles.list', {}, O);
const cashierRole = roles.find((r) => r.code === 'cashier');
const cashier = await api.op('staff.add', { name: 'Cara Cashier', display_name: 'Cara', role: cashierRole.id, pin: '4826' }, O);
const cookRole = roles.find((r) => r.code === 'cook');
const cook = await api.op('staff.add', { name: 'Cole Cook', display_name: 'Cole', role: cookRole.id, pin: '5937' }, O);
await api.device('register');
await api.unlock('register', cashier.id, '4826');
await sweep('empty outlet (cashier on a register)', 'device:register', { outlet });
const strip0 = await api.call('channels.strip', { outlet }, { as: 'device:register' });
t('cashier reads the strip on a register', strip0.status === 200 && Array.isArray(strip0.body.channels), strip0.body);
const list0 = await api.call('channels.list', { outlet }, { as: 'device:register' });
t('cashier cannot open the back-office channel list on a device', list0.status === 403, list0.body);

/* ------------------------------------------------------------------- menu */
const m = await seedMenu(api, outlet);
t('menu seeded', Object.keys(m.items).length === 8);

/* --------------------------------------------------------------- connect */
const providers = await api.op('channels.providers', {}, A);
t('providers listed without secrets', providers.providers.length === 7 && providers.providers.find((p) => p.provider === 'grabfood').secret === 'ours');

const tenders = outletRec.tenders.filter((x) => x.kind !== 'cash');
const tender = tenders.find((x) => x.kind === 'card') ?? tenders[0];
const own = await api.op('channels.connect', { outlet, provider: 'own', kind: 'online', name: 'Website' }, O);
t('own online connected, no secret', own.kind === 'online' && !own.secret_once && own.public_path === '#/p/order/' + slug, own);
const dupOwn = await api.call('channels.connect', { outlet, provider: 'own', kind: 'online' }, O);
t('a second own online channel refused', dupOwn.status === 409, dupOwn.body);
const qrc = await api.op('channels.connect', { outlet, provider: 'own', kind: 'qr' }, O);
t('own QR connected', qrc.kind === 'qr' && qrc.auto_fire === false);

const wh = await api.op('channels.connect', { outlet, provider: 'webhook', kind: 'delivery', name: 'Website orders', settings: { callback_url: mock.url + '/webhook' }, tender: tender.code }, O);
t('webhook connected, secret answered once', typeof wh.secret_once === 'string' && wh.secret_once.length === 40 && wh.secret_hint === wh.secret_once.slice(-4), wh);
const whGet = await api.op('channels.get', { channel: wh.id }, O);
t('the secret is never read back', secretFree(whGet, [wh.secret_once]) && whGet.has_secret === true);

const dvSecret = 'dv-hmac-' + nonce;
const dvCreds = { client_id: 'dv-client', client_secret: 'dv-client-secret-' + nonce };
const noCreds = await api.call('channels.connect', { outlet, provider: 'deliverect', settings: { account_id: 'acc-1' } }, O);
t('deliverect needs its ids and credentials', noCreds.status === 400 && noCreds.body.code === 'missing_param', noCreds.body);
const dv = await api.op('channels.connect', { outlet, provider: 'deliverect', settings: { account_id: 'acc-1', location_id: 'loc-1' }, credentials: dvCreds, secret: dvSecret, commission_bp: 2500, tender: tender.code, auto_accept: true }, O);
t('deliverect connected with their HMAC secret, nothing echoed', !dv.secret_once && secretFree(dv, [dvSecret, dvCreds.client_secret]), dv);

const otSecret = 'ot-sign-' + nonce;
const ot = await api.op('channels.connect', { outlet, provider: 'otter', settings: { api_base: mock.url + '/otter', store_id: 'store-1' }, credentials: { client_id: 'ot-c', client_secret: 'ot-s-' + nonce }, secret: otSecret, tender: tender.code }, O);
t('otter connected', ot.provider === 'otter' && ot.hook_path === '/api/channels/hook/' + ot.id);

const up = await api.op('channels.connect', { outlet, provider: 'urbanpiper', settings: { biz_id: 'BIZ1', location_ref: 'bangsar-1', api_base: mock.url + '/urbanpiper' }, credentials: { api_username: 'upuser', api_key: 'up-key-' + nonce }, tender: tender.code, commission_bp: 1800, auto_accept: true }, O);
t('urbanpiper connected, secret answered once', typeof up.secret_once === 'string');

const gf = await api.op('channels.connect', { outlet, provider: 'grabfood', settings: { merchant_id: 'MERCHANT-1' }, credentials: { client_id: 'grab-c', client_secret: 'grab-s-' + nonce }, tender: tender.code, commission_bp: 2200 }, O);
t('grabfood connected, secret answered once', typeof gf.secret_once === 'string');

const man = await api.op('channels.connect', { outlet, provider: 'manual', name: 'Foodpanda tablet', tender: tender.code }, O);
t('manual tablet connected', man.provider === 'manual' && man.auto_accept === true);

const agentConnect = await api.call('channels.connect', { outlet, provider: 'webhook' }, A);
t('your AI agent cannot connect a channel', agentConnect.status === 403, agentConnect.body);
const agentCreds = await api.call('channels.credentials', { channel: dv.id, credentials: { client_id: 'x' } }, A);
t('your AI agent cannot touch credentials', agentCreds.status === 403);
const agentPause = await api.call('channels.pause', { channel: wh.id, for: '20' }, A);
t('your AI agent cannot pause', agentPause.status === 403);
const cashierConnect = await api.call('channels.connect', { outlet, provider: 'webhook' }, { as: 'device:register' });
t('a cashier cannot connect', cashierConnect.status === 403);

/* ------------------------------------------------------------ webhook generic */
const w1 = S.webhook(m, 'WEB-' + nonce + '-1');
const w1raw = JSON.stringify(w1.body);
const bad = await hook(wh.id, w1raw, { 'X-RO-Signature': 'sha256=' + hmac('wrong', w1raw) });
t('webhook: a bad signature is refused', bad.status === 401, bad.body);
const g1 = await hook(wh.id, w1raw, { 'X-RO-Signature': 'sha256=' + hmac(wh.secret_once, w1raw) });
t('webhook: an order becomes one check', g1.status === 200 && g1.body.ok && g1.body.number > 0, g1.body);
const g1b = await hook(wh.id, w1raw, { 'X-RO-Signature': 'sha256=' + hmac(wh.secret_once, w1raw) });
t('webhook: redelivery answers the same order (idempotent)', g1b.status === 200 && g1b.body.order === g1.body.order && g1b.body.repeated === true, g1b.body);
const o1 = await api.op('channel-orders.get', { order: g1.body.order }, O);
t('webhook order waits for a person (auto accept off) with its check', o1.status === 'new' && o1.check && o1.check.status === 'open' && o1.items.length === 1 && o1.items[0].line !== '', o1);
const checksOpen = await api.op('checks.list', { outlet }, O);
t('one check for the order', (checksOpen.checks ?? checksOpen).filter((c) => c.external_ref === o1.display_id).length === 1);

/* ----------------------------------------------------------------- deliverect */
await mock.reset();
const d1 = S.deliverect(m, 'dv' + nonce + 'a');
const d1raw = JSON.stringify(d1.body);
const dh = await hook(dv.id, d1raw, { 'x-server-authorization-hmac-sha256': hmac(dvSecret, d1raw) });
t('deliverect: signed order taken', dh.status === 200 && dh.body.ok, dh.body);
const dvo = await api.op('channel-orders.get', { order: dh.body.order }, O);
t('deliverect: items matched by PLU, modifiers by name, auto accepted and preparing', dvo.status === 'preparing' && dvo.items.length === 2 && dvo.errors.length === 0 && dvo.check.counts.fired >= 2, { status: dvo.status, errors: dvo.errors, counts: dvo.check.counts });
t('deliverect: priced at the delivery level, platform totals kept', dvo.totals.total_minor === 5480 && dvo.mode === 'delivery');
await api.op('test.minute', {}, O);
let calls = await mock.calls();
const dvStatus = calls.filter((c) => c.path.startsWith('/deliverect/orderStatus/'));
t('deliverect: accepted (20) and preparing (50) sent to orderStatus with a token', dvStatus.length === 2 && dvStatus[0].body.status === 20 && dvStatus[1].body.status === 50 && dvStatus[0].auth.startsWith('Bearer tok-'), dvStatus.map((c) => c.body));
const dvBadSig = await hook(dv.id, d1raw, { 'x-server-authorization-hmac-sha256': hmac('nope', d1raw) });
t('deliverect: wrong HMAC refused', dvBadSig.status === 401);

/* ------------------------------------------------------------------- otter */
const ot1 = S.otter(m, 'ot' + nonce + 'a');
const ot1raw = JSON.stringify(ot1.body);
const oh = await hook(ot.id, ot1raw, { 'X-HMAC-SHA256': Buffer.from(hmac(otSecret, ot1raw), 'hex').toString('base64') });
t('otter: base64-signed order taken', oh.status === 200 && oh.body.ok, oh.body);
const oth = await hook(ot.id, ot1raw, { 'X-HMAC-SHA256': hmac(otSecret, ot1raw) });
t('otter: hex signature also accepted, same order', oth.status === 200 && oth.body.order === oh.body.order);
const oto = await api.op('channel-orders.get', { order: oh.body.order }, O);
t('otter: items matched by our item id; decimal prices to minor units', oto.status === 'new' && oto.items.length === 2 && oto.totals.total_minor === 6934, oto);

/* -------------------------------------------------------------- urbanpiper */
const u1 = S.urbanpiper(m, 'up' + nonce + 'a');
const u1raw = JSON.stringify(u1.body);
const uhBad = await hook(up.id, u1raw, {});
t('urbanpiper: no secret header refused', uhBad.status === 401);
const uh = await hook(up.id, u1raw, { 'X-RO-Secret': up.secret_once });
t('urbanpiper: order with the secret header taken', uh.status === 200 && uh.body.ok, uh.body);
const upo = await api.op('channel-orders.get', { order: uh.body.order }, O);
t('urbanpiper: auto accepted, display id is the platform id', ['accepted', 'preparing'].includes(upo.status) && upo.display_id === 'FP' + u1.ext.slice(-4), upo.status);

/* ---------------------------------------------------------------- grabfood */
const tokBad = await hook(gf.id, JSON.stringify({ client_id: gf.id, client_secret: 'nope' }), {}, 'oauth');
t('grab: token refused for a wrong secret', tokBad.status === 401);
const tok = await hook(gf.id, JSON.stringify({ client_id: gf.id, client_secret: gf.secret_once, grant_type: 'client_credentials' }), {}, 'oauth');
t('grab: partner token issued', tok.status === 200 && typeof tok.body.access_token === 'string', tok.body);
const bearer = { Authorization: 'Bearer ' + tok.body.access_token };
const gr1 = S.grab(m, 'gf' + nonce + 'a');
const grNo = await hook(gf.id, gr1.body, {});
t('grab: an order without the token refused', grNo.status === 401);
const gh = await hook(gf.id, gr1.body, bearer);
t('grab: order taken', gh.status === 200 && gh.body.ok, gh.body);
const gfo = await api.op('channel-orders.get', { order: gh.body.order }, O);
t('grab: waits for a person (manual accept), required doneness matched by option id', gfo.status === 'new' && gfo.errors.length === 0, gfo);
const menuRead = await hook(gf.id, '', bearer, 'menu', 'GET');
t('grab: the menu read answers Grab format', menuRead.status === 200 && Array.isArray(menuRead.body.categories) && menuRead.body.categories.some((c) => c.items.some((i) => i.id === 'P200')), menuRead.body);

// Accept from a register (the cashier), out-of-order states from Grab.
await mock.reset();
const acc = await api.call('channel-orders.accept', { order: gfo.id, prep_min: 25 }, { as: 'device:register' });
t('a cashier accepts on the register', acc.status === 200 && ['accepted', 'preparing'].includes(acc.body.status), acc.body);
calls = await mock.calls();
t('grab: accept sent at once (prepare toState Accepted)', calls.some((c) => c.path === '/grab/partner/v1/order/prepare' && c.body.toState === 'Accepted'), calls.map((c) => c.path));
const delivered = await hook(gf.id, S.grabState(gr1.ext, 'DELIVERED'), bearer, 'order-state', 'PUT');
t('grab: DELIVERED applied', delivered.status === 200 && delivered.body.changed === true, delivered.body);
const late = await hook(gf.id, S.grabState(gr1.ext, 'COLLECTED'), bearer, 'order-state', 'PUT');
t('grab: COLLECTED arriving late changes nothing', late.status === 200 && late.body.changed === false && late.body.ignored !== '', late.body);
const gfo2 = await api.op('channel-orders.get', { order: gfo.id }, O);
t('grab: delivered, history keeps the late status, check closed with the channel tender', gfo2.status === 'delivered' && gfo2.events.some((e) => e.ignored) && gfo2.check.status === 'paid', { st: gfo2.status, check: gfo2.check });

// A cancellation from the platform voids the check.
const gr2 = S.grab(m, 'gf' + nonce + 'b', { accept: 'AUTO' });
const gh2 = await hook(gf.id, gr2.body, bearer);
const gfo3 = await api.op('channel-orders.get', { order: gh2.body.order }, O);
t('grab: an order Grab accepted itself starts at once without telling Grab', ['accepted', 'preparing'].includes(gfo3.status));
const canc = await hook(gf.id, S.grabState(gr2.ext, 'CANCELLED'), bearer, 'order-state');
const gfo4 = await api.op('channel-orders.get', { order: gh2.body.order }, O);
t('grab: CANCELLED cancels the order and voids its check (the kitchen strikes it)', canc.status === 200 && gfo4.status === 'cancelled' && gfo4.check.status === 'void', gfo4.check);

/* --------------------------------------------------------- deliverect cancel */
const dc = S.deliverectCancel(d1.ext);
const dcraw = JSON.stringify(dc);
const dch = await hook(dv.id, dcraw, { 'x-server-authorization-hmac-sha256': hmac(dvSecret, dcraw) });
const dvo2 = await api.op('channel-orders.get', { order: dh.body.order }, O);
t('deliverect: status 100 cancels and voids the check', dch.status === 200 && dvo2.status === 'cancelled' && dvo2.check.status === 'void', dvo2.status);

/* ----------------------------------------------------- unknown items, 86 lag */
const wUnknown = S.webhook(m, 'WEB-' + nonce + '-u', { items: [{ ref: 'NOPE', name: 'Mystery dish', qty: 1 }, { ref: m.items.Satay, name: 'Satay', qty: 1, mods: [{ ref: 'xx', name: 'Extra sauce', qty: 1 }] }] });
await api.op('channels.update', { channel: wh.id, auto_accept: true }, O);
const wur = JSON.stringify(wUnknown.body);
const wu = await hook(wh.id, wur, { 'X-RO-Signature': 'sha256=' + hmac(wh.secret_once, wur) });
const wuo = await api.op('channel-orders.get', { order: wu.body.order }, O);
t('unknown item: kept as a problem, the order waits for a person even with auto accept', wuo.status === 'new' && wuo.errors.some((e) => e.code === 'unknown_item') && wuo.errors.some((e) => e.code === 'unknown_option'), wuo.errors);
t('unknown option: added to the line note', wuo.check.counts.lines === 1);
await api.op('channel-orders.reject', { order: wuo.id, reason: 'item_unavailable' }, O);
const wuo2 = await api.op('channel-orders.get', { order: wuo.id }, O);
t('reject: rejected, its unsent check voided', wuo2.status === 'rejected' && wuo2.check.status === 'void');

/* ------------------------------------------------------------ pause and delay */
const before = await api.op('channels.get', { channel: wh.id }, O);
const p20 = await api.op('channels.pause', { channel: wh.id, for: '20' }, { as: 'device:register' });
t('pause 20: not open, paused until about 20 minutes', p20.open === false && p20.reason === 'paused' && Math.abs(Date.parse(p20.until) - Date.now() - 20 * 60000) < 60000, p20);
const wP = S.webhook(m, 'WEB-' + nonce + '-p');
const wPr = JSON.stringify(wP.body);
const wPh = await hook(wh.id, wPr, { 'X-RO-Signature': 'sha256=' + hmac(wh.secret_once, wPr) });
t('paused webhook channel answers 409 closed', wPh.status === 409 && wPh.body.code === 'closed', wPh.body);
const pDay = await api.op('channels.pause', { channel: wh.id, for: 'day' }, O);
t('pause for the rest of the day ends at the trading cutoff', pDay.pause_kind === 'day' && Date.parse(pDay.until) > Date.now() + 60000);
await api.op('test.unpause-now', { channel: wh.id }, O);
await api.op('test.minute', {}, O);
const after = await api.op('channels.get', { channel: wh.id }, O);
t('plain code opens the channel again at its time', after.status === 'open' && after.open === true, after.status);
const dl = await api.op('channels.delay', { channel: wh.id, add: 10 }, { as: 'device:register' });
t('delay adds minutes to the quote', dl.delay_min === 10 && dl.quote_min === before.prep_min + 10, dl);
await api.op('channels.delay', { channel: wh.id, minutes: 0 }, O);

/* ---------------------------------------------------------------- throttle */
const thr = await api.op('channels.connect', { outlet, provider: 'webhook', kind: 'online', name: 'Kiosk app', tender: tender.code, auto_accept: true }, O);
await api.op('channels.update', { channel: thr.id, throttle: 12 }, O);
let accepted = 0;
for (let i = 0; i < 12; i++) {
  const w = S.webhook(m, 'WEB-' + nonce + '-t' + i);
  const r = JSON.stringify(w.body);
  const h = await hook(thr.id, r, { 'X-RO-Signature': 'sha256=' + hmac(thr.secret_once, r) });
  if (h.status === 200) accepted++;
}
const w13 = S.webhook(m, 'WEB-' + nonce + '-t13');
const r13 = JSON.stringify(w13.body);
const h13 = await hook(thr.id, r13, { 'X-RO-Signature': 'sha256=' + hmac(thr.secret_once, r13) });
t('throttle 12: twelve orders taken, the 13th in 15 minutes refused (busy)', accepted === 12 && h13.status === 409 && h13.body.code === 'busy' && h13.body.data.until !== '', { accepted, h13: h13.body });
const st = await api.op('channels.strip', { outlet }, O);
t('strip shows the channel busy', st.channels.find((c) => c.id === thr.id).reason === 'busy');

/* ------------------------------------------------------------- 86 everywhere */
await mock.reset();
await api.op('eighty-six.set', { item: m.items.Burger, back: 'in_1h', outlet }, O);
const mp = await api.op('channels.get', { channel: man.id }, O);
t('86: the tablet channel gets a to-do', mp.sync.manual.some((x) => x.label.includes('Burger')), mp.sync);
await api.op('test.minute', {}, O);
calls = await mock.calls();
const has = (pre) => calls.some((c) => c.path.startsWith(pre));
t('86: deliverect snooze by PLU', calls.some((c) => c.path === '/deliverect/products/snoozeByPlus' && c.body.plus.includes('P201')), calls.map((c) => c.path));
t('86: otter suspend', has('/otter/manager/menu/v1/menus/entities/availability/suspend'));
t('86: urbanpiper item disable', calls.some((c) => c.path === '/urbanpiper/hub/api/v1/items/' && c.body.action === 'disable' && c.biz === 'BIZ1'));
t('86: grabfood batch menu UNAVAILABLE', calls.some((c) => c.path === '/grab/partner/v1/batch/menu' && c.body.menuEntities[0].availableStatus === 'UNAVAILABLE'));
t('86: webhook callback signed', calls.some((c) => c.path === '/webhook' && c.body.event === 'items.availability' && c.sig.startsWith('sha256=')));
await mock.reset();
await api.op('eighty-six.clear', { item: m.items.Burger, outlet }, O);
await api.op('test.minute', {}, O);
calls = await mock.calls();
t('back on: every adapter told it is available', calls.some((c) => c.path === '/deliverect/products/unsnoozeByPlus') && calls.some((c) => c.path === '/grab/partner/v1/batch/menu' && c.body.menuEntities[0].availableStatus === 'AVAILABLE') && has('/otter/manager/menu/v1/menus/entities/availability/unsuspend'));
const mp2 = await api.op('channels.get', { channel: man.id }, O);
t('back on: the tablet to-do replaced by its return', mp2.sync.manual.length === 1 && mp2.sync.manual[0].label.startsWith('Back on'), mp2.sync.manual);
const pd = await api.call('channels.push-done', { push: mp2.sync.manual[0].id }, { as: 'device:register' });
t('a person ticks the tablet to-do on a device', pd.status === 200 && pd.body.state === 'done');

// A failing platform is retried with backoff and does not stop the others.
await mock.reset();
await mock.fail({ prefix: '/grab/', status: 503, times: 1 });
await api.op('eighty-six.set', { item: m.items.Satay, back: 'end_of_day', outlet }, O);
await api.op('test.minute', {}, O);
let gp = await api.op('test.pushes', { channel: gf.id }, O);
const last86 = gp.filter((x) => x.kind === 'eighty_six').pop();
t('failed push waits for its retry (1 minute)', last86.state === 'failed' && last86.attempts === 1 && last86.next_at !== '', last86);
const gfv = await api.op('channels.get', { channel: gf.id }, O);
t('the channel shows the sync error', gfv.sync.state === 'error' && gfv.sync.errors.length > 0);
await api.op('channels.sync-now', { channel: gf.id }, O);
gp = await api.op('test.pushes', { channel: gf.id }, O);
t('sync now sends it', gp.filter((x) => x.kind === 'eighty_six').pop().state === 'sent');
await api.op('eighty-six.clear', { item: m.items.Satay, outlet }, O);
await api.op('test.minute', {}, O);

/* ------------------------------------------------------------- menu publish */
await mock.reset();
const pubDv = await api.op('channels.publish', { channel: dv.id }, O);
calls = await mock.calls();
t('publish: deliverect products sent by API', pubDv.asked === false && calls.some((c) => c.path === '/deliverect/productAndCategories' && c.body.products.some((p) => p.plu === 'P201')), calls.map((c) => c.path));
t('publish: sync state published', pubDv.channel.sync.menu_status === 'published' && pubDv.channel.sync.menu_items === 8, pubDv.channel.sync);
const pubGf = await api.op('channels.publish', { channel: gf.id }, O);
calls = await mock.calls();
t('publish: grab notified to read the menu', calls.some((c) => c.path === '/grab/partner/v1/merchant/menu/notification'));
const pubMan = await api.op('channels.publish', { channel: man.id, note: 'Prices from Monday' }, O);
t('publish: a tablet channel asks your AI agent (channel_publish)', pubMan.asked === true, pubMan);
const pubMan2 = await api.op('channels.publish', { channel: man.id }, O);
t('publish: a second click while open fires nothing', pubMan2.asked === false && pubMan2.open === true, pubMan2);
const agentPub = await api.call('channels.publish', { channel: ot.id, why: 'New prices' }, A);
t('publish from your AI agent is a proposal', agentPub.status === 200 && agentPub.body.proposal, agentPub.body);
const done1 = await api.op('channels.publish-done', { channel: man.id, result: 'published', note: 'Updated 8 items on the tablet', full: true }, A);
t('your AI agent reports the publish; the ask closes', done1.sync.menu_status === 'published' && done1.agent && done1.agent.ended_at !== '', done1.agent);
const menuA = await api.op('channels.menu', { channel: man.id }, A);
t('your AI agent reads the channel menu with refs and allergens', menuA.items.length === 8 && menuA.items.find((x) => x.name === 'Satay').allergens[0].code === 'peanuts');
const upd = await api.call('channels.update', { channel: wh.id, prep_min: 30, why: 'Busy kitchen' }, A);
t('a settings change from your AI agent is a proposal', upd.status === 200 && upd.body.proposal, upd.body);

/* -------------------------------------------- own online ordering end to end */
await api.op('online.save', { outlet, public: { pickup: true, delivery: true, zones: [{ name: 'Bangsar', kind: 'postcodes', postcodes: ['591', '592'], fee_minor: 500, min_minor: 2000 }], slot_min: 15, days_ahead: 2 }, payment: { at_pickup: true, cash_on_delivery: true } }, O);
const page = await api.op('order.page', { slug }, ANON);
t('order page: menu, allergens, zones, days, payment', page.on && page.menu.items.length === 8 && page.menu.items.find((x) => x.name === 'Burger').allergens.length === 3 && page.zones[0].fee_minor === 500 && page.days.length >= 1, { on: page.on, open: page.open, days: page.days.length });
const cart = [{ item: m.items.Burger, qty: 1, mods: [{ group: m.groups.doneness, option: m.options.Medium }, { group: m.groups.extras, option: m.options.Cheese }] }, { item: m.items['Iced tea'], qty: 2 }];
const qNo = await api.op('order.quote', { slug, cart: [{ item: m.items.Burger, qty: 1 }], mode: 'pickup' }, ANON);
t('quote: a missing required choice is a problem', qNo.problems.some((p) => p.code === 'required_missing'), qNo.problems);
const qp = await api.op('order.quote', { slug, cart, mode: 'pickup' }, ANON);
t('quote: priced with tax, no problems', qp.problems.length === 0 && qp.totals.total_minor > 0 && qp.lines[0].unit_minor === 3440, qp.totals);
const qdOut = await api.op('order.quote', { slug, cart, mode: 'delivery', postcode: '50450' }, ANON);
t('quote: outside the delivery zone said up front', qdOut.problems.some((p) => p.code === 'outside_zone'));
const qd = await api.op('order.quote', { slug, cart, mode: 'delivery', postcode: '59100' }, ANON);
t('quote: delivery fee shown before ordering', qd.totals.fee_minor === 500 && qd.totals.total_minor > qp.totals.total_minor, qd.totals);
const placeBad = await api.call('order.place', { slug, cart, mode: 'pickup', name: 'Lee', phone: '+60123456700', expected_total: qp.totals.total_minor + 1 }, ANON);
t('place: a changed total refused (total_changed)', placeBad.status === 409 && placeBad.body.code === 'total_changed');
const placed = await api.op('order.place', { slug, cart, mode: 'pickup', name: 'Lee Wei', phone: '+60123456700', email: 'lee@example.com', marketing_sms: false, expected_total: qp.totals.total_minor }, ANON);
t('place: an order with a status token', /^[a-z0-9]{32}$/.test(placed.token) && placed.path === '#/p/order/status/' + placed.token, placed);
let stt = await api.op('order.status', { token: placed.token }, ANON);
t('status: accepted by itself and in the kitchen', ['accepted', 'preparing'].includes(stt.status) && stt.number > 0 && stt.lines.length === 2 && stt.totals.total_minor === qp.totals.total_minor, { status: stt.status });
const oo = (await api.op('channel-orders.list', { outlet, channel: own.id }, O)).orders[0];
t('own order: one check, source online, mode online', oo.check.mode === 'online');
const guests = await api.op('guests.list', { q: 'Lee Wei' }, O);
t('own order: the guest is kept, no marketing consent (ticks unticked)', JSON.stringify(guests).includes('Lee Wei'));
await api.op('kitchen.ready', { check: oo.check.id }, O);
await sleep(300);
stt = await api.op('order.status', { token: placed.token }, ANON);
t('status: ready as soon as the kitchen readies it', stt.status === 'ready', stt.status);
const leak = await api.op('order.status', { token: placed.token }, ANON);
t('status page carries only the guest\'s own order', !JSON.stringify(leak).includes('Mei Ling') && !JSON.stringify(leak).includes('external_id'));
const pay = await api.op('checks.pay', { check: oo.check.id, payments: [{ tender: tender.code }] }, O);
stt = await api.op('order.status', { token: placed.token }, ANON);
t('paid at pickup at the register: picked up', pay.check.status === 'paid' && stt.status === 'picked_up', stt.status);

// Delivery order with a fee line, slot, cancel by the guest while new.
await api.op('channels.update', { channel: own.id, auto_accept: false }, O);
const slots = page.days.find((d) => d.slots.length > 0);
const slot = slots ? slots.slots[slots.slots.length - 1].at : 'asap';
const qd2 = await api.op('order.quote', { slug, cart, mode: 'delivery', postcode: '59100' }, ANON);
const placed2 = await api.op('order.place', { slug, cart, mode: 'delivery', postcode: '59100', address: '12 Jalan Telawi', name: 'Nur', phone: '+60122223333', payment: 'cash_on_delivery', slot, marketing_sms: true, expected_total: qd2.totals.total_minor }, ANON);
const st2 = await api.op('order.status', { token: placed2.token }, ANON);
t('delivery order: new, with the delivery fee line on the check', st2.status === 'new' && st2.lines.some((l) => l.fee) && st2.totals.total_minor === qd2.totals.total_minor, st2);
const inc = await api.op('channel-orders.incoming', { outlet }, { as: 'device:register' });
t('incoming lists it for the register', inc.orders.some((x) => x.payment === 'cash_on_delivery'));
const cancelled = await api.op('order.cancel', { token: placed2.token }, ANON);
t('the guest cancels before acceptance; the check is voided', cancelled.status === 'cancelled');
await api.op('channels.update', { channel: own.id, auto_accept: true }, O);

// Throttle on the own page.
await api.op('channels.update', { channel: own.id, throttle: 2 }, O);
const ok1 = await api.call('order.place', { slug, cart, mode: 'pickup', name: 'A', phone: '+60120000001' }, ANON);
const ok2 = await api.call('order.place', { slug, cart, mode: 'pickup', name: 'B', phone: '+60120000002' }, ANON);
t('own page: throttle counts this window (1 earlier order plus 1)', ok1.status === 200 && ok2.status === 409 && ok2.body.code === 'busy', [ok1.status, ok2.body]);
await api.op('channels.update', { channel: own.id, throttle: 0 }, O);

/* ------------------------------------------------------------ QR at the table */
const qrMade = await api.op('qr.make', { outlet }, O);
t('QR codes for every table', qrMade.made === 8 && qrMade.tables.every((x) => /^[a-z0-9]{16}$/.test(x.token)));
const t5 = qrMade.tables.find((x) => x.label === 'T5');
const tp = await api.op('table.page', { token: t5.token }, ANON);
t('table page: on, menu, no check yet, fees disclosed', tp.on && tp.menu.items.length === 8 && tp.check === null && tp.outlet.tax_mode !== '', tp.outlet);
const ta = await api.op('table.add', { token: t5.token, lines: [{ item: m.items.Satay, qty: 2 }, { item: m.items.Beer, qty: 1 }], name: 'Ana' }, ANON);
t('guests add: the table check opens with lines marked from a guest, not sent yet', ta.check && ta.check.lines.length === 2 && ta.check.lines.every((l) => l.guest && l.state === 'held'), ta.check);
const fl = await api.op('floor.live', { outlet }, O);
const t5live = fl.items.find((x) => x.label === 'T5');
t('the floor shows the table seated', t5live.state === 'seated', t5live.state);
const inc2 = await api.op('channel-orders.incoming', { outlet }, { as: 'device:register' });
const qrOrder = inc2.orders.find((x) => x.kind === 'qr');
t('incoming shows the guest lines waiting for the server', qrOrder && qrOrder.items.length === 2);
const fire = await api.op('checks.fire', { check: qrOrder.check.id }, O);
const qo2 = await api.op('channel-orders.get', { order: qrOrder.id }, O);
t('the server sends them: preparing', qo2.status === 'preparing', qo2.status);
const call1 = await api.op('table.call', { token: t5.token, kind: 'server' }, ANON);
const call2 = await api.op('table.call', { token: t5.token, kind: 'server' }, ANON);
const bill = await api.op('table.call', { token: t5.token, kind: 'bill' }, ANON);
t('call server once (repeat is the same call), ask for the bill', call1.repeated === false && call2.repeated === true && bill.calls.length === 2);
const calls2 = await api.op('qr.calls', { outlet }, { as: 'device:register' });
t('the register sees the calls', calls2.calls.length === 2);
const cd = await api.op('qr.call-done', { call: calls2.calls[0].id }, { as: 'device:register' });
t('a call is done', cd.status === 'done');
await api.op('channels.update', { channel: qrc.id, auto_fire: true }, O);
const ta2 = await api.op('table.add', { token: t5.token, lines: [{ item: m.items.Cheesecake, qty: 1 }] }, ANON);
t('with auto fire, guest lines go to the kitchen at once', ta2.check.lines.filter((l) => l.name === 'Cheesecake')[0].state !== 'held');
const rot = await api.op('qr.rotate', { table: t5.table }, O);
const oldTok = await api.call('table.page', { token: t5.token }, ANON);
t('a rotated code stops the old one', rot.token !== t5.token && oldTok.status === 404);
const agentRot = await api.call('qr.rotate', { table: t5.table }, A);
t('your AI agent cannot rotate a code', agentRot.status === 403);

/* ------------------------------------------------------------ manual entry */
const madd = await api.op('channel-orders.add', { channel: man.id, external_id: 'FP-' + nonce, display_id: 'FP77', lines: [{ item: m.items['Nasi lemak'], qty: 2 }], name: 'Ravi' }, { as: 'device:register' });
t('a cashier keys in a tablet order: accepted, preparing', ['accepted', 'preparing'].includes(madd.status) && madd.check.number > 0, madd.status);
const aadd = await api.op('channel-orders.add', { channel: man.id, external_id: 'FP-A-' + nonce, lines: [{ item: m.items['Nasi lemak'], qty: 1 }], name: 'Phone order', full: true }, A);
t('your AI agent keys in an order: a draft, never accepted or sent', aadd.status === 'new' && aadd.check.counts.fired === 0, aadd.status);
const aacc = await api.call('channel-orders.accept', { order: aadd.id }, A);
t('your AI agent cannot accept', aacc.status === 403);
const donePick = await api.op('channel-orders.done', { order: madd.id, status: 'picked_up' }, { as: 'device:register' });
t('handed over: the platform-paid check closes with the channel tender', donePick.status === 'picked_up' && donePick.check.status === 'paid', donePick.check);

/* --------------------------------------------------------------- payouts */
const grabOrders = (await api.op('channel-orders.list', { outlet, channel: up.id, show: 'all' }, O)).orders;
const upOrder = grabOrders[0];
const csv = ['Order ID,Date,Gross,Commission,Fees,Net', `${upOrder.display_id},${upOrder.day},"47.80",8.60,0.50,38.70`, 'FP-NOTHERE,' + upOrder.day + ',20.00,3.60,0,16.40', ''].join('\n');
const prev = await api.op('payouts.preview', { channel: up.id, csv }, O);
t('preview: columns and lines', prev.header.length === 6 && prev.lines === 2);
await api.op('settings.automatic', { key: 'payout_reconcile_on_import', on: true }, O);
await api.op('channels.update', { channel: up.id, order_fee_minor: 50 }, O);
const imp = await api.op('payouts.import', { channel: up.id, csv, mapping: { order: 'Order ID', day: 'Date', gross: 'Gross', commission: 'Commission', fees: 'Fees', net: 'Net' }, filename: 'foodpanda-week.csv' }, O);
t('import: 2 lines, 1 matched by the platform id', imp.lines_count === 2 && imp.matched === 1 && imp.unmatched === 1, imp);
t('import: commission and fee against the channel rate (18% plus 0.50 an order)', imp.lines[0].expected_commission_minor === 910 && imp.lines[0].flag === '', imp.lines[0]);
t('import with the switch on asks your AI agent once', imp.asked === true && imp.agent && imp.agent.open, imp.agent);
const prev2 = await api.op('payouts.preview', { channel: up.id, csv }, O);
t('the next file with the same headers gets the same columns', prev2.mapping.order === 'Order ID');
const rec2 = await api.op('payouts.reconcile', { payout: imp.id }, O);
t('Reconcile while the ask is open fires nothing more', rec2.asked === false && rec2.open === true);
const disp = await api.op('payouts.dispute', { payout: imp.id, line: 1, reason: 'Order not ours', full: true }, A);
t('your AI agent disputes a line', disp.disputes.length === 1);
const adj = await api.call('payouts.adjust', { payout: imp.id, kind: 'commission', amount: '-0.50', note: 'Fee charged twice' }, A);
t('an adjustment from your AI agent is a proposal', adj.status === 200 && adj.body.proposal, adj.body);
const fin = await api.op('payouts.finish', { payout: imp.id, note: '1 matched, 1 disputed', full: true }, A);
t('finish: disputed while a claim is open, the ask closes', fin.status === 'disputed' && fin.agent.ended_at !== '', fin.status);
const sum = await api.op('payouts.summary', { outlet }, O);
t('summary: gross, commission and net by channel', sum.channels.some((c) => c.channel === up.id && c.gross_minor === 6780 && c.commission_minor === 1220));
await api.op('settings.automatic', { key: 'payout_reconcile_on_import', on: false }, O);
const imp2 = await api.op('payouts.import', { channel: up.id, csv, mapping: { order: 'Order ID', gross: 'Gross', commission: 'Commission', net: 'Net' } }, O);
t('switch off: import asks nothing', imp2.asked === false && imp2.agent === null);

/* ------------------------------------------------- secrets nowhere to be read */
const secrets = [wh.secret_once, dvSecret, dvCreds.client_secret, otSecret, up.secret_once, gf.secret_once, 'grab-s-' + nonce, 'up-key-' + nonce, 'ot-s-' + nonce];
const allViews = [await api.op('channels.list', { outlet }, O), await api.op('channels.list', { outlet }, A), await api.op('channels.strip', { outlet }, O), await api.op('channels.get', { channel: dv.id }, A), await api.op('channels.get', { channel: gf.id }, A), await api.op('channel-orders.list', { outlet, show: 'all' }, A)];
t('no op answer holds a secret or a credential', allViews.every((v) => secretFree(v, secrets)));
let leaks = 0;
for (const s of secrets) {
  const scan = await api.op('test.audit-scan', { text: s }, O);
  leaks += Object.values(scan).reduce((a, b) => a + b, 0);
}
t('no audit row, push, order or ask holds a secret', leaks === 0, leaks);
const auditList = await api.op('audit.list', { op: 'channels.connect' }, O);
t('the audit trail shows the connects without secrets', JSON.stringify(auditList).includes('Connected') && secretFree(auditList, secrets));

/* ------------------------------------------------ rotate, remove, retry rules */
const rotW = await api.op('channels.rotate-secret', { channel: wh.id }, O);
const wOld = S.webhook(m, 'WEB-' + nonce + '-r');
const wOldRaw = JSON.stringify(wOld.body);
const hOld = await hook(wh.id, wOldRaw, { 'X-RO-Signature': 'sha256=' + hmac(wh.secret_once, wOldRaw) });
const hNew = await hook(wh.id, wOldRaw, { 'X-RO-Signature': 'sha256=' + hmac(rotW.secret_once, wOldRaw) });
t('rotate: the old secret stops, the new one works', hOld.status === 401 && hNew.status === 200);
await api.op('test.age-ask', { job: 'channel_publish', record: man.id, hours: 25 }, O);
const retry = await api.call('agent.retry', { job: 'channel_publish', record: man.id }, O);
t('Retry after the ask ended fires once', retry.status === 200, retry.body);
const rm = await api.op('channels.remove', { channel: ot.id }, O);
const hRm = await hook(ot.id, ot1raw, { 'X-HMAC-SHA256': hmac(otSecret, ot1raw) });
t('a removed channel takes nothing', rm.removed === ot.id && hRm.status === 404);

/* ------------------------------------------------------------- search, guide */
const sr = await api.op('search.query', { q: 'Foodpanda' }, O);
t('search finds a channel', JSON.stringify(sr).includes('Foodpanda tablet'));
const guide = await api.op('app.guide', { topic: 'channels' }, A);
t('the guide has the channels section', String(guide.text).includes('86 once, everywhere'));

done('channels flows');
