/**
 * Menu jobs for your AI agent (plain data; lib_agent.js and
 * tools/gen_triggers.mjs read it). One job per kind of work, fired with the
 * record's id by a person's click (uploading a menu file). app.guide
 * --topic {job} gives the recipe with the task steps lib_guide.js adds.
 */
module.exports = [
  {
    job: 'menu_import',
    first: { op: 'menu-imports.start', param: 'import' },
    param: 'import_id',
    collection: 'menu_imports',
    record: 'menu file',
    label: 'filename',
    outlet: 'outlet',
    cooldown: 30,
    title: 'Read a menu file into draft items',
    automatic: null,
    may: 'lib_menu_io.mayRetry',
    deliver: [
      { op: 'menu-imports.finish', param: 'import' },
      { op: 'menu-imports.fail', param: 'import' },
    ],
    instruction:
      'Read one uploaded menu into draft items. menu-imports.start --import {import_id}; menu-imports.file --import {import_id} (a text file comes back inline as content, else read the path). menu.state --outlet {outlet} --fields categories,modifier_groups,tax_classes lists what exists. Per dish: items.add --import {import_id} --category "{section}" --name "{name}" --price 12.50, with description, allergens or diets only when printed. Never guess a price. Deliver: menu-imports.finish --import {import_id} --summary "{added, skipped}"; unreadable: menu-imports.fail --import {import_id} --reason "{why}".',
    recipe: [
      'Read one menu file into draft items (menu_import). The note says what to read or skip.',
      '1) menu-imports.start --import {import_id} marks it as being read and answers { id, filename, kind (photo, pdf, sheet), note, outlet, status }.',
      '2) menu-imports.file --import {import_id} answers { path, name, mime, size } and, for a text file of 64 KB or less (CSV, TXT), content (the text itself). Otherwise read the file at path with your own tools.',
      '3) menu.state --outlet {outlet} --fields categories,modifier_groups,tax_classes answers only those parts: categories [{ id, name, station, course, tax_class }], modifier_groups [{ id, name, min, max, options: [{ id, name, price }] }], tax_classes [{ code, name }]. Reuse what exists.',
      '4) Per dish or drink: items.add --import {import_id} --category "{section name}" --name "{name}" --price 17.90 (a number, the default price as printed), adding --prices \'{"takeaway":"16.90"}\' for prices printed apart, --description "...", --allergens \'["fish","peanuts"]\' (codes of allergens.list) and --diets \'["vegetarian"]\' only when the menu prints them. A new section name makes the category. The draft takes the category\'s tax class and station; the answer\'s notes say what was filled in.',
      '5) Choices printed with a dish (sizes, add-ons): modifiers.add-group --name "Size" --min 0 --max 1 --options \'[{"name":"Large","price":"2.00"}]\', then items.update --item {item id} --modifier_groups \'["{group id}"]\' (items.add takes --modifier_groups too).',
      '5b) Option allergens: an add-on that brings an allergen the dish does not have (prawns, egg, peanuts, cheese) carries it on the option, or the allergy check on an order misses it: --options \'[{"name":"Add prawns","price":"6.00","allergens":["crustaceans"]}]\' (codes of allergens.list). To add one later: modifiers.update-group --group {group id} --options with the whole list, each option with its id (the list replaces the options; an option left out is removed).',
      '6) A line without a price, or one you cannot read: skip it and say so. Never guess prices, allergens or tax classes.',
      '7) Deliver: menu-imports.finish --import {import_id} --summary "{n items in m categories; what you skipped and why}". The person reviews and publishes the drafts. A file that cannot be read at all: menu-imports.fail --import {import_id} --reason "{why, and what would help}".',
    ],
  },
];
