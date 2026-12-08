/**
 * Catalog: suppliers and their order guides, purchase orders and receiving.
 * Your AI agent adds and edits suppliers and draft orders directly; a
 * supplier price, approving and sending an order are proposals (kind
 * purchasing; approving is automatic only under the outlet's order
 * ceiling); receiving, cancelling and archiving are for people.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const B = (desc) => ({ type: 'boolean', desc: desc });
const OUTLET = S('Outlet id, name or code (default the current one)');
const UNDO = 'lib_stock_undo.restore';
const SUP = S('Supplier id or name', { required: true });
const ORDER = S('Purchase order id', { required: true });

const SFIELDS = {
  name: S('Name'),
  contact: S('Contact person'),
  phone: S('Phone'),
  email: S('Email for orders'),
  whatsapp: S('WhatsApp number for orders'),
  order_channel: S('How orders go out', { enum: ['email', 'whatsapp', 'portal', 'phone'] }),
  lead_days: N('Days from order to delivery'),
  order_days: S('JSON list of weekdays orders are taken (1 Monday to 7 Sunday), e.g. [1,3,5]'),
  min_order: S('Minimum order in major units', { money: true }),
  terms: S('Payment terms'),
  notes: S('Notes'),
};

module.exports = [
  { name: 'suppliers.list', method: 'GET', fn: 'lib_stock_buy.suppliersListOp', perm: 'stock:view', effect: 'read', desc: 'Suppliers with how they take orders, lead days, items on their list, open orders and items to order now.', params: { outlet: OUTLET, archived: B('Archived suppliers instead') } },
  { name: 'suppliers.get', method: 'GET', fn: 'lib_stock_buy.supplierGetOp', perm: 'stock:view', effect: 'read', desc: "A supplier with its order guide at an outlet (items, packs, prices, on hand, par, what to order and why) and its recent orders.", params: { supplier: SUP, outlet: OUTLET } },
  { name: 'suppliers.add', method: 'POST', fn: 'lib_stock_buy.supplierAddOp', perm: 'stock:edit', agent: 'allow', effect: 'write', undo: UNDO, desc: 'Add a supplier with its contact and order channel.', params: Object.assign({}, SFIELDS, { name: S('Name', { required: true }) }) },
  { name: 'suppliers.update', method: 'POST', fn: 'lib_stock_buy.supplierUpdateOp', perm: 'stock:edit', agent: 'allow', effect: 'write', undo: UNDO, desc: 'Change a supplier (only the fields given).', params: Object.assign({ supplier: SUP }, SFIELDS) },
  { name: 'suppliers.archive', method: 'POST', fn: 'lib_stock_buy.supplierArchiveOp', perm: 'stock:edit', agent: 'deny', effect: 'write', desc: 'Archive a supplier (restore true brings it back).', params: { supplier: SUP, restore: B('Bring it back') } },
  { name: 'suppliers.item-save', method: 'POST', fn: 'lib_stock_buy.itemSaveOp', perm: 'stock:edit', agent: 'propose', kind: 'purchasing', effect: 'write', preview: 'lib_stock_buy.previewItemSave', desc: "Put a stock item on a supplier's list or change it: sku, pack, count units per pack, price per pack, preferred. From your AI agent it is a proposal.", params: { supplier: SUP, item: S('Stock item id or name', { required: true }), sku: S('Supplier code'), supplier_name: S("The supplier's own name for it"), pack: S('Pack name, e.g. Case of 12'), pack_qty: N('How much one pack holds'), pack_unit: S('Unit of pack_qty (default the count unit)'), price: S('Price per pack in major units', { money: true }), preferred: B('The supplier to order this item from') } },
  { name: 'suppliers.item-remove', method: 'POST', fn: 'lib_stock_buy.itemRemoveOp', perm: 'stock:edit', agent: 'deny', effect: 'write', desc: "Take an item off a supplier's list.", params: { link: S('Supplier item id', { required: true }) } },
  { name: 'suppliers.ask-order', method: 'POST', fn: 'lib_stock_buy.askOrderOp', perm: 'stock:edit', agent: 'deny', effect: 'write', desc: 'Draft order: ask your AI agent to draft an order for this supplier at an outlet (one ask at a time).', params: { supplier: SUP, outlet: OUTLET, note: S('What to know') } },
  { name: 'orders.list', method: 'GET', fn: 'lib_stock_buy.ordersListOp', perm: 'stock:view', device: true, effect: 'read', desc: 'Purchase orders of an outlet, newest first (status open: draft to partial).', params: { outlet: OUTLET, status: S('draft, approved, sent, partial, received, closed, cancelled or open'), supplier: S('Supplier id or name'), limit: N('At most'), offset: N('Skip') } },
  { name: 'orders.get', method: 'GET', fn: 'lib_stock_buy.ordersGetOp', perm: 'stock:view', device: true, effect: 'read', desc: 'One purchase order with its lines (packs, prices, reasons, received), receipts and the send ask.', params: { order: ORDER } },
  { name: 'orders.draft', method: 'POST', fn: 'lib_stock_buy.draftOp', perm: 'stock:edit', agent: 'allow', effect: 'write', undo: UNDO, desc: "A draft order for a supplier: the lines given, or what is under its reorder point (each line with its reason). The supplier's open draft is updated, never doubled.", params: { supplier: SUP, outlet: OUTLET, lines: S('JSON list of lines: [{"supplier_item":"<supplier item id>","qty_packs":2,"reason":"par 20 kg, 6 kg on hand"}] or [{"item":"<stock item id or name>","qty":12}] (qty in count units, packs worked out); empty takes the reorder suggestions with their reasons'), note: S('Note'), expected: S('Expected delivery day YYYY-MM-DD') } },
  { name: 'orders.update', method: 'POST', fn: 'lib_stock_buy.updateOp', perm: 'stock:edit', agent: 'allow', effect: 'write', undo: UNDO, desc: 'Change a draft order: lines replace the list (qty_packs 0 drops one), note, expected day.', params: { order: ORDER, lines: S('JSON list replacing the lines: [{"supplier_item":"<id>","qty_packs":2,"reason":"why"}] or [{"item":"<stock item id>","qty":12}]; qty_packs 0 drops a line'), note: S('Note'), expected: S('Expected delivery day YYYY-MM-DD') } },
  { name: 'orders.approve', method: 'POST', fn: 'lib_stock_buy.approveOp', perm: 'stock:edit', agent: 'propose', kind: 'purchasing', effect: 'write', preview: 'lib_stock_buy.previewApprove', guard: 'lib_stock_buy.guardApprove', desc: "Approve a draft order. From your AI agent it is a proposal (automatic only under the outlet's order ceiling).", params: { order: ORDER } },
  { name: 'orders.send', method: 'POST', fn: 'lib_stock_buy.sendOp', perm: 'stock:edit', agent: 'propose', kind: 'purchasing', effect: 'write', preview: 'lib_stock_buy.previewSend', desc: "Send an approved order: your AI agent sends it by the supplier's channel and marks it sent. From your AI agent it is a proposal.", params: { order: ORDER, note: S('What to tell the supplier') } },
  { name: 'orders.mark-sent', method: 'POST', fn: 'lib_stock_buy.markSentOp', perm: 'stock:edit', agent: 'allow', effect: 'write', desc: 'The order went out (by email, WhatsApp, portal or phone): it is sent.', params: { order: ORDER, via: S('How it went out', { enum: ['email', 'whatsapp', 'portal', 'phone'] }), note: S('A line about it') } },
  { name: 'orders.cancel', method: 'POST', fn: 'lib_stock_buy.cancelOp', perm: 'stock:edit', agent: 'deny', effect: 'write', desc: 'Cancel an order that is not received yet.', params: { order: ORDER } },
  { name: 'receiving.receive', method: 'POST', fn: 'lib_stock_buy.receiveOp', perm: 'stock:edit', device: true, agent: 'deny', effect: 'write', desc: 'What arrived against an order: packs received per line, damaged packs, a different price, a substitute. Stock comes in at the pack price after yield; short, damaged, substituted and dearer lines make a credit request.', params: { order: ORDER, lines: S('JSON list: [{"key":"<line key>","received":2,"damaged":0,"price":"30.00","substitute":"<stock item>","note":""}]', { required: true }), close: B('Close the order even if short'), note: S('Note') } },
  { name: 'receiving.list', method: 'GET', fn: 'lib_stock_buy.receiptsListOp', perm: 'stock:view', effect: 'read', desc: 'Deliveries received at an outlet with their credit requests.', params: { outlet: OUTLET, credit: S('requested, received or refused'), limit: N('At most') } },
  { name: 'receiving.get', method: 'GET', fn: 'lib_stock_buy.receiptGetOp', perm: 'stock:view', effect: 'read', desc: 'One delivery: lines received, issues and the credit request.', params: { receipt: S('Receipt id', { required: true }) } },
  { name: 'receiving.credit', method: 'POST', fn: 'lib_stock_buy.creditOp', perm: 'stock:edit', agent: 'deny', effect: 'write', desc: 'Record what the supplier did with a credit request: received or refused.', params: { receipt: S('Receipt id', { required: true }), status: S('requested, received or refused', { required: true, enum: ['requested', 'received', 'refused'] }) } },
];
