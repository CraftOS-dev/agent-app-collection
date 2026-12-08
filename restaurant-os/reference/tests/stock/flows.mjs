// Stock flows end to end on a fresh database (phase3-contract section 1):
// units and density conversions; the two yields (Craftable: 100 lb at 90%
// gives 1.11 a lb); a recipe with a stocked prep sub-recipe and a base
// sub-recipe; depletion of many sales equals recipes x sales exactly and is
// idempotent on a repeated close; reopen reverses; a refund with a listed
// reason returns stock; reorder suggestion with its reason; the agent's
// order draft fires once and Send fires order_send once; receiving short and
// substituted lines with a credit request; an invoice price change alerts,
// updates cost and the menu margin; counts post adjustments; variance shows
// seeded waste and theft with caps; menu engineering quadrants; the
// order_draft switch fires once when an item first crosses under its
// reorder point (none when off); the agent cannot post counts or delete;
// a cook on a kitchen screen logs waste and counts but cannot refund.
//   node flows.mjs <app dir> <port>   (fresh database, scratch test hooks)
import { t, done } from '../register/harness.mjs';
import { open, sell, upload, near } from './common.mjs';

const [appDir, portArg] = process.argv.slice(2);
const { api, base, tasksFor } = await open(appDir, Number(portArg || 3249));
const O = { as: 'owner' };
const A = { as: 'agent' };

const s = await api.setup();
const outlet = s.outlet.id;

/* ----------------------------------------------------------- the menu */
const cat = async (name) => (await api.op('categories.add', { name }, O)).id;
const dish = async (category, name, price) => (await api.op('items.add', { category, name, price, status: 'live' }, O)).id;
const mains = await cat('Mains');
const eng = await cat('Grill');
const BURGER = await dish(mains, 'Burger', '12.00');
const CHICKEN_RICE = await dish(mains, 'Chicken rice', '10.00');
const SALAD = await dish(mains, 'Salad', '9.00');
const STAR = await dish(eng, 'Star steak', '20.00');
const PLOW = await dish(eng, 'Plow pie', '10.00');
const PUZ = await dish(eng, 'Puzzle prawns', '25.00');
const DOG = await dish(eng, 'Dog dumplings', '8.00');
t('menu seeded', BURGER && STAR && DOG);

/* ------------------------------------------------- units and yields */
const add = async (p) => api.op('stock-edit.add', Object.assign({ outlet }, p), O);
const beef = await add({ name: 'Beef mince', count_unit: 'kg', cost: '20.00', category: 'Meat', storage: 'Walk-in' });
const bun = await add({ name: 'Brioche bun', count_unit: 'each', cost: '0.50', category: 'Bakery', storage: 'Dry' });
const oil = await add({ name: 'Olive oil', count_unit: 'l', density: 0.91, price: '45.00', per_qty: 5, per_unit: 'l', category: 'Dry goods', storage: 'Dry' });
const onion = await add({ name: 'Onion', count_unit: 'kg', units: JSON.stringify([{ name: 'each', to_count: 0.15 }]), cost: '3.00', category: 'Produce', storage: 'Walk-in' });
const wine = await add({ name: 'House red', count_unit: 'bottle', units: JSON.stringify([{ name: 'ml', to_count: 1 / 750 }, { name: 'case', to_count: 12 }]), cost: '15.00', kind: 'drink', category: 'Beverages', storage: 'Bar' });
const trim = await add({ name: 'Beef trim', count_unit: 'lb', yield_pct: 90, category: 'Meat', storage: 'Walk-in' });
t('items added with a cost per count unit', beef.cost_minor === 2000 && bun.cost_minor === 50 && oil.cost_minor === 900, [beef.cost_minor, bun.cost_minor, oil.cost_minor]);

const conv = await api.op('recipes.preview', { name: 'Conversions', yield_unit: 'portion', yield_qty: 1, lines: JSON.stringify([{ stock_item: oil.id, qty: 1, unit: 'tbsp' }, { stock_item: oil.id, qty: 91, unit: 'g' }, { stock_item: onion.id, qty: 2, unit: 'each' }, { stock_item: wine.id, qty: 150, unit: 'ml' }, { stock_item: wine.id, qty: 1, unit: 'case' }, { stock_item: beef.id, qty: 180, unit: 'g' }, { stock_item: beef.id, qty: 1, unit: 'cup' }]), outlet }, O);
const L = conv.cost.lines;
t('tbsp of oil is 0.015 l', near(L[0].qty_count, 0.015), L[0]);
t('91 g of oil at 0.91 g/ml is 0.1 l (density)', near(L[1].qty_count, 0.1), L[1]);
t('2 each onions at 0.15 kg each is 0.3 kg', near(L[2].qty_count, 0.3), L[2]);
t('150 ml of a 750 ml bottle is 0.2 bottle', near(L[3].qty_count, 0.2), L[3]);
t('a case is 12 bottles', near(L[4].qty_count, 12), L[4]);
t('180 g of beef is 0.18 kg and costs 3.60', near(L[5].qty_count, 0.18) && L[5].cost_minor === 360, L[5]);
t('a cup of beef (no density) is flagged, not guessed', L[6].problem === 'no_conversion' && L[6].known === false && conv.cost.known === false && conv.cost.missing.length === 1, L[6]);

// Craftable item yield: 100 lb bought for 100.00 at 90% yield puts 90 lb in stock at 1.11 a lb.
const meatCo = await api.op('suppliers.add', { name: 'Meat Co', email: 'orders@meat.test', order_channel: 'email', lead_days: 2 }, O);
await api.op('suppliers.item-save', { supplier: meatCo.id, item: trim.id, pack: 'Box 100 lb', pack_qty: 100, price: '100.00', preferred: true }, O);
const trimPo = await api.op('orders.draft', { supplier: meatCo.id, outlet, lines: JSON.stringify([{ item: trim.id, qty_packs: 1 }]) }, O);
await api.op('orders.approve', { order: trimPo.id }, O);
await api.op('orders.mark-sent', { order: trimPo.id, via: 'phone' }, O);
const trimPoFull = await api.op('orders.get', { order: trimPo.id }, O);
await api.op('receiving.receive', { order: trimPo.id, lines: JSON.stringify([{ key: trimPoFull.lines[0].key, received: 1 }]) }, O);
const trimNow = await api.op('stock.item', { item: trim.id, outlet }, O);
t('Craftable: 100 lb at 90% yield adds 90 lb at 1.11 a lb', near(trimNow.here, 90) && trimNow.cost_minor === 111 && Math.abs(trimNow.cost_e4 - 1111111) <= 1, { here: trimNow.here, cost: trimNow.cost_minor, e4: trimNow.cost_e4 });

/* ------------------------------------------ recipes with sub-recipes */
const toms = await add({ name: 'Tomatoes', count_unit: 'kg', cost: '4.00', category: 'Produce', storage: 'Walk-in' });
const mayo = await add({ name: 'Mayonnaise', count_unit: 'kg', cost: '6.00', category: 'Dry goods', storage: 'Walk-in', allergens: JSON.stringify(['eggs']) });
const ketchup = await add({ name: 'Ketchup', count_unit: 'kg', cost: '3.00', category: 'Dry goods', storage: 'Dry' });
const sauce = await add({ name: 'Tomato sauce', count_unit: 'l', kind: 'prep', category: 'Prep', storage: 'Walk-in' });
// Stocked prep: 1.2 kg tomatoes + 50 ml oil make 1 l of sauce: 4.80 + 0.45 = 5.25 a litre.
const sauceR = await api.op('recipes.save', { stock_item: sauce.id, yield_qty: 1, yield_unit: 'l', lines: JSON.stringify([{ stock_item: toms.id, qty: 1.2, unit: 'kg' }, { stock_item: oil.id, qty: 50, unit: 'ml' }]) }, O);
// Base (not stocked): 200 g mayo + 100 g ketchup make 300 g of burger sauce: 1.20 + 0.30 = 1.50 for 0.3 kg.
const baseR = await api.op('recipes.save', { name: 'Burger sauce', yield_qty: 0.3, yield_unit: 'kg', lines: JSON.stringify([{ stock_item: mayo.id, qty: 200, unit: 'g' }, { stock_item: ketchup.id, qty: 100, unit: 'g' }]) }, O);
t('prep and base recipes saved live by a person', sauceR.status === 'live' && baseR.status === 'live' && baseR.kind === 'base', [sauceR, baseR]);
// Burger: 150 g beef 3.00, 1 bun 0.50, 30 g burger sauce 0.15, 50 ml tomato sauce 0.2625, 1 each onion 0.45 = 4.3625
const burgerLines = [{ stock_item: beef.id, qty: 150, unit: 'g' }, { stock_item: bun.id, qty: 1, unit: 'each' }, { recipe: baseR.recipe, qty: 30, unit: 'g' }, { stock_item: sauce.id, qty: 50, unit: 'ml' }, { stock_item: onion.id, qty: 1, unit: 'each' }];
const bR = await api.op('recipes.save', { item: BURGER, lines: JSON.stringify(burgerLines), outlet }, O);
const bG = await api.op('recipes.get', { item: BURGER, outlet }, O);
t('burger plate cost rolls up the base and prep sub-recipes (4.36)', bG.cost.per_portion_minor === 436 && bG.cost.known === true, bG.cost.lines.map((l) => [l.name, l.cost_minor]));
t('burger margin on a 12.00 net price is 63.6%', bG.cost.margin_bp === 6365 || bG.cost.margin_bp === 6364, bG.cost.margin_bp);
t('allergens roll up through the base recipe (eggs from mayonnaise)', bG.cost.allergens.indexOf('eggs') >= 0, bG.cost.allergens);
const contract = await api.op('recipes.list', { outlet }, O);
const bRow = contract.dishes.filter((d) => d.item === BURGER)[0];
t('recipes.list shows the burger with cost and margin', bRow.cost_minor === 436 && bRow.margin_bp > 6000, bRow);

// The menu item sheet panel reads costOf through recipes.get; partial data: a name-only line.
const sR = await api.op('recipes.save', { item: SALAD, lines: JSON.stringify([{ stock_item: toms.id, qty: 120, unit: 'g' }, { name: 'Burrata', qty: 1, unit: 'each' }]), outlet }, O);
const sG = await api.op('recipes.get', { item: SALAD, outlet }, O);
t('costing works with a missing ingredient and flags it', sG.cost.per_portion_minor === 48 && sG.cost.known === false && sG.cost.missing[0].problem === 'not_in_stock', sG.cost);

/* ------------------------------------------------------ depletion */
await api.op('stock-edit.adjust', { item: beef.id, outlet, qty: 20, reason: 'Opening stock' }, O);
await api.op('stock-edit.adjust', { item: bun.id, outlet, qty: 100, reason: 'Opening stock' }, O);
await api.op('stock-edit.adjust', { item: sauce.id, outlet, qty: 5, reason: 'Opening stock' }, O);
await api.op('stock-edit.adjust', { item: onion.id, outlet, qty: 10, reason: 'Opening stock' }, O);
await api.op('stock-edit.adjust', { item: mayo.id, outlet, qty: 5, reason: 'Opening stock' }, O);
await api.op('stock-edit.adjust', { item: ketchup.id, outlet, qty: 5, reason: 'Opening stock' }, O);
const before = {};
for (const id of [beef.id, bun.id, sauce.id, onion.id, mayo.id, ketchup.id]) before[id] = (await api.op('stock.item', { item: id, outlet }, O)).here;
// A week of sales: 1 to 7 burgers a day, 28 in all, as single and multiple lines.
const sales = [];
let sold = 0;
for (let d = 1; d <= 7; d++) {
  const r = await sell(api, [{ item: BURGER, qty: d }]);
  sales.push(r.sale);
  sold += d;
}
const after = {};
for (const id of Object.keys(before)) after[id] = (await api.op('stock.item', { item: id, outlet }, O)).here;
const used = (id) => Math.round((before[id] - after[id]) * 1e6) / 1e6;
t('depletion: beef 0.15 kg x 28 = 4.2 kg', near(used(beef.id), 0.15 * sold), used(beef.id));
t('depletion: buns 28', near(used(bun.id), sold), used(bun.id));
t('depletion: stocked tomato sauce depletes itself, 0.05 l x 28 = 1.4 l', near(used(sauce.id), 1.4), used(sauce.id));
t('depletion: onions 0.15 kg x 28 = 4.2 kg', near(used(onion.id), 4.2), used(onion.id));
t('depletion: base burger sauce explodes into mayo 0.02 kg x 28 = 0.56 kg', near(used(mayo.id), 0.56), used(mayo.id));
t('depletion: and ketchup 0.01 kg x 28 = 0.28 kg', near(used(ketchup.id), 0.28), used(ketchup.id));
const moves = await api.op('stock.moves', { outlet, kind: 'sale', limit: 500 }, O);
t('one move per sale line and stock item (7 sales x 6 items)', moves.moves.length === 42, moves.moves.length);
// A repeated close: paying again with the same key, and paying a paid check with nothing.
const again = await api.op('checks.pay', { check: sales[3].check, payments: [{ tender: 'card', amount_minor: sales[3].total_minor, ref: 'test' }], key: 'k-' + sales[3].check }, O);
const again2 = await api.op('checks.pay', { check: sales[3].check }, O);
const moves2 = await api.op('stock.moves', { outlet, kind: 'sale', limit: 500 }, O);
t('a repeated close never doubles a move', again.sale.id === sales[3].id && again2.sale.id === sales[3].id && moves2.moves.length === 42, moves2.moves.length);

// Reopen reverses; the close that follows depletes again (net the same).
const reopen = await api.call('checks.reopen', { check: sales[0].check }, O);
const beefMid = (await api.op('stock.item', { item: beef.id, outlet }, O)).here;
t('reopening a paid check puts its stock back', reopen.status === 200 && near(beefMid, after[beef.id] + 0.15), [reopen.status, reopen.body && reopen.body.code, beefMid]);
const chk0 = reopen.body.check || reopen.body;
const reclose = await api.op('checks.pay', { check: sales[0].check }, O).catch((e) => e.body);
const beefAfter = (await api.op('stock.item', { item: beef.id, outlet }, O)).here;
t('closing it again depletes again', near(beefAfter, after[beef.id]), [beefAfter, reclose && reclose.sale && reclose.sale.id, chk0 && chk0.status]);

/* ---------------------------------------------- refund with return */
await api.op('stock-edit.settings', { refund_return: JSON.stringify(['wrong_order']) }, O);
const big = sales[6];
const bigSale = await api.op('sales.get', { sale: big.id }, O);
const bunBefore = (await api.op('stock.item', { item: bun.id, outlet }, O)).here;
await api.op('sales.refund', { sale: big.id, lines: JSON.stringify([{ key: bigSale.lines[0].key, qty: 2 }]), refund_reason: 'wrong_order', tender: 'card' }, O);
const bunAfterRefund = (await api.op('stock.item', { item: bun.id, outlet }, O)).here;
t('a refund with a listed reason returns its share (2 of 7 burgers: 2 buns)', near(bunAfterRefund - bunBefore, 2), bunAfterRefund - bunBefore);
await api.op('sales.refund', { sale: big.id, lines: JSON.stringify([{ key: bigSale.lines[0].key, qty: 1 }]), refund_reason: 'overcharged', tender: 'card' }, O);
const bunAfter2 = (await api.op('stock.item', { item: bun.id, outlet }, O)).here;
t('a refund with another reason returns nothing', near(bunAfter2, bunAfterRefund), bunAfter2);

/* ------------------------------------------- reorder and the PO flow */
await api.op('stock-edit.update', { item: beef.id, outlet, par: 20, reorder_at: 18 }, O);
await api.op('suppliers.item-save', { supplier: meatCo.id, item: beef.id, pack: 'Bag 5 kg', pack_qty: 5, price: '95.00', preferred: true }, O);
const ro = await api.op('stock.reorder', { outlet }, O);
const roBeef = ro.groups.flatMap((g) => g.lines).filter((l) => l.item === beef.id)[0];
t('reorder: beef under its point, suggestion in 5 kg bags to par', roBeef && roBeef.packs === 1 && roBeef.supplier === meatCo.id && roBeef.why.indexOf('reorder point of 18 kg') >= 0, roBeef);

const ask1 = await api.op('suppliers.ask-order', { supplier: meatCo.id, outlet }, O);
const ask2 = await api.op('suppliers.ask-order', { supplier: meatCo.id, outlet }, O);
t('Draft order asks your AI agent once; a second click while open does not fire again', ask1.ask !== null && ask2.already === true && (await tasksFor(meatCo.id, 'order_draft')).length === 1, [ask1, ask2]);
const agentDraft = await api.op('orders.draft', { supplier: meatCo.id, outlet }, A);
const supAfter = await api.op('suppliers.get', { supplier: meatCo.id, outlet }, O);
t('the agent drafts the order with reasons; the ask closes', agentDraft.status === 'draft' && agentDraft.made_kind === 'agent' && supAfter.ask.ended_at !== '', [agentDraft.status, supAfter.ask]);
const po = await api.op('orders.get', { order: agentDraft.id }, O);
t('draft lines carry the plain-words reason', po.lines.length === 1 && po.lines[0].reason.indexOf('reorder point') >= 0, po.lines);
const agentApprove = await api.op('orders.approve', { order: po.id }, A);
t('the agent approving is a proposal (no ceiling set)', agentApprove.proposed === true, agentApprove);
await api.op('orders.approve', { order: po.id }, O);
const send1 = await api.op('orders.send', { order: po.id }, O);
const send2 = await api.op('orders.send', { order: po.id }, O);
t('Send fires order_send once', send1.ask !== null && send2.already === true && (await tasksFor(po.id, 'order_send')).length === 1, [send1.ask, send2.already]);
const sent = await api.op('orders.mark-sent', { order: po.id, via: 'email' }, A);
t('the agent marks it sent, the ask closes', sent.status === 'sent' && sent.ask.ended_at !== '', sent);

// Receiving: one line short, one substituted.
const tomCo = await api.op('suppliers.add', { name: 'Green Farm', whatsapp: '+60123456789', order_channel: 'whatsapp' }, O);
await api.op('suppliers.item-save', { supplier: tomCo.id, item: toms.id, pack: 'Case 6 kg', pack_qty: 6, price: '24.00', preferred: true }, O);
await api.op('suppliers.item-save', { supplier: tomCo.id, item: onion.id, pack: 'Sack 10 kg', pack_qty: 10, price: '30.00', preferred: true }, O);
const cherry = await add({ name: 'Cherry tomatoes', count_unit: 'kg', cost: '8.00', category: 'Produce', storage: 'Walk-in' });
const gpo = await api.op('orders.draft', { supplier: tomCo.id, outlet, lines: JSON.stringify([{ item: toms.id, qty_packs: 3 }, { item: onion.id, qty_packs: 2 }]) }, O);
await api.op('orders.approve', { order: gpo.id }, O);
await api.op('orders.mark-sent', { order: gpo.id, via: 'whatsapp' }, O);
const gfull = await api.op('orders.get', { order: gpo.id }, O);
const tl = gfull.lines.filter((l) => l.stock_item === toms.id)[0];
const ol = gfull.lines.filter((l) => l.stock_item === onion.id)[0];
const tomsBefore = (await api.op('stock.item', { item: toms.id, outlet }, O)).here;
const cherryBefore = (await api.op('stock.item', { item: cherry.id, outlet }, O)).here;
const rec = await api.op('receiving.receive', { order: gpo.id, lines: JSON.stringify([{ key: tl.key, received: 2 }, { key: ol.key, received: 1, substitute: cherry.id, pack_qty: 5 }]) }, O);
const tomsAfter = (await api.op('stock.item', { item: toms.id, outlet }, O)).here;
const cherryAfter = (await api.op('stock.item', { item: cherry.id, outlet }, O)).here;
t('short line: 2 of 3 cases in (12 kg), the order is partial', near(tomsAfter - tomsBefore, 12) && rec.status === 'partial', [tomsAfter - tomsBefore, rec.status]);
t('substituted line: the substitute comes into stock (5 kg cherry tomatoes)', near(cherryAfter - cherryBefore, 5), cherryAfter - cherryBefore);
const cr = rec.receipt.credit_request;
t('credit request: 1 case short at 24.00 and the substitution noted', cr && cr.lines.some((x) => x.issue === 'short' && x.amount_minor === 2400) && cr.lines.some((x) => x.issue === 'substituted') && rec.receipt.credit_status === 'requested', cr);
const rec2 = await api.op('receiving.receive', { order: gpo.id, lines: JSON.stringify([{ key: tl.key, received: 1 }]), close: true }, O);
t('the rest of the tomatoes arrive; closed with the onion line still short', rec2.status === 'closed', rec2.status);

/* ------------------------------------- invoice price change and margin */
await api.op('settings.automatic', { key: 'menu_review_on_margin', on: true }, O).catch(() => null);
const burgerBefore = await api.op('recipes.get', { item: BURGER, outlet }, O);
const up = await upload(api, base, 'invoices.upload', { outlet, supplier: meatCo.id, order: po.id }, 'invoice.pdf', 'application/pdf', new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52, 10]));
t('a person uploads an invoice: your AI agent is asked to read it', up.status === 200 && up.body.status === 'waiting' && (await tasksFor(up.body.id, 'invoice_capture')).length === 1, up.body);
await api.op('receiving.receive', { order: po.id, lines: JSON.stringify([{ key: po.lines[0].key, received: 1 }]) }, O);
const beefCostRecv = (await api.op('stock.item', { item: beef.id, outlet }, O)).cost_minor;
const read = await api.op('invoices.read', { invoice: up.body.id, number: 'INV-77', day: '2026-11-19', lines: JSON.stringify([{ name: 'Beef mince bag 5 kg', qty: 1, pack: 'Bag 5 kg', price: '120.00' }]) }, A);
t('the agent reads the lines; unmatched by name stays read', read.status === 'read', read.status);
const fileAsAgent = await api.op('invoices.file', { invoice: up.body.id }, A);
t('the agent gets the file path', typeof fileAsAgent.path === 'string' && fileAsAgent.path.length > 0, fileAsAgent);
const inv0 = await api.op('invoices.get', { invoice: up.body.id }, O);
const link = inv0.guide.filter((g) => g.item === beef.id)[0];
const matched = await api.op('invoices.match', { invoice: up.body.id, lines: JSON.stringify([{ key: inv0.lines[0].key, supplier_item: link.id }]) }, O);
const inv = await api.op('invoices.get', { invoice: up.body.id }, O);
t('matched: a price alert of +26.3% against 95.00', matched.status === 'matched' && inv.price_alerts.length === 1 && inv.price_alerts[0].change_bp === 2632, inv.price_alerts);
t('the match screen shows the burger margin at the new price', inv.effects.some((e) => e.item === BURGER && e.margin_after_bp < e.margin_before_bp), inv.effects);
const agentPost = await api.op('invoices.post', { invoice: inv.id }, A);
t('the agent posting is a proposal', agentPost.proposed === true, agentPost);
await api.op('stock-edit.settings', { margin_drift_pct: 0.5 }, O);
const posted = await api.op('invoices.post', { invoice: inv.id }, O);
t('switch on: a margin that drifts past the threshold asks for a menu review once', posted.reviews.indexOf(BURGER) >= 0 && (await tasksFor(BURGER, 'menu_review')).length === 1, posted.reviews);
const beefNow = await api.op('stock.item', { item: beef.id, outlet }, O);
const burgerAfter = await api.op('recipes.get', { item: BURGER, outlet }, O);
t('posting updates the supplier price', beefNow.suppliers.filter((x) => x.supplier === meatCo.id)[0].price_minor === 12000, beefNow.suppliers);
t('posting revalues stock cost upwards', beefNow.cost_minor > beefCostRecv, [beefCostRecv, beefNow.cost_minor]);
t('and the menu margin follows', burgerAfter.cost.margin_bp < burgerBefore.cost.margin_bp, [burgerBefore.cost.margin_bp, burgerAfter.cost.margin_bp]);
t('a price history row and a price mover', beefNow.price_history.some((h) => h.change_bp === 2632), beefNow.price_history);
const ov = await api.op('stock.overview', { outlet }, O);
t('the overview lists the price mover', ov.movers.some((m) => m.item === beef.id), ov.movers);

/* --------------------------------------------------- variance */
const chicken = await add({ name: 'Chicken thigh', count_unit: 'kg', cost: '10.00', category: 'Poultry', storage: 'Walk-in' });
const rice = await add({ name: 'Jasmine rice', count_unit: 'kg', cost: '2.00', category: 'Dry goods', storage: 'Dry' });
await api.op('recipes.save', { item: CHICKEN_RICE, lines: JSON.stringify([{ stock_item: chicken.id, qty: 200, unit: 'g' }, { stock_item: rice.id, qty: 150, unit: 'g' }]), outlet }, O);
await api.op('stock-edit.adjust', { item: chicken.id, outlet, qty: 20, reason: 'Opening stock' }, O);
await api.op('stock-edit.adjust', { item: rice.id, outlet, qty: 50, reason: 'Opening stock' }, O);
const cA = await api.op('counts.start', { outlet, name: 'Opening', areas: JSON.stringify(['Walk-in', 'Dry']) }, O);
await api.op('counts.enter', { count: cA.id, lines: JSON.stringify([{ stock_item: chicken.id, parts: [{ unit: 'kg', qty: 20 }] }, { stock_item: rice.id, parts: [{ unit: 'kg', qty: 50 }] }]) }, O);
const cApost = await api.op('counts.post', { count: cA.id }, O);
t('a count with nothing different posts no adjustment', cApost.status === 'done' && cApost.adjustments === 0, cApost.adjustments);
for (let i = 0; i < 2; i++) await sell(api, [{ item: CHICKEN_RICE, qty: 5 }]);
await api.op('waste.log', { outlet, item: chicken.id, qty: 1, unit: 'kg', reason: 'dropped' }, O);
const cB = await api.op('counts.start', { outlet, name: 'Week end', blind: true }, O);
await api.op('counts.enter', { count: cB.id, lines: JSON.stringify([{ stock_item: chicken.id, parts: [{ unit: 'kg', qty: 14 }, { unit: 'g', qty: 1000 }] }, { stock_item: rice.id, qty: 48.48, unit: 'kg' }]) }, O);
const cBpost = await api.op('counts.post', { count: cB.id }, O);
t('the count posts adjustments (chicken -2 kg, rice -0.02 kg)', cBpost.adjustments === 2, cBpost);
const chickenNow = (await api.op('stock.item', { item: chicken.id, outlet }, O)).here;
t('stock equals the count after posting (two units added: 14 kg + 1000 g)', near(chickenNow, 15), chickenNow);
const vr = await api.op('variance.report', { outlet }, O);
const vc = vr.items.filter((x) => x.item === chicken.id)[0];
const vrice = vr.items.filter((x) => x.item === rice.id)[0];
t('variance between the two counts is ready', vr.ready === true && vr.from_count.id === cA.id && vr.to_count.id === cB.id, [vr.from_count, vr.to_count]);
t('chicken: theoretical 2 kg (20.00), waste 1 kg (10.00), variance 2 kg (20.00)', near(vc.theo_qty, 2) && near(vc.waste_qty, 1) && near(vc.var_qty, 2) && vc.theo_minor === 2000 && vc.waste_minor === 1000 && vc.var_minor === 2000, vc);
t('the 2% cap leaves 19.60 of the chicken loss', vc.cap_minor === 40 && vc.var_after_cap_minor === 1960, vc);
t('rice: a 0.04 loss under its cap leaves nothing', vrice.var_minor === 4 && vrice.var_after_cap_minor === 0, vrice);
t('top 15 leads with the chicken; actual = theoretical + waste + variance', vr.top[0].item === chicken.id && vc.actual_minor === 5000, vr.top.slice(0, 2));
await api.op('stock-edit.settings', { variance_caps: JSON.stringify({ '*': 200, Poultry: 1000 }) }, O);
const vr2 = await api.op('variance.report', { outlet }, O);
t('a category cap (10% for poultry) applies per item', vr2.items.filter((x) => x.item === chicken.id)[0].var_after_cap_minor === 1800, vr2.items.filter((x) => x.item === chicken.id)[0]);

/* ------------------------------------------------ menu engineering */
const base1 = await add({ name: 'Grill portion', count_unit: 'each', cost: '1.00', category: 'Grill', storage: 'Walk-in' });
const rq = async (item, qty) => api.op('recipes.save', { item, lines: JSON.stringify([{ stock_item: base1.id, qty, unit: 'each' }]), outlet }, O);
await rq(STAR, 5);
await rq(PLOW, 7);
await rq(PUZ, 5);
await rq(DOG, 6);
await sell(api, [{ item: STAR, qty: 10 }, { item: PLOW, qty: 10 }, { item: PUZ, qty: 1 }, { item: DOG, qty: 1 }]);
const en = await api.op('engineering.report', { outlet }, O);
const g = en.categories.filter((c) => c.category === eng)[0];
const cls = {};
for (const x of g.items) cls[x.name] = x.class;
t('popularity threshold 70% of 1/4 = 17.5%', g.threshold_bp === 1750, g.threshold_bp);
t('quadrants: Star, Plowhorse, Puzzle, Dog', cls['Star steak'] === 'star' && cls['Plow pie'] === 'plowhorse' && cls['Puzzle prawns'] === 'puzzle' && cls['Dog dumplings'] === 'dog', cls);
t('average contribution margin weighted by units (9.18)', g.avg_cm_minor === 918, g.avg_cm_minor);
const rv1 = await api.op('engineering.ask', { item: DOG, outlet }, O);
const rv2 = await api.op('engineering.ask', { item: DOG, outlet }, O);
// The menu_review cooldown (15 s) may hold it back after the automatic review above; the minute job sends it.
for (let i = 0; i < 25 && (await tasksFor(DOG, 'menu_review')).length === 0; i++) {
  await api.op('test.send-deferred', {}, O);
  await new Promise((r) => setTimeout(r, 1000));
}
t('a dot asks your AI agent for a menu review once', rv1.ask !== null && rv2.already === true && (await tasksFor(DOG, 'menu_review')).length === 1, rv1);
const note = await api.op('engineering.note', { item: DOG, note: 'Dog: low margin and few sold.' }, A);
t('the agent leaves its review; the ask closes with it', note.ask.ended_at !== '' && note.ask.result.indexOf('Dog') === 0, note.ask);

/* --------------------------------- order_draft switch: once, never when off */
const lettuce = await add({ name: 'Lettuce', count_unit: 'each', cost: '1.00', category: 'Produce', storage: 'Walk-in', par: 10, reorder_at: 4 });
const leafCo = await api.op('suppliers.add', { name: 'Leaf Co', email: 'leaf@x.test' }, O);
await api.op('suppliers.item-save', { supplier: leafCo.id, item: lettuce.id, pack: 'Box of 6', pack_qty: 6, price: '6.00', preferred: true }, O);
await api.op('recipes.save', { item: SALAD, lines: JSON.stringify([{ stock_item: toms.id, qty: 120, unit: 'g' }, { stock_item: lettuce.id, qty: 1, unit: 'each' }]), outlet }, O);
await api.op('stock-edit.adjust', { item: lettuce.id, outlet, qty: 6, reason: 'Opening stock' }, O);
await sell(api, [{ item: SALAD, qty: 3 }]);
await api.op('test.send-deferred', {}, O);
const offAsk = await api.op('suppliers.get', { supplier: leafCo.id, outlet }, O);
t('switch off: crossing under the reorder point asks nothing', offAsk.ask === null && (await tasksFor(leafCo.id, 'order_draft')).length === 0, offAsk.ask);
await api.op('stock-edit.adjust', { item: lettuce.id, outlet, qty: 5, reason: 'Delivery' }, O);
await api.op('settings.automatic', { key: 'order_draft_below_par', on: true }, O);
await sell(api, [{ item: SALAD, qty: 4 }]);
const waiting = await api.op('suppliers.get', { supplier: leafCo.id, outlet }, O);
t('the crossing stores one ask inside the sale close (sent by the minute job)', waiting.ask !== null && waiting.ask.source === 'order_draft_below_par' && waiting.ask.note.indexOf('Lettuce') >= 0, waiting.ask);
// The order_draft cooldown (15 s) holds it back after the Draft order click above; the minute job sends it once it passes.
for (let i = 0; i < 25 && (await tasksFor(leafCo.id, 'order_draft')).length === 0; i++) {
  await api.op('test.send-deferred', {}, O);
  await new Promise((r) => setTimeout(r, 1000));
}
t('switch on: the first crossing asks your AI agent once', (await tasksFor(leafCo.id, 'order_draft')).length === 1);
await sell(api, [{ item: SALAD, qty: 1 }]);
await api.op('test.send-deferred', {}, O);
t('still under the point: no second ask', (await tasksFor(leafCo.id, 'order_draft')).length === 1);

/* -------------------------------------------------- agent rules */
const ac = await api.call('counts.post', { count: cA.id }, A);
t('the agent cannot post a count', ac.status === 403, ac.body);
const ae = await api.call('counts.enter', { count: cB.id, lines: '[]' }, A);
t('the agent cannot enter a count', ae.status === 403, ae.body);
const ad = await api.call('recipes.delete', { recipe: sauceR.recipe }, A);
t('the agent cannot delete a recipe', ad.status === 403, ad.body);
const aa = await api.call('stock-edit.archive', { item: beef.id }, A);
t('the agent cannot archive an item', aa.status === 403, aa.body);
const apr = await api.op('stock-edit.add', { name: 'Saffron', count_unit: 'g', cost: '0.80' }, A);
t('a new stock item from the agent is a proposal', apr.proposed === true, apr);
const ast = await api.op('counts.start', { outlet, name: 'Bar spot check', areas: JSON.stringify(['Bar']) }, A);
t('the agent may start a count', ast.status === 'open', ast);
const ar = await api.op('recipes.save', { item: PUZ, lines: JSON.stringify([{ stock_item: base1.id, qty: 4, unit: 'each' }]) }, A).catch((e) => e);
t('the agent cannot change a live recipe directly', ar.status === 409 && ar.code === 'live_recipe', ar.body || ar);
const dr = await api.op('recipes.ask', { item: CHICKEN_RICE }, O);
const agentDraftR = await api.op('recipes.save', { stock_item: lettuce.id, yield_qty: 1, yield_unit: 'each', lines: JSON.stringify([{ name: 'Water', qty: 1, unit: 'l' }]) }, A).catch((e) => e);
t('Cost this dish asks once; the agent saves a draft recipe', dr.ask !== null && agentDraftR.status === 'draft' && agentDraftR.agent_made === true, [dr.ask, agentDraftR]);

/* ----------------------------------- a cook on a kitchen screen */
const roles = await api.op('roles.list', {}, O);
const cookRole = roles.filter((r) => r.code === 'cook')[0].id;
const kai = (await api.op('staff.add', { name: 'Kai', display_name: 'Kai', role: cookRole, outlets: [outlet], pin: '8642' }, O)).id;
await api.device('kitchen', { name: 'Kitchen' });
const nobody = await api.call('waste.log', { item: bun.id, qty: 2, reason: 'dropped' }, { as: 'device:kitchen' });
t('a kitchen screen with nobody in cannot log waste', nobody.status === 401, nobody.body);
await api.unlock('kitchen', kai, '8642');
const K = { as: 'device:kitchen' };
const kw = await api.call('waste.log', { item: bun.id, qty: 2, reason: 'dropped' }, K);
t('the cook logs waste from the kitchen screen', kw.status === 200 && kw.body.staff === 'Kai' && kw.body.cost_minor === 100, kw.body);
const kc = await api.call('counts.enter', { count: ast.id, lines: JSON.stringify([{ stock_item: wine.id, parts: [{ unit: 'case', qty: 1 }, { unit: 'bottle', qty: 0.5 }] }]) }, K);
t('the cook counts (a case and half a bottle = 12.5)', kc.status === 200 && kc.body.lines.filter((l) => l.stock_item === wine.id)[0].counted === 12.5, kc.body && kc.body.lines && kc.body.lines.filter((l) => l.stock_item === wine.id)[0]);
const kp = await api.call('counts.post', { count: ast.id }, K);
t('the cook cannot post a count', kp.status === 403, kp.body);
const kr = await api.call('sales.refund', { sale: sales[5].id, full: true, tender: 'card' }, K);
t('the cook cannot refund', kr.status === 403, kr.body);

/* ------------------------------------------------------------ prep */
await api.op('stock-edit.update', { item: sauce.id, outlet, par: 6, reorder_at: 2 }, O);
const pl = await api.op('prep.make', { outlet }, O);
const pt = await api.op('prep.today', { outlet }, K);
const pline = pt.lines.filter((l) => l.stock_item === sauce.id)[0];
t('prep list from par: make = par less on hand', pt.saved === true && pline && near(pline.make, 6 - pline.on_hand), pline);
const tomsP = (await api.op('stock.item', { item: toms.id, outlet }, O)).here;
const pd = await api.op('prep.done', { list: pl.id, item: sauce.id, qty: 2 }, K);
const tomsP2 = (await api.op('stock.item', { item: toms.id, outlet }, O)).here;
t('a batch made: 2 l of sauce use 2.4 kg tomatoes', near(tomsP - tomsP2, 2.4) && pd.lines.filter((l) => l.stock_item === sauce.id)[0].done === 2, [tomsP - tomsP2]);

/* ---------------------------------------------- transfers */
const o2 = await api.op('outlets.add', { name: 'Damansara', country: 'MY', region: '14', city: 'Kuala Lumpur' }, O).catch((e) => e.body);
if (o2 && o2.id) {
  const tr = await api.op('transfers.send', { outlet, to: o2.id, lines: JSON.stringify([{ item: rice.id, qty: 5, unit: 'kg' }]) }, O);
  const riceHere = (await api.op('stock.item', { item: rice.id, outlet }, O)).here;
  const rcv = await api.op('transfers.receive', { transfer: tr.id }, O);
  const there = (await api.op('stock.item', { item: rice.id, outlet: o2.id }, O)).here;
  t('transfer: 5 kg rice out here, in there once received', near(riceHere, 43.48) && rcv.status === 'received' && near(there, 5), [riceHere, there]);
} else t('second outlet for transfers', false, o2);

/* --------------------------------------------- home widgets */
const home = await api.op('stock.home', { outlet }, O);
t('Home FOOD COST: theoretical since the last count and the last period actual', home.food_cost.has_data === true && home.food_cost.last_period !== null && home.food_cost.last_period.actual_bp > 0, home.food_cost);
t('Home PRICE MOVERS', home.movers.length >= 1, home.movers);

/* -------------------------------------------- search and the guide */
const sr = await api.op('search.query', { q: 'Beef' }, O);
t('search finds stock items', sr.some((x) => x.kind === 'stock_item' && x.to.indexOf('#/stock/items') === 0), sr);
const gd = await api.op('app.guide', { topic: 'stock' }, A);
t('the guide has a stock section', String(gd.text).indexOf('Depletion is automatic') >= 0, String(gd.text).slice(0, 200));

done('stock flows');
