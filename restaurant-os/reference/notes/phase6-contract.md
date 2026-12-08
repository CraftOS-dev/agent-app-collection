# Phase 6 contract (packs; fiscal and languages)

Two builders: **packs** (rule packs, vectors, forbidden options, applying packs to outlets) migrations `17400110xx`; **fiscal-i18n** (fiscal adapter, e-invoices, a second UI language with right-to-left) migrations `17400120xx`, after packs.

## 1. Rule packs (packs builder)
The country data already lives in several files: `data/countries/<cc>.js` (restaurant block: tax, rounding, tenders, tips, service charge, fiscal, channels, languages), `data/allergens.js`, `data/labour_rules.js` (team), `data/messaging_rules.js` (guests-reach), `data/safety_rules.js` (safety, landing now). Packs do not replace those files: a pack is a dated, sourced, tested bundle that says which values apply to an outlet from which day, and that the owner activates with the approval PIN.

| Collection | Fields |
|---|---|
| `rule_packs` | code text (`gb`, `us-ny-nyc`, `de`, `jp`, `my`, ...), region text, level (`country`,`state`,`city`), version text, status (`active`,`draft`,`retired`), effective_from day, effective_to day, domains json (`tax`,`fees`,`labour`,`consent`,`food`,`payments`,`documents`,`fiscal`), data json, sources json `[{ title, url, retrieved }]`, vectors json, vectors_passed bool, notes text, built_in bool, agent_asks json |
| `outlet_packs` | outlet rel, pack rel, applied_at date, applied_by text, applied_version text, changes json (what it changed: tax rows added with effective dates, labour settings, tenders, forbidden options) |

Built-in packs live in `pb/pb_hooks/packs/<code>.js` (plain data, auto-discovered, seeded into `rule_packs` by version). Wave 1 anchors (one per region): `us` with at least `us-ny` + `us-ny-nyc` and `us-ca` + `us-ca-la` overlays, `br`, `gb`, `de`, `ae` (+ `ae-du` Dubai municipality fee), `za`, `in`, `jp`, `my`, `au`. A pack ships `active` only when its vectors pass and every value has a source; otherwise `draft` with the unknowns listed. Dated changes are rows with effective dates (Ireland 9% food from 2026-07-01 if you add `ie`; Japan's planned 1% takeaway from 2027-04 only when enacted, else a note).

Contracts:
```
lib_packs.stack(app, outletId) -> [packs in order country, state, city]
lib_packs.resolve(app, outletId, domain, day) -> merged values with the level each came from
lib_packs.forbidden(app, outletId, option, day) -> { forbidden: bool, reason, source }   // options: card_surcharge, auto_tip, undisclosed_fee, service_charge_on_takeaway, ...
lib_packs.apply(ctx, outletId, packId) -> { changes }     // writes dated tax rows through lib_tax (source = pack code), labour_settings rules, tenders, rounding, receipt legends; people only with the PIN
```
Callers (authorised edits): the register refuses forbidden options (a card surcharge in Australia, an automatic tip in Mexico, an undisclosed fee in California or Minnesota) through `lib_packs.forbidden`; Settings > Outlets shows the outlet's pack stack, pending dated changes and an Apply button. Vector runner `tools/packs/test.mjs` (node, uses lib_calc for tax vectors and the team's rule checker for labour vectors). Agent job `pack_update_check { pack_code }` (the agent researches sources with its own tools and drafts a new pack version with vectors; activation is people only with the PIN).

## 2. Fiscal and languages (fiscal-i18n builder, after packs)
- `lib_fiscal.js` FiscalProvider interface `{ startTransaction, finishTransaction, cancel, dayClose, status }` with providers `none`, `fiskaly` (Germany cloud TSE, SIGN DE API, sandbox), and an e-document provider `myinvois` (Malaysia LHDN: consolidated monthly B2C e-invoice draft, a buyer e-invoice request page `#/p/einvoice/<token>` from the receipt QR, a single e-invoice for any sale above RM10,000, submission through the person's MyInvois API credentials, sandbox). Where a pack says `fiscal.required` and no provider is connected, the register shows a blocking notice for that outlet with the reason and the way out (connect a provider, or record that a certified till is used alongside and the app keeps non-fiscal records); never silently records fiscal-required sales.
- A second UI language with right-to-left: an Arabic catalog for every i18n key, a language picker (member preference and device pref), `dir="rtl"` layouts verified on every page; plus Bahasa Malaysia as a left-to-right second check. Agent job `month_close_review { period_id }` (checklist of consolidations, tips, payroll inputs, counts and variances; allow; nothing filed).
