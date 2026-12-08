# QA (final): Restaurant OS

Builder: QA, 2026-11-19. Scratch: `SCR/qa/` (`app` and `final`: fresh copies of APP, `app2` the working copy, `final2` a fresh copy of APP after the copy back), ports 3255 and 3256. Runner: `SCR/qa/suites_v2.sh <app> <port> <logs> [builder ...]` (integration-3's runner extended: every builder's suites, each test on a fresh database with only that builder's scratch hooks and mocks, the framework's own `events.json` for agent-surface and i18n).

## Results

Every shipped suite in `reference/tests/*/`, backend and browser, on a fresh copy of the final APP (no `pb_data`, `logs` or `.agent-token`; `npm install` and one `npm run build`), each on a fresh database. **2,722 of 2,722 checks pass in 59 counted suites, every exit code 0**, plus the kernel-frontend walk-through (34 steps, no console errors), the timing scripts and the three tools. The integration suites ran on a second fresh copy made from APP after the copy back (`final2`); `integration-2/e2e.mjs` MY was rerun alone after I stopped its server by mistake mid-run (its first run had passed every check it reached); `bookings/*` were rerun after the reminder fix below. The screenshot scripts (`*/shots.mjs`, `devshots.mjs`, `peek.mjs`, `look.mjs`) are review aids without pass counts; the QA sweep below covers what they were for. `describe_dry.mjs` is the coordinator's (no catalog changed here: `node tools/gen.mjs` still reports 646 operations and identical generated files).

| Suite | Passed | Time |
|---|---|---|
| kernel-backend/sweep.mjs | 8/8 | 91 s |
| kernel-backend/flows.mjs | 118/118 | 24 s |
| kernel-backend/more.mjs | 66/66 | 6 s |
| kernel-frontend/e2e.mjs | 34 steps, no console errors | 76 s |
| kernel-frontend/approval.mjs | 9/9 | 37 s |
| menu/sweep.mjs | 242/242 | 8 s |
| menu/flows.mjs | 120/120 | 63 s |
| menu/perf.mjs | 5/5 | 8 s |
| floor/sweep.mjs | 12/12 | 65 s |
| floor/backend.mjs | 78/78 | 69 s |
| floor/integration.mjs | 16/16 | 3 s |
| floor/live.mjs | 25/25 | 35 s |
| floor/editor.mjs | 28/28 | 40 s |
| floor/pick.mjs | 7/7 | 14 s |
| floor/timing.mjs | measured: floor.live 5 ms, floor.items 2 ms, tables.suggest 5 ms (medians) | 7 s |
| register/sweep.mjs | 11/11 | 8 s |
| register/flows.mjs | 94/94 | 80 s |
| register/timing.mjs | measured: open 70, add 62, fire 82, pay 115, state 44 ms (round-trip medians; two runners side by side) | 8 s |
| register/e2e.mjs | 10/10 | 16 s |
| kitchen/sweep.mjs | 9/9 | 8 s |
| kitchen/flows.mjs | 71/71 | 9 s |
| kitchen/burst.mjs | 7/7 | 22 s |
| kitchen/e2e.mjs | 13/13 | 15 s |
| kitchen/perf.mjs | 4/4 | 20 s |
| home-reports/flows.mjs | 74/74 | 13 s |
| home-reports/perf.mjs | 3/3 | 132 s |
| integration-1/backend.mjs | 50/50 | 7 s |
| integration-1/e2e.mjs MY | 27/27 | 129 s |
| integration-1/e2e.mjs DE | 30/30 | 138 s |
| integration-1/keyshots.mjs | 47/47 | 101 s |
| bookings/flows.mjs | 223/223 | 16 s |
| bookings/e2e.mjs | 33/33 | 22 s |
| guests-reach/sweep.mjs | 6/6 | 19 s |
| guests-reach/flows.mjs | 113/113 | 15 s |
| integration-2/gr_seed.mjs | 1/1 | 27 s |
| guests-reach/feedback_e2e.mjs | 12/12 | 13 s |
| integration-2/backend.mjs | 40/40 | 4 s |
| integration-2/midnight.mjs | 29/29 | 8 s |
| integration-2/decimal.mjs | 58/58 | 1 s |
| integration-2/pin.mjs | 13/13 | 41 s |
| integration-2/rights.mjs | 7/7 | 108 s |
| integration-2/exceptions.mjs | 11/11 | 8 s |
| integration-2/e2e.mjs DE | 35/35 | 140 s |
| integration-2/e2e.mjs MY | 32/32 | 131 s |
| stock/sweep.mjs | 16/16 | 10 s |
| stock/flows.mjs | 89/89 | 30 s |
| stock/auto86.mjs | 3/3 | 2 s |
| safety/sweep.mjs | 14/14 | 17 s |
| safety/perf.mjs | measured: allergens.matrix 97 ms for 200 dishes, safety.today 8 ms (server medians) | 33 s |
| safety/flows.mjs | 113/113 | 9 s |
| team/flows.mjs | 153/153 | 14 s |
| team/e2e.mjs | 24/24 | 33 s |
| channels/flows.mjs | 138/138 | 20 s |
| channels/e2e.mjs | 18/18 | 25 s |
| packs/flows.mjs | 72/72 | 9 s |
| packs/timing.mjs | measured: register.state 43 ms (MY), 35 ms (MX); add-lines 66 and 57 ms | 6 s |
| fiscal/flows.mjs | 82/82 | 14 s |
| fiscal/timing_seed.mjs | seed for timing.mjs | 1 s |
| fiscal/timing.mjs | measured: checks.open 43 ms, checks.pay 90 ms, register.state 17 ms | 4 s |
| integration-3/backend.mjs | 56/56 | 11 s |
| integration-3/public_i18n.mjs | 9/9 | 14 s |
| integration-3/e2e.mjs | 30/30 | 120 s |
| agent-surface/surface.mjs | 49/49 | 3 s |
| agent-surface/security.mjs | 33/33 | 1 s |
| i18n/seed.mjs (the agent-surface seed) | seed | 17 s |
| i18n/seed.mjs | seed | 18 s |
| i18n/seed2.mjs | seed | 2 s |
| i18n/seed3.mjs | seed | 1 s |
| i18n/words_test.mjs | 18/18 | 0 s |
| i18n/rtl_flows.mjs | 8/8 | 22 s |
| tools/i18n_check.mjs | passed: 19 catalogs, ar and ms 0 missing, 0 placeholder mismatches, no dash | 0 s |
| tools/packs/test.mjs | 19/19 active packs pass (2 drafts; vectors 74/77, 3 wait for values) | 0 s |
| tools/calc_parity.mjs | 5,000 random checks plus the fixed cases, zero differences | 2 s |

## Harness fixes

1. **German end-to-end suites and the fiscal gate.** Germany's pack requires a signing device, so `checks.open` answered `409 fiscal_blocked` in every German run. Each German setup now records the certified till used alongside as a person would, then checks the receipt:
   - `integration-1/e2e.mjs` DE: the owner opens the back-office Register, sees the blocked notice, chooses "A certified till is used alongside", names the till, enters the approval PIN; asserts the register opens (`fiscal.status.external`) and that the printed receipt says "Not a fiscal receipt".
   - `integration-2/e2e.mjs` DE: the same record from Settings, Outlets, Fiscal (the other way in); asserts the printed receipt and the e-receipt say "Not a fiscal receipt".
   - `integration-3/public_i18n.mjs`: `fiscal.external` with the owner's PIN after setup (the suite sets up through the operations); asserts the e-receipt says "Not a fiscal receipt".
2. **Bookings at any hour.** `bookings/e2e.mjs` (and `shots.mjs`) seed today's bookings around now. `uiseed.mjs` now pins the outlet's clock to an evening: `eveningZone()` picks a time zone the app knows (`lib_util` ZONES) whose local time is between 18:00 and 21:00 at this instant (closest to 19:30; one exists at every quarter hour, checked on four days across the year), `seed.mjs` sets it on the outlet (`o.zone`) before the shifts are made, the seed refuses to go on when the server's `bookings.day.now_min` is not in the evening, and the three browser contexts take the same `timezoneId`. Today's bookings then always fall in Dinner, Kim is late 20 minutes on, and the remote waitlist runs; the conditional checks no longer skip.
3. **Floor pick without a scratch page.** `floor/pick.mjs` drives FloorLive through the shipped screens: the back-office Register in Tables mode (pick mode: no rail and no table actions; an occupied table opens its check, a blocked one says so and opens nothing, a free one asks the guests and opens a check with them) and Home's floor panel (the floor in miniature: a tap opens the Floor on that table). The never-shipped `floor/testpages/scratchfloor` is removed.
4. **The task payload.** `agent-surface/surface.mjs` looked for `task.payload`; the framework's task envelope carries what the app fired as `task.request.payload` (with `capability`). The test now reads `request.payload` of the `recipe_draft` task for that dish and asserts the note and the outlet: it passes against the regenerated `events.json` because the payload really carries them (checked: `{ item_id, note, outlet, request }`). The suite's seed is the trial seed shipped as `i18n/seed.mjs` (below), run with the framework's `events.json` (not a scratch one).
5. **Other suites that failed on a fresh copy.**
   - `home-reports/flows.mjs` (2 checks): "Home against last week up to now" expected last week's noon sale in New York to be before this moment, which is only true after 12:10 New York time. The app is right (it counts up to now); the test now computes whether that sale is before this moment last week and expects 44.00 or 54.00 accordingly (the same in the two-outlet check).
   - `agent-surface/surface.mjs` "guide: root under 6,000 characters": the root had grown to 6,007 characters with the fiscal area and its job. App fix: the example in the root's call rule drops `--category "Rice & Noodles"` (5,977 now).
   - The `i18n` suites (`seed*.mjs`, `words_test.mjs`, `rtl_flows.mjs`, `shots.mjs`) and the agent-surface seed were tied to the languages builder's scratch folder. They now take `RO_APP`, `RO_PORT` and `RO_STATE` (defaults unchanged), so they run on any copy.
   - `bookings/flows.mjs` (2 checks, found in the final run at 20:50): "no reminder before its hour" and "the 24 hour reminder goes once" booked tomorrow at 19:30; run after 19:30 local, that booking is made after its 24 hour moment, so the app rightly skips the reminder (`booked_after`). The test books three days ahead now (`DR = day(3)`), so the moment is always still to come.
   - `integration-2/decimal.mjs` could not build: its `lib/i18n.ts` stub lacked `language`, `onLanguage` and `setDigitShaper`, which `lib/format.ts` imports since the languages builder; the stub has them now (58/58).
   - `integration-1/scan.mjs` carried the two dash characters in its own regex; now written as escapes.
   - Run order (the suites' own headers, not bugs): `register/timing.mjs` runs after `flows.mjs` on its database, `safety/perf.mjs` right after `sweep.mjs` (after the flows a hot-holding point refuses a 3 degree reading), `channels/*` read the mock's port from `channels/mock.port`.

## App fixes (each small)

1. **Allergen names on staff screens in the staff language** (the languages builder's gap). New `frontend/src/app/lib/allergens.ts` (`allergenName(code, name)`, `allergenList`, `allergenWords`): English keeps each outlet list's own names ("Cereals containing gluten" in the EU list, "Wheat" in the US one); Arabic and Malay read `allergen.<code>` from the new catalogs `i18n/allergens.{en,ar,ms}.ts` (all 47 codes of every list in `data/allergens.js`, the same words as the server's `data/i18n/<lang>.js` that the guest pages use; `tools/i18n_check.mjs` now checks 19 catalogs). Used on every staff screen that names allergens: the register (allergy tags on lines and the check head, the Allergy dialog), kitchen tickets (the red ALLERGY chip and "Contains"), kitchen chits, the bookings dialog and sheet, guest chips, the guest edit dialog, the menu item sheet, modifier options and the import review, the safety allergen matrix (screen, phone rows, the row sheet and its print), labels (screen and print), the stock item sheet, the recipe builder and the recipe cost panel. `lib_safety_labels.js` answers `allergen_codes` beside the names (preview and label view) so labels can be named too. Checked in Arabic and Malay screenshots (matrix headers, the guest's red chip, kitchen tickets).
2. **The agent guide root over 6,000 characters** (6,007 after fiscal): `lib_guide.js` drops the category from the call example (5,977).
3. **Key figures cut off on a phone.** At 390 px Home's NOW and the Cash and day tiles showed "RM 1,333..." (the 26 px figure did not fit a half-width tile). `StatTile` (`components/ui.tsx`) and Home's readout (`components/home/Now.tsx`) are size containers now and the figure is `clamp(17px, 13cqi, 26px)`: whole at 390, unchanged at 1024 and up.

## Sweep of the owner's rules

- **Dashes (U+2013, U+2014):** none in the app's own files (code, copy, docs, catalogs, data, tests) after the `integration-1/scan.mjs` fix. Left: the toolkit's system files, which carry "SYSTEM FILE, never edited by agents" or are hash locked (`pb/pb_hooks/_*.js`, `pb-*.mjs`, `frontend/src/kit/*`, `frontend/src/main.tsx`, `app.css`, `config.gen.ts`, `vite.config.ts`: comments and one kit error string the app never shows); changing them would break the framework's system hashes.
- **Emoji:** none in UI copy or data; two glyphs in kit preset components (system files).
- **CraftBot in copy:** none; the name appears only in system files, the generated AGENT_APP.md's list of system file names (`_craftbot_bridge.js`), BUILD_SPEC rules and the tests' Playwright path.
- **Placeholder words:** none in copy ("coming soon", lorem, TBD, FIXME, TODO); the hits are the safety and fiscal state value `todo` and a Spanish menu name ("Todo el dia") in a pack test.
- **Secondary descriptions:** code scan of every heading, page header, panel and dialog (no `PageHeader`, `Panel`, `Dialog`, `Empty` or `Section` takes a description; no dialog body starts with a paragraph; muted lines after headings are data: an address, a party size, a receipt number) and the automated check below (no muted sentence of five words or more right under a heading on any back-office page or device view). The only hits are the outlet's address under its name on the guest pages (a fact guests need, kept). Thirty key pages reviewed by eye at 1440 and 390 (contact sheets): Home, Inbox, Floor and its editor, Register, Cash and day and Month close, Kitchen, Bookings timeline and list, Guests and a guest, Reach, Menu and an item, Stock overview, items, recipes and orders, Food safety and Allergens, Team and Timesheets, Channels, Reports and Labour, Packs, outlet Details and Fiscal, Settings agent and staff: titles and actions only, numbered panel labels, no subtitles, one primary per screen. Consequence notices inside a few dialogs (for example "Receipts from this app will say Not a fiscal receipt") are warnings about a legal effect, kept.
- **Pointer cursor and 390 px:** `qa/tools/sweep.mjs` (scratch) opened every back-office route, tab, print view and guest page of the seeded Malaysian restaurant (`i18n/seed*.mjs`) at 1440 and 390 (224 page loads) and every device view (register, handheld, kitchen, expo, order board, customer display, host stand, time clock) at 1024 and 390 (16): 0 pages with horizontal scroll, 0 elements wider than the window outside a scroller, 0 clickables without a pointer cursor except deliberate `grab` on drag handles (menu reorder handles, the floor editor's palette) and disabled switches (Journeys without a provider), 0 console errors except `#/print/safety/labels` opened without its ids (a 400 the page shows; a test artefact).

## Files changed

App: `pb/pb_hooks/lib_guide.js`, `pb/pb_hooks/lib_safety_labels.js`; frontend `lib/allergens.ts` (new), `i18n/allergens.{en,ar,ms}.ts` (new), `components/ui.tsx`, `components/home/Now.tsx`, `components/register/{CheckPanel,Dialogs}.tsx`, `components/kitchen/look.tsx`, `components/bookings/{BookingDialog,BookingSheet}.tsx`, `components/guests/parts.tsx`, `components/safety/types.ts`, `components/stock/{RecipeBuilder,RecipeCostPanel}.tsx`, `pages/print/kitchen/ChitPrint.tsx`, `pages/guests/GuestDialogs.tsx`, `pages/menu/{ItemSheet,ModifiersTab,ImportPage}.tsx`, `pages/safety/{Allergens,Labels,Print}.tsx`, `pages/stock/ItemSheet.tsx`. `node tools/gen.mjs` run in APP (646 operations, generated files unchanged).
Tests: `integration-1/{e2e,scan,suites}`, `integration-2/{e2e,decimal}`, `integration-3/public_i18n`, `bookings/{seed,uiseed,e2e,flows}`, `floor/pick` (and `floor/testpages/` removed), `home-reports/flows`, `agent-surface/surface`, `i18n/{seed,seed2,seed3,words_test,rtl_flows,shots}`.
Docs: `reference/requirements.md` (F-FRM-15 languages, Out of Scope, Q7, System Overview; generated sections untouched), `reference/tasks.md` (final counts, T-29, T-30 languages, T-31 the second agent trial, Verification, Known gaps 4), `reference/BUILD_SPEC.md` (section 16 "As built (final)"), this note.

## For the coordinator

- Not run here (yours): `node tools/framework.mjs` and the framework gate. No operation, param, trigger or collection changed, so the framework files need no refresh for this work; the guide root is 5,977 characters.
- Still open in tasks.md: the framework gate and live CLI check, T-28 (the demo seed, in progress elsewhere), T-31 (the second cold agent trial on the demo seed).
- Time of day: the suites passed between 19:50 and 21:15 local. The three clock-bound suites found (bookings e2e, bookings flows, home-reports flows) now follow the clock; others with an "if it is still early enough" branch (bookings flows' today flows) skip a few checks late at night by design.
