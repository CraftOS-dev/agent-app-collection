/**
 * app.guide section: stock (items and units, recipes and plate cost,
 * depletion, suppliers and orders, receiving, invoices, counts, waste,
 * transfers, variance, menu engineering, prep lists).
 */
module.exports = {
  title: 'Stock',
  rules: [
    'stock.overview --outlet {id}: value trend, what to order with reasons, price movers, open counts, orders and invoices. stock.items and stock.item --item {id} for items (count unit, cost per count unit, on hand per outlet, par, suppliers, cost history).',
    'Units: every item is counted in one count unit (kg, l, each or a pack name). units lists others as [{"name":"case","to_count":12}] (one case is 12 count units; "ml" with to_count 0.00133 says a 750 ml bottle). density (grams per ml) converts weight and volume. Recipes may use any unit that converts.',
    'Two yields: an item yield_pct is trim on receipt and raises its cost (100 lb at 90% puts 90 lb in stock at 1.11 a lb); a recipe line yield_pct is prep loss (raw = qty / yield); cooking_yield_pct changes weight, never cost.',
    'Recipes: recipes.save --item {menu item} --lines [...] (drafts for you; a name line for an ingredient not in stock yet is fine, costing flags it). A live recipe changes through recipes.change, a draft goes live through recipes.publish: both proposals. A prep item made in house (kind prep) has its own recipe and is stocked; a base recipe (name, no item) is a sub-recipe that depletes its ingredients.',
    'Depletion is automatic: each paid sale takes live recipes x quantity out of stock, a reopened check puts it back, a refund puts it back when its reason is listed in the stock settings. You never post sale moves.',
    'Ordering: stock.reorder --outlet {id} lists what is under its reorder point with packs and a plain reason. orders.draft --supplier {id} --outlet {id} drafts an order (yours to write); orders.approve and orders.send are proposals; after sending by email or WhatsApp with your own tools, orders.mark-sent --order {id} --via email.',
    'Invoices (job invoice_capture): invoices.file gives the path; invoices.read writes the lines (qty in packs, price per pack); invoices.match ties lines to supplier items; invoices.post (a proposal) updates prices and stock cost.',
    'People only: receiving deliveries, entering and posting counts, removing waste, receiving transfers, cancelling orders, archiving. You may start a count (counts.start) and save a prep list (prep.make). New stock items, item changes, adjustments, waste and transfers you send are proposals.',
    'variance.report --outlet {id}: actual against theoretical between the last two counts, capped per category; it ranks what to fix and is not meant to tie back to the penny. engineering.report --outlet {id}: Stars, Plowhorses, Puzzles, Dogs per category (popularity 70% of 1/n, average margin). Leave a review with engineering.note; price changes go through items.change.',
    'Never invent prices, quantities or counts: say what is missing.',
  ],
  events: ['stock.low { item, outlet, qty, reorder_at }', 'po.received { po, receipt, outlet }'],
};
