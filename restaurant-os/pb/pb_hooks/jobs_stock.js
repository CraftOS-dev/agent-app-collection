/**
 * Stock jobs for your AI agent (plain data; lib_agent.js and
 * tools/gen_triggers.mjs read it). One job per kind of work, fired with the
 * record's id by a person's click or, when the owner switched it on, by the
 * event named in `automatic`. Never by a timer. app.guide --topic {job}
 * gives the recipe with the task steps lib_guide.js adds; `summary` writes
 * the line the person reads when the work arrives.
 */
module.exports = [
  {
    job: 'recipe_draft',
    param: 'item_id',
    collection: 'menu_items',
    record: 'dish',
    label: 'name',
    cooldown: 15,
    title: 'Draft the recipe of a dish',
    automatic: null,
    deliver: [
      { op: 'recipes.save', param: 'item' },
      { op: 'recipes.change', param: 'recipe', via: 'lib_stock_recipes.dishOfRecipe', hint: 'the live recipe id' },
    ],
    first: { op: 'items.get', param: 'item' },
    summary: 'lib_stock_recipes.askResult',
    instruction:
      'Draft the recipe of one dish so the owner sees its plate cost. items.get --item {item_id}; recipes.get --item {item_id}: the recipe, price, margin. stock.items --q "{ingredient}": count units, costs. recipes.save --item {item_id} --yield_qty 1 --lines \'[{"stock_item":"<id>","qty":0.18,"unit":"kg"},{"name":"Basil","qty":5,"unit":"g"}]\' per portion (a stock item where one exists, a name where not); a live recipe: recipes.change --recipe {its id} with the same params (a proposal). Either closes the ask with cost and margin. Propose a missing ingredient with stock-edit.add. Never invent prices.',
    recipe: [
      'Draft the recipe of one dish (recipe_draft). The note says what the person wants (portions, method).',
      '1) items.get --item {item_id} answers { id, name, description, category_name, at_outlet: { prices: { default } } }; recipes.get --item {item_id} --outlet {outlet} answers { name, recipe (a draft so far, or null), cost: { per_portion_minor, net_minor, margin_bp, food_cost_bp, missing: [{ name, problem }] } }.',
      '2) stock.items --q "{ingredient}" (or with no q: every item) answers { items: [{ id, name, count_unit, cost_minor (per count unit), on_hand }] }: ingredients already in stock.',
      '3) recipes.save --item {item_id} --yield_qty 1 --note "{method in a line}" --lines \'[{"stock_item":"<stock item id>","qty":0.12,"unit":"kg"},{"name":"Kangkung","qty":30,"unit":"g"}]\': quantities per portion, units kg, g, l, ml, each or a unit of the item; a stock item where one exists, a name for one not in stock yet. Your recipes are drafts (a person publishes). The answer: { recipe, cost_minor, lines, missing, notes }.',
      '3b) The dish already has a live recipe (recipes.get answers recipe.status live; recipes.save refuses it): propose your version instead with recipes.change --recipe {recipe.id} --yield_qty 1 --note "..." --lines \'[...]\' (the same params). It becomes a proposal named after the dish with the cost before and after, and it closes the ask: the person reads the plate cost, food cost and margin before and after and what you added or dropped. Do not also run agent.ask-end.',
      '4) An ingredient not in stock yet: stock-edit.add --name "{name}" --count_unit kg --category produce --why "{used in the recipe of the dish}" (a proposal; a cost only when you know it). Never invent prices or quantities the dish does not need.',
    ],
  },
  {
    job: 'invoice_capture',
    param: 'document_id',
    collection: 'invoices',
    record: 'invoice',
    label: 'filename',
    outlet: 'outlet',
    cooldown: 15,
    title: 'Read a supplier invoice',
    automatic: null,
    deliver: [
      { op: 'invoices.read', param: 'invoice' },
      { op: 'invoices.fail', param: 'invoice' },
    ],
    first: { op: 'invoices.get', param: 'invoice' },
    instruction:
      'Read one supplier invoice. invoices.get --invoice {document_id}: supplier, order, the supplier item list. invoices.file --invoice {document_id}: the path (a small text file comes inline). invoices.read --invoice {document_id} --number "{no}" --day YYYY-MM-DD --supplier "{name}" --total 120.50 --lines \'[{"name":"Tomatoes","sku":"T6","qty":2,"pack":"Case 6 kg","price":"18.40"}]\' (qty in packs, price per pack); invoices.match for lines left unmatched. Never post it. Unreadable: invoices.fail --invoice {document_id} --reason "{why}".',
    recipe: [
      'Read one supplier invoice (invoice_capture).',
      '1) invoices.get --invoice {document_id} answers the invoice with supplier, order and the supplier item list [{ id, name, sku, pack, pack_qty, price_minor }]. invoices.file --invoice {document_id} answers { path, mime, size } (content inline for a small text file): read it.',
      '2) invoices.read --invoice {document_id} --number "{invoice no}" --day YYYY-MM-DD --supplier "{name or id}" --total 120.50 --lines \'[{"name":"Tomatoes 6 kg","sku":"T6","qty":2,"pack":"Case 6 kg","price":"18.40"}]\': every line as printed, qty in packs, price per pack in major units.',
      '3) Lines that did not match by themselves: invoices.match --invoice {document_id} --lines \'[{"key":"<line key>","supplier_item":"<id>"}]\' or \'[{"key":"<line key>","item":"<stock item>","pack_qty":6,"pack_unit":"kg"}]\'.',
      '4) A person checks the price alerts and posts it. A file you cannot read: invoices.fail --invoice {document_id} --reason "{why, and what would help}".',
    ],
  },
  {
    job: 'order_draft',
    param: 'supplier_id',
    collection: 'suppliers',
    record: 'supplier',
    label: 'name',
    cooldown: 15,
    title: 'Draft a purchase order for a supplier',
    automatic: { key: 'order_draft_below_par', label: 'When an item first drops under its reorder point', tip: 'Your AI agent drafts an order for that item\'s supplier. A person approves and sends it.' },
    deliver: [{ op: 'orders.draft', param: 'supplier' }],
    first: { op: 'suppliers.get', param: 'supplier' },
    summary: 'lib_stock_buy.askResult',
    instruction:
      'Draft one purchase order. suppliers.get --supplier {supplier_id} --outlet {outlet}: the order guide (on hand, par, suggested packs with reasons), lead days, minimum order. orders.draft --supplier {supplier_id} --outlet {outlet} takes the suggestions with their reasons in one call; to change them give --lines \'[{"supplier_item":"<id>","qty_packs":2,"reason":"why"}]\'. Reach the minimum order when it makes sense. Never approve or send it. orders.draft delivers; its answer has the number, lines and total.',
    recipe: [
      'Draft one purchase order (order_draft). The note says why (a person asked, or an item dropped under its reorder point).',
      '1) suppliers.get --supplier {supplier_id} --outlet {outlet} answers { supplier: { name, order_channel, lead_days, min_order_minor, order_days }, guide: [{ supplier_item, name, pack, on_hand, par, reorder_at, suggest_packs, reason, price_minor }], orders: [...] }.',
      '2) orders.draft --supplier {supplier_id} --outlet {outlet} drafts the suggested lines with their reasons in one call (the supplier\'s open draft is updated, never doubled). To change quantities: --lines \'[{"supplier_item":"<id>","qty_packs":2,"reason":"par 20 kg, 6 kg on hand"}]\' (or [{"item":"<stock item id>","qty":12}]). The answer: { id, number, lines, lines_list: [{ key, stock_item, supplier_item, name, pack, qty_packs }], total_minor, expected } (orders.update takes the same keys).',
      '3) Reach the minimum order when it makes sense. Never approve or send it: a person does.',
    ],
  },
  {
    job: 'order_send',
    param: 'po_id',
    collection: 'purchase_orders',
    record: 'purchase order',
    label: 'number',
    outlet: 'outlet',
    cooldown: 10,
    title: 'Send an approved purchase order',
    automatic: null,
    deliver: [{ op: 'orders.mark-sent', param: 'order' }],
    first: { op: 'orders.get', param: 'order' },
    instruction:
      "Send one approved purchase order. orders.get --order {po_id}: the supplier's order channel and contact, the lines with packs and prices, the outlet address, the expected day and the note. Write it in plain words and send it with your own email or WhatsApp tools; for a portal or phone supplier place it there if you can, else tell the person how. Never change quantities or prices. Deliver: orders.mark-sent --order {po_id} --via email|whatsapp|portal|phone.",
    recipe: [
      'Send one approved purchase order (order_send).',
      '1) orders.get --order {po_id} answers { number, status, supplier_name, supplier: { order_channel, email, whatsapp, phone, contact }, lines: [{ name, pack, qty_packs, price_minor, total_minor }], total_minor, expected, outlet: { name, address } }.',
      '2) Write the order in plain words and send it by the supplier\'s channel with your own tools. A portal or phone supplier: place it if you can, else say how in the result.',
      '3) orders.mark-sent --order {po_id} --via {email|whatsapp|portal|phone} --note "{to whom, when}". Never change quantities or prices.',
    ],
  },
  {
    job: 'menu_review',
    param: 'item_id',
    collection: 'menu_items',
    record: 'dish',
    label: 'name',
    cooldown: 15,
    title: 'Review a dish on the menu engineering matrix',
    automatic: { key: 'menu_review_on_margin', label: 'When an invoice moves a dish margin past the threshold', tip: 'The threshold is the margin drift in the stock settings. Your AI agent reviews the dish; price changes stay proposals.' },
    deliver: [{ op: 'engineering.note', param: 'item' }],
    first: { op: 'items.get', param: 'item' },
    instruction:
      'Review one dish for the owner; the note says why. engineering.report --outlet {outlet}: its class (Star, Plowhorse, Puzzle, Dog), units, mix, margin. recipes.get --item {item_id} --outlet {outlet}: plate cost by line. Advise in a few sentences with the figures: protect a Star, reprice or recost a Plowhorse, promote a Puzzle, rework or remove a Dog. A price change is a proposal: items.change --item {item_id} --price 39.90 --why "..."; a recipe change: recipes.change. Never invent a figure. Deliver: engineering.note --item {item_id} --note "{the review}".',
    recipe: [
      'Review one dish (menu_review). The note says why (a person asked, or an invoice moved its margin).',
      '1) items.get --item {item_id}: the dish and its prices; engineering.report --outlet {outlet} answers per category the items with { item, name, units, mix_pct, net_minor, cost_minor, margin_minor, class }; recipes.get --item {item_id} --outlet {outlet}: the plate cost by line.',
      '2) A few sentences with the figures: protect a Star, reprice or recost a Plowhorse, promote a Puzzle, rework or remove a Dog.',
      '3) A price change: items.change --item {item_id} --price 39.90 --why "{reason}" (a proposal); a recipe change: recipes.change --recipe {id} --lines ... (a proposal).',
      '4) engineering.note --item {item_id} --note "{the review}".',
    ],
  },
];
