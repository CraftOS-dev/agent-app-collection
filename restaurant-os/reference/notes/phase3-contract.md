# Phase 3 contract (stock, safety)

Binding for the phase 3 builders. Read BUILD_SPEC (0, 2.3, 8, 9) and the phase 1 notes. Migration ranges: stock `17400070xx` to `17400079xx`, safety `17400080xx` to `17400089xx` (after stock). Field types as phase1-contract.

## 1. Stock, recipes, purchasing (stock builder)

| Collection | Fields |
|---|---|
| `stock_items` | name text, kind (`ingredient`,`prep`,`packaging`,`drink`,`other`), category text, count_unit text (`kg`,`g`,`l`,`ml`,`each`, or a named pack), units json `[{ name, to_count }]` (e.g. case of 12 = 12 each; bag 25 kg), density_g_per_ml num (optional, for weight and volume conversion), yield_pct num (trim on receipt, raises unit cost), cost_minor minor (per count unit, moving average), currency text, par json `{ <outletId>: { par, reorder_at } }`, storage text (walk-in, dry, freezer, bar), allergens json (codes), active bool, agent_made bool |
| `stock_levels` | item rel, outlet rel, qty num (count units), value_minor minor, updated date (one row per item and outlet; derived from moves, never edited by hand) |
| `stock_moves` | item rel, outlet rel, kind (`receive`,`sale`,`waste`,`count`,`transfer_in`,`transfer_out`,`adjust`,`prep_make`,`prep_use`,`return`), qty num (signed, count units), cost_minor minor, ref_collection text, ref_id text, staff text, reason text, at date, reversed_by rel stock_moves (reversals, never deletes) |
| `recipes` | item rel menu_items (a dish) or stock_item rel (a prep item made in house), yield_qty num, yield_unit text, cooking_yield_pct num (weight change only, no cost change), lines json `[{ stock_item?, recipe?, qty, unit, note }]`, cost_minor minor (computed), allergens json (computed roll-up), status (`draft`,`live`), agent_made bool, updated date |
| `suppliers` | name text, contact text, phone text, email text, whatsapp text, order_channel (`email`,`whatsapp`,`portal`,`phone`), lead_days num, order_days json, min_order_minor minor, terms text, outlets json, active bool |
| `supplier_items` | supplier rel, stock_item rel, sku text, name text (supplier's own), pack text, pack_to_count num, price_minor minor, currency text, last_price_minor minor, price_changed_at date, preferred bool |
| `purchase_orders` | outlet rel, supplier rel, number num (per outlet), status (`draft`,`proposed`,`approved`,`sent`,`partial`,`received`,`closed`,`cancelled`), lines json `[{ supplier_item, stock_item, qty_packs, price_minor, reason }]`, total_minor minor, expected day, sent_at date, sent_via text, made_by text, note text, agent_asks json |
| `receipts_in` | po rel, outlet rel, lines json `[{ stock_item, ordered, received, price_minor, issue: 'short'|'damaged'|'substituted'|'price'|'' }]`, credit_request json, staff text, at date |
| `invoices` | outlet rel, supplier rel, po rel, number text, day day, file file, lines json, total_minor minor, status (`waiting`,`read`,`matched`,`disputed`,`posted`), price_alerts json, agent_asks json |
| `counts` | outlet rel, name text, status (`open`,`done`,`cancelled`), blind bool, areas json, lines json `[{ stock_item, counted, unit, expected? }]`, started_by text, done_at date |
| `waste` | outlet rel, stock_item rel or menu_item rel, qty num, unit text, reason (`spoiled`,`dropped`,`overcooked`,`returned`,`expired`,`other`), cost_minor minor, staff text, at date |
| `prep_lists` | outlet rel, day day, lines json `[{ stock_item, par, on_hand, make, done }]`, made_from text (`par`,`forecast`) |

Contracts others call:
```
lib_stock.onSale(app, sale)                 // subscriber of check.closed: depletion inside the close, recipes x sold qty, sub-recipes stocked as prep items deplete themselves
lib_stock.costOf(app, menuItemId, outletId) -> { cost_minor, margin_bp, known: bool, missing: [stock items without cost] }   // the menu guard's min margin uses it
lib_stock.allergensOf(app, menuItemId) -> [codes]   // roll-up from the recipe; the menu shows it as "from recipe" beside manual allergens
lib_stock.onHand(app, outletId, stockItemId) -> qty
```
Agent jobs (`jobs_stock.js`): `recipe_draft { item_id }` (allow drafts), `invoice_capture { document_id }` (reads the invoice file, matches lines to the PO, flags price movers; cost changes proposed), `order_draft { supplier_id }` (draft PO with a reason per line; switch: a supplier's item first drops below par), `order_send { po_id }` (fires on a person's Send of an approved PO: the agent sends it by email or WhatsApp with its own tools and marks it sent), `menu_review { item_id }` (from a menu-engineering cell; switch: margin drifts past the threshold after an invoice; price changes proposed through the menu's propose ops with guards). Each instruction under 1,000 characters, no dashes.
Autonomy: drafts allow; new stock items, stock adjustments, PO approval and sending, cost changes proposed (kinds `stock`, `purchasing`); deletes and count posting deny.
Menu integration (authorised edits): the menu item editor shows the recipe cost, margin and "from recipe" allergens through a `RecipeCostPanel` component you export from `components/stock/`; wire it into the menu's item Sheet under More options (edit `pages/menu/*` item sheet only for this). Auto-86 when a stocked item hits zero is a per-item switch (default off) that calls the menu's eighty-six op.

## 2. Safety (safety builder)

| Collection | Fields |
|---|---|
| `checklists` | outlet rel, name text, kind (`opening`,`closing`,`cleaning`,`custom`), schedule json (days, due time), items json `[{ text, kind: 'check'|'temp'|'number'|'photo'|'note', min?, max?, unit? }]`, active bool, agent_made bool |
| `checklist_runs` | checklist rel, outlet rel, day day, status (`open`,`done`,`missed`), answers json, staff text, done_at date, signed bool (locked once signed: only annotations) |
| `temp_points` | outlet rel, name text (Walk-in fridge, Freezer 1, Hot hold), kind (`fridge`,`freezer`,`hot_hold`,`cooling`,`delivery`), min num, max num, unit (`c`,`f`), every_min num |
| `temp_logs` | point rel, outlet rel, value num, unit text, ok bool, action text (corrective action, required when not ok), staff text, at date, annotations json (append-only; values never edited) |
| `labels` | outlet rel, stock_item rel or recipe rel, made_at date, use_by date (from shelf life), qty text, staff text, printed bool |
| `shelf_lives` | stock_item rel or recipe rel, hours num, storage text |
| `haccp_plans` | outlet rel, status (`draft`,`active`), points json (hazards, critical limits, monitoring, corrective actions, verification), made_by text, activated_by text, agent_asks json |
| `certificates` | outlet rel, staff rel (optional), kind text (food handler, typhoid vaccination, halal, premises licence, fire, and the country data's list), number text, issued day, expires day, file file, note text |

Contracts: `lib_safety.allergenMatrix(app, outletId) -> rows of menu items x allergen codes` (from `lib_stock.allergensOf` plus manual); certificates expiring in 30 days and missed checklists appear in Home's Needs you (through `inboxSections` or a Home widget with useShow). Agent job: `safety_plan_draft { outlet_id }` (allow draft; a manager activates). Autonomy: drafts allow; activating a plan, signing runs and editing logs deny.
