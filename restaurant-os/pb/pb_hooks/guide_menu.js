/**
 * app.guide section: the menu (items, categories, modifiers, menus and
 * hours, stations and courses, price windows, the 86 board, imports).
 */
module.exports = {
  title: 'Menu',
  rules: [
    'menu.state --outlet {id}: the whole menu in one read (categories with their station and usual tax class, items by status, modifier groups with their options, stations, courses, menus, price windows, the 86 board, menu files, the allergen and diet lists). --fields categories,modifier_groups,tax_classes keeps only those parts; --q finds items. items.get --item {id or exact name} for one item in full.',
    'menu.grid --outlet {id} --mode dine_in|takeaway|delivery: what is on sale now at that price level; --q "nasi lemak" answers only the matching items with their modifier groups and options inside. menu.line --item {id} --mods \'[{"option":"id"}]\' prices one line and lists what stops it (86, a required choice missing, too many, not on this channel).',
    'Prices are major units of the business currency (--price 12.50); price levels default, takeaway, delivery and online (--prices); an outlet with another currency needs --outlet_prices. Prices you read end in _minor.',
    'Drafts are yours to write: items.add (always a draft, tagged as yours), items.update on drafts, categories.add, modifiers.add-group, and modifiers.update-group on groups no live item uses. A person can put each back from Activity.',
    'Live items change through items.change (a proposal with before and after; automatic only within the price guard when the owner allows it). Putting items on sale is items.publish, taking them off items.unpublish: both proposals. Menus, price windows, stations and courses change by proposal too. Archiving and deleting are for people.',
    'Routing: an item goes to its own station at the outlet, else its category station, else the outlet default (the first prep station). Course: the item, else the category. Set them with --station and --course on items and categories.',
    'Menus (menus.add): which categories, on which channels, at which hours (windows of days 1 Monday to 7 Sunday and HH:MM). An outlet without menus sells everything at any time. Price windows (price-windows.add): a percent or an amount off at set days and times, for categories or items.',
    'Modifier groups: min 1 or more makes a choice required, max 0 is no limit, free is how many choices cost nothing. An option with item names a set-meal part: the kitchen gets it as its own line at that item station.',
    'Allergens use the outlet country list (allergens.list); diets are vegetarian, vegan, gluten_free, dairy_free, nut_free, halal, kosher, spicy. Never guess allergens or prices: add only what the menu or the person says.',
    '86: eighty-six.list shows what is off now. eighty-six.set --item {id} --back end_of_day|in_1h|in_4h|at|manual (--at HH:MM) and eighty-six.clear --item {id} are proposals from you; staff 86 from their devices and items come back at their time by themselves.',
    'CSV: menu.import-check --csv "..." shows what each row would do; menu.import-csv applies it (your rows land as drafts). Columns: id, category, name, kitchen_name, description, price, price_takeaway, price_delivery, price_online, tax_class, station, course, prep_min, allergens, diets, plu, barcode, channels, modifier_groups, status.',
    'Menu files (job menu_import): menu-imports.get and menu-imports.file show the file; add each dish with items.add --import {id}; finish with menu-imports.finish --summary or menu-imports.fail --reason.',
  ],
  events: ['item.86 { item, option, outlet, until, reason }', 'item.back { item, option, outlet, how: time | person | day_close }'],
};
