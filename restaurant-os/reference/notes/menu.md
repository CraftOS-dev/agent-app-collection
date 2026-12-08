# Menu (phase 1): notes

Builder: menu, 2026-11-19. Scratch: `SCR/menu/app` (port 3243). Tests: `reference/tests/menu/`.

## What was built

BUILD_SPEC 2.2 "menu" end to end: data, 58 operations, the agent rules, the trigger, the plain-code 86 return, and the Menu place.

- **Migration** `pb/pb_migrations/1740001000_menu.js`: stations, courses (seeded drinks 10, starters 20, mains 30, desserts 40), menus, menu_categories, modifier_groups, menu_imports, menu_items, modifier_options, item_outlets, price_windows, eighty_six. All rules closed; everything goes through the ops.
- **Libraries**: `lib_menu.js` (the contracts `lineSnapshot`, `isAvailable`, `grid`, `priceLevel`, `setupDone`, resolution of price level, price windows, menus and hours, routing; `menu.grid`, `menu.state`, `menu.line`), `lib_menu_items.js` (items, previews and guards), `lib_menu_setup.js` (categories, modifiers, menus, stations, courses, price windows, Kitchen and Bar seeded per new outlet), `lib_menu_86.js` (the 86 board, the minute return, day close), `lib_menu_io.js` (CSV check, import and export; menu files read by your AI agent), `lib_menu_undo.js` (one undo for every menu op).
- **Catalog** (58 ops, 6 files `cat_menu_*.js`): menu (6), items (14), categories (5), modifiers (6), menus (4), price-windows (4), stations (4), courses (4), eighty-six (3), menu-imports (8). 17 reads, 41 writes; 14 proposal ops (kind `menu`); 10 people only; 8 on devices (`menu.grid`, `menu.line`, `items.photo`, `stations.list`, `courses.list`, `eighty-six.list`, `eighty-six.set`, `eighty-six.clear`).
- **Auto-discovered**: `events_menu.js` (subscribes `outlet.created`, `day.closed`; setup step `menu` done when the outlet has a live item), `guide_menu.js`, `jobs_menu.js` (`menu_import`, instruction 843 characters with the lead), `search_menu.js` (items, categories), `cron_menu.js` (`menu_86_return` every minute).
- **Frontend**: `pages/menu/*` (MenuPage with tabs Items, Modifiers, Menus and hours, Routing, 86; ItemSheet; CategoryDialog; GroupDialog; MenuDialog; WindowDialog; StationDialog; CourseDialog; ImportDialog; ImportPage), `components/menu/*` (ItemTile, EightySixBoard and EightySixPanel, SortableList with lift, make room and settle, icons, photo), `i18n/menu.en.ts`. Exports `routes` (`/menu`, `/menu/items/:id`, `/menu/imports/:id`) and `inboxSections` (86 now with "Back on", which also feeds Home's Needs you). No home widget (the Needs you rows already carry the 86 list). No device view of its own.

## Agent rules (BUILD_SPEC 8)

- Allow (tagged, revertible from Activity through `undo`): `items.add` (always a draft, `agent_made`), `items.update` on drafts, `items.duplicate`, `items.restore`, `items.reorder`, `items.set-photo` on drafts, `categories.add/update/reorder` (not switching a category off), `modifiers.add-group`, `modifiers.update-group` while no live item uses the group, `modifiers.reorder`, CSV import (rows land as drafts), menu files (`start`, `finish`, `fail`).
- Propose (Inbox before and after, undo): `items.change` (a live item; guard: every price moves at most `max_price_change_pct`, a new price needs a person), `items.publish` (guard: every item priced), `items.unpublish`, `modifiers.change` (guard: no option price moves), `menus.add/update`, `price-windows.add/update` (guard: a percent within the price guard; an amount needs a person), `stations.add/update`, `courses.add/update`, `eighty-six.set` (guard: only with a return time) and `eighty-six.clear`.
- Deny: `items.archive`, `items.delete`, `categories.delete`, `modifiers.delete-group`, `menus.delete`, `price-windows.delete`, `stations.remove`, `courses.delete`, `menu-imports.discard`, `menu.export` (data export).
- The minimum margin guard waits for recipe costs (phase 3): there is no cost on a menu item yet.

## Decisions

- **Menus list their categories** (`menus.categories`, empty = every category) instead of each category listing its menus: "this menu offers these categories" is one record and the dialog edits it in one place. An outlet with no active menus sells everything at any time. Outside every open menu a category is `open: false`: information for the register, never a problem (late staff can still ring an item up; online channels can refuse closed items).
- **Prices**: base prices are minor units of the business currency (`settings.reporting_currency`); `item_outlets.prices` override per outlet, and an outlet with another currency sells an item only with its own prices. Price levels default, takeaway, delivery, online; a missing level uses the default. Price windows take a percent (basis points) or an amount off the level price; with several open, the lowest price wins; `levels` (default `["default"]`) says which order types a window applies to; a window whose `to` is before `from` crosses midnight and counts from its start day.
- **Modifiers**: `qty` per chosen option; `max` counts units; the first `free` units of a group are free in the order chosen. In `lineSnapshot.mods`, `delta_minor` is what the option adds to one line unit after free units (`unit_delta_minor` is its list price), so `unit_minor = base after window + sum(delta_minor)`.
- **Routing per outlet**: an item or category keeps one `station` rel plus `routes` `{ outlet: station }` for other outlets; resolution is the item's station at that outlet, else its category's, else the outlet's first active prep station (computed once per grid). Stations are never deleted (kitchen tickets point to them): `stations.remove` switches one off and what routed there falls back. Every new outlet gets Kitchen (prep) and Bar (bar).
- **86**: rows are kept as history (`ended_at`, `ended_kind` time, person or day_close). End of day = the outlet's next trading-day cutoff, or the `day.closed` event, whichever comes first. "At" takes HH:MM (tomorrow once past) or a timestamp. An option can be 86 too; a set-meal part that is 86 makes its line unavailable.
- **Publishing**: people add items on sale (status live, needs a price) or as drafts; `published_at` marks an item that was ever on sale, which can then only be archived (sales keep pointing to it), never deleted.
- **CSV**: one code path for check and import (the check runs the import in a transaction that is rolled back). A row with `id` updates only the columns the file has; a row without one adds an item (empty cells skipped), and a name already in that category is refused as a duplicate. Lists are joined with `|`. Export then import changes nothing.
- **Menu files**: a person's upload asks your AI agent once (`menu_import`, cooldown 30 s, deferred by the kernel when the cooldown holds it back); Retry is the kernel's `agent.retry` (refused while open; offered after 24 hours unanswered or once ended). The upload is all or nothing: if the ask cannot be made, the file is not kept. Finishing notifies the uploader with a link to the review page.
- **Photos** are protected files served by `items.photo` (people and devices fetch them with their session; the agent gets the path); the editor shrinks a photo to 900 px JPEG before upload.
- **Undo**: every undoable write answers `undo` (what it replaced); `lib_menu_undo.restore` puts it back for Activity and for accepted proposals. Publish undo restores the status but keeps `published_at`.

## Performance

`lib_menu.grid` with 306 live items in 24 categories and 43 modifier groups (most with 5 options), 5 items 86, an open price window: about 33 ms in process (median of 20), `menu.grid` op Server-Timing median 32 ms, 199 KB JSON before gzip. `menu.line` 3 ms. Measured while other builders' servers and tests ran on the same machine.

## Tests (reference/tests/menu; scratch-only ops in testhooks/, never shipped)

- `sweep.mjs`: every menu read op before setup (anonymous, agent) and after it as owner, agent, a server on a paired register and a personless kitchen screen, with no params and plausible params: 242/242, no 5xx.
- `flows.mjs` (120/120): structure and validation, set meal routed to the bar, lineSnapshot problems (86 item and option, required missing, too many, not on channel) and free units, price levels, 86 from a register and a kitchen screen with every return kind, the return through the real minute job, day close, happy hour by time and across midnight, menus by time and channel, routing fallbacks, CSV round trip and check equals import, agent drafts and Activity revert, a live price change proposed, accepted and undone, 86 proposed and undone, automatic mode inside and outside the guard, 8 deny ops refused, modifier and menu proposals, device and role refusals, menu files (one ask per upload, refused while open, Retry after it ended and after 24 hours, finish and fail close the ask, discard, the agent's own upload asks nothing), photos for people and devices, archive, delete, reorder, search and the guide.
- `perf.mjs` (5/5), `seed.mjs` (a realistic menu), `shots.mjs` (Playwright, light and dark at 1440, 1024 touch and 390: 144 seeded plus 42 empty-state screenshots, no console errors, no overflow, reviewed against BUILD_SPEC 0.2).
- Run: copy `testhooks/*.js` into a scratch app's `pb/pb_hooks`, `node tools/gen.mjs`, `node tools/framework.mjs` (so `events.json` declares `menu_import`), reset, `tools/dev/serve.sh <app> 3243`, `node <test> <app dir> 3243`.

## Contract changes (phase1-contract.md section 1)

- `menu_categories.menus` dropped; `menus.categories` added (see Decisions).
- `item_outlets.hidden` dropped: `menu_items.outlets` is the one place that says where an item is sold.
- Added fields: `menu_categories.routes`, `menu_items.routes`, `import`, `published_at`, `agent_asks`; `modifier_options.allergens`; `price_windows.levels`; `eighty_six.back_kind`, `by_name`, `ended_at`, `ended_by`, `ended_kind`; `menu_imports.filename`, `by`, `by_name`.
- `lineSnapshot` answers the contract fields plus `tax_class_code`, `base_minor`, `window`, `channel`, `open`; `mods[]` add `qty`, `free`, `unit_delta_minor`; `parts[]` add `prep_min`, `qty`, `option`. Problem codes are the contract's four; `unavailable` also covers draft, archived, category off, not sold at the outlet and no price in the outlet currency.
- `isAvailable` answers `{ ok, until, reason }`; `priceLevel` answers `{ level, windows }`.
- `grid` answers `{ outlet, currency, at, local, channel, level, menus, categories, items, groups, options, eighty_six, windows }`; an item carries `price_minor` (after an open window), `base_minor`, `window`, `prices`, `tax_class`, `tax_class_code`, `station`, `course`, `prep_min`, `allergens`, `diets`, `plu`, `barcode`, `groups`, `required`, `favourite`, `photo`, `sort`, `eighty_six`; a group lists its option ids.
- `stations.delete` is `stations.remove` (switch off). `cron_menu.js` is a menu file (the kernel's `cron_<module>.js`), not listed in BUILD_SPEC 13.

## For other builders

- Register: render grid tiles with `components/menu/ItemTile.tsx` (the Menu place previews exactly that tile) and photos with `useItemPhoto`; open `EightySixPanel` from the register and handheld top bar so servers 86 from their device. Treat every `problems` entry as blocking; `open: false` is not a problem.
- Kitchen: `EightySixPanel` on kitchen and expo screens (a personless kitchen device may 86); the line's `station` and each part's `station` route the ticket lines.
- Coordinator: run `node tools/framework.mjs` so `events.json` declares `menu_import`; until then a person's upload answers 409 `undeclared_trigger` and keeps nothing.

## Gaps

- Minimum margin guard: needs recipe costs (phase 3).
- Per-item stock counts with auto-86 at zero: stock (phase 3).
- Options inside a modifier group, and the groups attached to one item, are ordered as listed in their dialog; only categories, items, modifier groups and courses reorder by drag.
- 86 sync status per delivery channel: channels (phase 5).
