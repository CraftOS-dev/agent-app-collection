# Packs (phase 6): notes

Builder: packs, 2026-11-19. Scratch: `SCR/packs/app` (port 3253); merged check in `SCR/packs/merged/app` (APP with channels as landed, plus these files). Tests: `reference/tests/packs/`.

## What was built

phase6-contract section 1 end to end: dated, sourced, test-vectored rule packs per country, state and city, applied to outlets with the PIN, undo, drafts a person completes, and the bans the register enforces.

- **Migration** `1740011000_packs.js`: `rule_packs`, `outlet_packs`, `outlet_rules` (all rules closed).
- **Built-in packs** `pb/pb_hooks/packs/<code>.js` (plain data, auto-discovered, seeded into `rule_packs` by version on the first packs operation after boot; until then the files stand in for codes with no row, so a ban is in force from the first sale). Every statement carries `src` into the pack's sources (title, url, retrieval date).
- **Engine** `lib_packs_core.js` (pure, Node loads it): validate, stacks and merging (tax rows by key, class and mode: the deepest level supplies the group), resolve per domain and day, forbidden options with scope and confirmations, vectors (tax through `lib_calc.compute`, labour through `lib_team_rules`, bans, data vectors against `data/messaging_rules.js`), readiness, draft completion (`fill`), diff.
- **App library** `lib_packs.js`: seeding, `stack`, `resolve`, `forbidden`, `serviceBlock`, `serviceView`, `plan`, `apply`, `undo`. `lib_packs_ops.js`: the 17 operations.
- **Catalog** (17 ops): `cat_packs_core.js` group `packs` (list, get, test, draft, complete, activate, retire, discard, ask-check, checked) and `cat_packs_outlets.js` group `outlet-packs` (get, preview, apply, undo, settings, resolve, check). 6 reads; your AI agent: the reads, `packs.test`, `packs.draft` (lands as a draft) and `packs.checked`; people only: complete, discard, ask-check, and with the PIN activate, retire, apply, undo, settings. Describe sizes (migrate dry run): packs 935, outlet-packs 851, root 1,950.
- **Auto-discovered**: `jobs_packs.js` (`pack_update_check`, 991 characters by gen_triggers), `guide_packs.js`, `events_packs.js` (emits `pack.activated`, `pack.applied`, `pack.undone`; no subscriber).
- **Tool** `tools/packs/test.mjs`: runs every pack's vectors in Node through the app's own engines; exit 1 when an active pack is not ready or a draft vector fails; drafts list their unknowns.
- **Frontend**: `components/packs/OutletRules.tsx` (Settings, Outlets, the new Rules tab: the stack with status, vectors and applied version, the city pack picker, bans in force and to come, the fee confirmation, rates in force, dated changes, and under More options the history with Undo and the sources; one primary, Apply, opens a dialog listing what it will change, with "From" under More options), `components/packs/{parts,types}`, `pages/packs/` (`/packs` list with status and country filters; `/packs/:id` status and readiness, values by domain with numbered sources, vectors run now, unknowns, notes and gaps, sources, versions, the diff of a draft; Check for changes, Fill in or Activate as the one primary, Retire and Discard in the menu), `i18n/packs.en.ts`.

## Packs shipped

| Code | Level | Status | Vectors | Covers |
|---|---|---|---|---|
| us | country | active | 5/5 | debit and prepaid surcharge ban, TCPA consent (checked against the messaging rules), us9 allergens, W-2 tip reporting, no federal cash rounding |
| us-ny | state | active | 1/1 | no rate of its own (Publication 718 lists combined rates; a guard vector keeps it so) |
| us-ny-nyc | city | active | 4/4 | 8.875% combined (Pub 718, read 2026-11-19), Fair Workweek 14 day notice |
| us-ca | state | active | 5/5 | fee only when the menu shows it (SB 478, SB 1524), meal break premiums, no rate of its own |
| us-ca-la | city | active | 5/5 | 9.75% to 2026-09-30, 10.25% from 2026-10-01 (CDTFA L-1037, read 2026-11-19), Fair Workweek |
| us-mn, us-ct, us-ma, us-me | state | active | 3, 2, 2, 2 | Minnesota fee rule; card surcharge bans |
| gb | country | active | 6/6 | VAT 20%, cold takeaway zero rated, surcharge ban, tipping law, NLW, allergens |
| de | country | active | 4/4 | food 7% from 2026, milk drinks 7%, drinks 19%, TSE duty, surcharge ban |
| ae | country | active | 4/4 | VAT 5% inclusive, service charge taxed, no service charge at fast-food chains, e-invoicing dates |
| jp | country | active | 5/5 | 10% eat in, 8% takeaway and delivery (NTA guide, read 2026-11-19), alcohol 10%, reduced-rate legend, allergens; the 1% plan is a note |
| my | country | active | 7/7 | SST 6%, service charge outside SST (Customs F&B guide V5, Example 5 as an official vector), charges shown, DuitNow QR, MyInvois, Employment Act hours and overtime, SMS prefix |
| au | country | active | 6/6 | GST 10% inclusive (ATO), 5 cent rounding, eftpos, Visa and Mastercard surcharge ban from 2026-10-01 (RBA, read 2026-11-19), minimum wage |
| za | country | active | 2/2 | VAT 15%, tips outside VAT |
| in | country | active | 2/2 | GST 5% as CGST and SGST outside specified premises |
| ie | country | active | 3/3 | food 13.5% to 2026-06-30, 9% from 2026-07-01, 5 cent rounding |
| mx | country | active | 4/4 | no automatic tip (PROFECO), 48 h week stepping to 40 h |
| ae-du | city | **draft** | 2/2 | 7% municipality fee stacked before VAT. Missing: a source that VAT is charged on the fee, and that the fee applies to the service charge (two confirm unknowns) |
| br | country | **draft** | 0/3 waiting | Pix, NFC-e, service charge rules. Missing: the tax rates per regime, state and city (three values) and one check figure each |

## Decisions

- **Active means honest**: a pack is active only when it validates, every value has a source, nothing is unknown and every vector passes; the seeding holds a failing "active" file as a draft. Values come from the research notes' cited findings plus official pages read on 2026-11-19 (New York Pub 718, CDTFA rates and L-1037, RBA release, ATO via its pages, the Customs F&B guide, the NTA guide). Values the notes mark unverified stay out (Mexico IVA, US state rates, Ireland drinks, India alcohol) and are named as gaps.
- **Gaps and unknowns differ**: a gap is something a pack does not cover (the outlet keeps its own value); an unknown is a value a pack includes but cannot source (it blocks activation).
- **State packs carry no partial rate**: New York and California list combined rates per place, so a state pack applied alone never undercharges; guard vectors keep it so.
- **Stack**: country by the outlet country code, state by the exact region code, city only by the owner's choice (`outlet_rules.city`, or applying a city pack): no matching on the free-text city.
- **Bans come from the stack whether or not it was applied** (a law holds from the first sale). The register asks `lib_packs.serviceBlock` only when the outlet's service charge would apply automatically.
- **Apply writes the merged stack** up to the pack: rows in force or to come (from the apply day, which is today or later), ending or replacing the outlet's rows of the classes the pack covers (other classes untouched), through `lib_tax.seed` with `source` = the code each row came from; tax mode, the service charge's taxability, cash rounding, missing tenders, receipt legends, and the labour settings (jurisdiction, and only the pack values that differ from the team's rules there). Applying again with nothing new changes nothing. Undo takes back exactly what was written, latest apply first; a value changed since is left and named.
- **Completing a draft**: values, confirmations and check figures come with one source (title, link); a built-in draft stays as shipped and the filled pack becomes a new version (`2026.1.p1`). A wrong check figure fails its vector: discard that version and fill again.
- **Your AI agent** drafts (allowed, never active); `packs.draft` and `packs.checked` close the open check on every version of the code; it cannot complete, activate, retire, apply, undo, change outlet rules or fire its own check.

## Authorised edits in other builders' files

- `pb/pb_hooks/lib_calc.js` `price()`: an automatic service charge that `lib_packs.serviceBlock` refuses is not charged (2 lines; `compute` and the twin untouched; parity 5,000 checks zero differences).
- `pb/pb_hooks/lib_checks_state.js` `register.state`: `outlet.service_charge` through `lib_packs.serviceView` (applies `never` plus `blocked { option, reason, code }`), so the screen's calc and the server agree.
- `pb/pb_hooks/lib_checks_ops.js` `checks.update` with `service: 'apply'`: refused `409 forbidden_option` with the reason when the rules refuse it.
- `components/register/types.ts` (`blocked` on the service charge) and `components/register/CheckPanel.tsx` (an eat-in check shows "Service charge off" with the reason behind `?`).
- `pages/settings/Outlets.tsx`: the Rules tab rendering `OutletRules` (4 lines).

## Tests (reference/tests/packs; `testhooks/` holds the scratch-only `test.price`, never shipped)

- `node tools/packs/test.mjs`: 19/19 active packs pass, 2 drafts, vectors 74/77 (the 3 Brazil vectors wait for values).
- `flows.mjs` 72/72 on the scratch app and on the merged app: empty-database sweeps (anonymous, agent, owner, a manager member, agent; no 5xx), seeding, apply on a fresh outlet writes the dated rows and the labour settings, again changes nothing, undo restores the setup rows and removes the labour settings, Malaysia priced as the Customs example, Mexico's automatic tip refused at the register with the reason (register.state, lib_calc, a real check, `checks.update` refused), California's fee refused until the menu is confirmed (the agent cannot confirm), Los Angeles city pack and Fair Workweek labour, New York City's combined rate, Australia's surcharge ban pending on 2026-09-30 and in force on 2026-10-01 with the RBA source (Amex outside), a person's draft with a rate next month activated with the PIN and taking effect in `lib_calc.price` on its first day, Brazil completed (a wrong figure blocks activation; discard; complete; activate), the check fires once (one task), the agent's draft lands as a draft and closes it, `packs.checked`, the agent refused on apply, activate, settings and ask-check.
- Register suites with these edits: flows 94/94 (scratch and merged), sweep 11/11, `tools/calc_parity.mjs` zero differences. `timing.mjs`: register.state 33 to 35 ms, checks.add-lines 56 to 59 ms medians (as before).
- `shots.mjs`: 76 screenshots (Rules: applied, refused fee with the city picker, the Apply dialog, Australia, New York City; packs list; Los Angeles, Malaysia, Brazil draft and its fill-in dialog, Dubai draft, United Kingdom with a check in progress; the register's "Service charge off") in light and dark at 1440, 1024 and 390: no console errors, nothing wider than the window, no dashes, no missing copy. Reviewed against BUILD_SPEC 0.2.
- `npm run build` passes (scratch and merged). Scan of the 49 owned and edited files: no U+2013 or U+2014, emoji or placeholder words; no `agent_requests`.
- Run: copy `testhooks/*.js` into a scratch app's `pb/pb_hooks`, `node tools/gen.mjs`, `node tools/gen_triggers.mjs`, `node scratch_events.mjs <app>`, reset, `tools/dev/serve.sh <app> 3253`, then `node flows.mjs <app> 3253` or `node shots.mjs <app> 3253 <out>` (fresh database each).

## Contract changes

- `pack_update_check { pack_id }` instead of `pack_code`: `tools/gen_triggers.mjs` requires a record id param; the value is the id of the code's version in force (`packs.get` takes an id or a code).
- `rule_packs` adds `name, country, parent, unknowns, gaps, vector_results, made_by, made_by_name, activated_by, activated_at`; `outlet_packs` adds `code, from, status, undone_at, undone_by, note`; new collection `outlet_rules` (city pack, confirmations).
- `lib_packs.stack(app, outletId, day)`, `forbidden(app, outletId, option, day, scope)` (answers also `code, level, from, to, scope, partial, allowed_by, pending`), `apply(ctx, outletId, packId, from)` (answers `{ applied, apply, plan }`), plus `undo`, `serviceBlock`, `serviceView`, `plan`.
- `register.state.outlet.service_charge.blocked`; `checks.update` answers `409 forbidden_option`.
- BUILD_SPEC 8 lists pack drafts under Propose; as briefed, `packs.draft` is allowed (draft only, activation people only).

## Gaps and problems for others

- The register has no card surcharge path, so card surcharge bans hold by construction; `outlet-packs.check --option card_surcharge --scope <network>` answers them, and a future surcharge path must call `lib_packs.forbidden(app, outlet, 'card_surcharge', day, network)`.
- `lib_channels_public.outletFacts` (channels) shows guests the outlet's raw service charge even where the rules refuse it (the totals, from `lib_calc.price`, leave it out): it should read `lib_packs.serviceView`.
- Settings, Outlets, Payments (kernel) lets an owner switch on a service charge the rules refuse; the Rules tab and the register say why, the form does not.
- Apply leaves the allergen list, consent and fiscal settings to their modules (fiscal is the fiscal-i18n builder's); consent values are checked against the messaging rules by data vectors.
- Not packed: rates of US places other than New York City and Los Angeles, Mexico IVA, Ireland drinks, India alcohol and specified premises, Japan's planned 1% (a note), Malaysia's RM2,000 minimum wage (a note), Australian award penalty rates.
