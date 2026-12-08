# Kernel backend (phase 0): notes

Builder: kernel-backend, 2026-11-19. Scratch: `SCR/kernel-backend/app` (port 3241). Tests: `reference/tests/kernel-backend/`.

## What was built

HR OS's kernel, turned into the Restaurant OS kernel (BUILD_SPEC 3, 4, 5, 8, 9, 12 and `kernel-contract.md`).

- **Migration** `pb/pb_migrations/1740000000_kernel.js` (fresh installs only; HR's `1700000000_init_items.js` and `1730000*.js` are gone): settings, counters, roles (8 seeded: owner, manager, host, server, bartender, cashier, cook, expo, with levels for the 14 modules, device kinds, approval limits, lands_on and rank), holiday calendars and holidays, outlets, tax classes (food, drink, alcohol, service, exempt) and dated tax rates, members (auth, with `staff`, `outlets`, `status` invited|waiting|active|disabled, `joined_via`, `last_outlet`), pin_vault, staff, devices, staff_sessions, approve_reasons (seeded for the 9 rules), approvals_used, audit (actor_kind member|staff|agent|device|system, outlet, approver, reason, revertible), proposals (the 9 kinds plus mixed, undo fields), asks (one row per job and record, mirrored from `agent_asks`), agent_questions, notifications, imports. Rate limits: `/api/ops/` 1,800 a minute; sign-in 30, sign-up 20, recovery 10, pairing 30, unlock 120.
- **Libraries** (`pb/pb_hooks`): `lib_ops` (dispatcher: member token, device token plus session, or the agent; `device` ops; `approve` rules with the approver PIN checked before the handler outside transactions; proposals with guards; audit with actor kind, approver and reason), `lib_catalog` (adds approver params; shipped modules = `cat_<module>_*.js` outside the kernel files app, admin, inbox, outlets, staff, devices), `lib_auth` (members, roles with levels, devices and limits, the sign-up rule, member PIN and recovery), `lib_outlets`, `lib_tax`, `lib_staff`, `lib_devices`, `lib_approve`, `lib_settings` (restaurant settings, setup, setup steps, agent last seen), `lib_agent` (jobs from `jobs_*.js`, asks mirrored in `asks`, Retry, questions), `lib_proposals` (kinds, stale check, guards, undo for 7 days, 14-day expiry), `lib_countries` (restaurant block, allergens), `lib_calendar` (holidays only), `lib_notify`, `lib_inbox`, `lib_shell` (app.shell, app.status), `lib_search` (`search_*.js` providers), `lib_guide` (text guide from `guide_*.js` and job recipes), `lib_events` (`on`, `setup`, cron), `lib_audit` (revert), `lib_files` (data export), `lib_seal` (key file, sealing, keyed PIN hashes), `lib_bus` (topic `ro`), `lib_util`, `lib_money`. Removed: lib_people, lib_org, lib_approvals, lib_fx, cat_people_*, cat_org_*.
- **Catalog** (100 operations, 6 files): `cat_app_core.js`, `cat_admin_access.js`, `cat_inbox_core.js`, `cat_outlets_core.js`, `cat_staff_core.js`, `cat_devices_core.js`. 38 reads, 51 writes, 11 confirm; 65 people only; 13 callable on devices. Plus `jobs_kernel.js` (question_asked), `events_kernel.js`, `guide_kernel.js`, `search_kernel.js`.
- **Country data**: the `restaurant` block in all 30 `data/countries/<cc>.js` files (the 29 of BUILD_SPEC plus Vietnam, which HR OS also shipped) and `data/allergens.js` (eu14, us9, ca, au, jp, kr, cn, none). Source of the blocks: `restaurant_blocks.mjs` in the scratch folder, injected by `inject_restaurant.mjs`.
- **Tools**: `tools/gen.mjs` (modules, kinds, `device`, `approve`, `approve_in`, `guard`, `undo` checks; hidden collections in the catalog JSON; `ops.gen.ts` with `DEVICE_OPS` and `APPROVE_OPS`), `tools/gen_triggers.mjs` (jobs to `tools/triggers.catalog.json`; under 1,000 characters, no dashes), `tools/framework.mjs` (format-2 shadow, migrate, copy back, dash cleanup of the generated documents), `tools/manifest.v2.json`, `tools/AGENT_APP.src.md`, `tools/dev/serve.sh`, `stop.sh`, `reset.sh`, `api.mjs` (owner, agent, `device:<kind>` with pairing and PIN unlock, Origin header for person calls).
- **Framework documents**: `reference/requirements.md` and `reference/tasks.md` authored for the kernel; `node tools/framework.mjs` keeps them and refreshes the generated sections.

## Decisions

- **Device PIN storage**: a keyed hash (`$security.hs256` with the app's `.seal-key`) instead of POS's salted sha256 (a 4-digit PIN with a stored salt is searchable from a database copy) or bcrypt (too slow to check uniqueness across staff). Losing `.seal-key` invalidates staff PINs; an owner resets them.
- **Approvals**: the retry with `approver`, `approver_pin`, `reason` is the only path (no separate grant op). The approver's PIN is checked by the dispatcher before the handler, so wrong tries count even when the handler runs in a transaction. Flag rules are checked by the dispatcher; value rules and conditional rules use `approve_in: 'handler'` and `lib_approve.need`. `approvals_used` keeps every approval (used at once; `expires` is informational).
- **Device context**: a personless device gets levels by kind (kitchen and expo: kitchen edit; board: kitchen view; display: register view). A device needing a person answers `401 device_locked`. Auto-lock: device pref `auto_lock_min` (5 by default, 0 on personless kinds), enforced on each request and by the minute job.
- **Sign-up role**: the lowest-ranked role that is not the owner (cook, rank 10), per BUILD_SPEC 3.3.6 and the report.
- **Asks**: kept on the record (`agent_asks`) and mirrored in the `asks` collection so the Inbox, counts and the deferred sender read one indexed table.
- **Rates**: `rate_bp` takes up to two decimals so Quebec's QST (9.975%) is exact (997.5). The register's calc engine must accept non-integer `rate_bp`.
- **Country data honesty**: `verified: true` only when every rate is in the research notes' cited findings and none is empty (AE, DE, GB, ID, JP, MY, SA, ZA). Well-established statutory rates the notes did not cite (AU, ES, FR, IT, KE, KR, MX, NL, NZ, PH, SG, TW) are filled with `verified: false`. Unknown rates are null: US (per address), CA without a region (regional rows per province; BC, MB, SK provincial tax null), BR, CN, IE drinks and alcohol, IN alcohol, NG, TH, VN.
- **Outlet defaults**: the service charge rate comes from the country but `applies: 'never'` until the owner switches it on; tips start enabled where tipping is common.
- **app.guide** answers `{ text, topic, topics }` (text guide; `--topic` takes a module or a job).
- **Not copied back to APP**: `reference/blueprint.md` (the kit's document mentions the vendor and has dashes).

## Tests (SCR/kernel-backend/tests, copies in reference/tests/kernel-backend)

- `sweep.mjs`: every read op with no params and plausible params, before setup (anon, agent) and after (owner, agent, a server on a paired register, a locked register): 8/8, no 5xx.
- `flows.mjs`: setup, login, outlets (US needs rates, GB cold takeaway, QC GST plus QST), tax.save history, staff PINs (unique, generated once), roles, pairing (one-time code), tiles, lockout after 5 wrong PINs, approvals (needs_approval, wrong approver PIN, self-approval, one-time, audit names approver and reason, value rule), Switch, auto-lock, removed device, pair-here, the sign-up rule (local, shared open, shared with approval, admins notified, waiting screen names, approve), proposals (duplicate, stale, accept, undo, create, dismiss, auto kind), question_asked (one fire, Retry refused while open, Retry after 24 hours fires once, tasks counted on the A2App task plane, answer closes and notifies), the agent refused on 11 deny ops, inbox.route, members invite with PIN, outlet scope, search, data export, guide, recovery: 118/118.
- `more.mjs`: members and PINs, roles add/update/delete, staff update/archive/restore and pay visibility, device code/update/prefs/unpair, settings guards/update/autonomy, questions cancel, proposals withdraw, Activity revert, notifications, inbox views, password change, refresh: 66/66.
- Test-only ops live in `testhooks/` (`cat_app_test.js`, `lib_test.js`) and are copied into a scratch app only; never ship them. Run: reset, `serve.sh <app> 3241`, `node <test> <app> 3241` (flows needs `events.json` from `tools/framework.mjs`).

## Checks

- `node tools/gen.mjs`: 100 operations, clean. `node tools/gen_triggers.mjs`: 1 trigger, 842 characters.
- Boot on an empty database: no ReferenceError or `[ro]` errors in the log after the test runs; app.shell median 6 ms on the server.
- `node tools/framework.mjs`: every describe level at or under 2,000 characters (the root is 1,989 and the framework drops 3 module rows from the root listing; modules added in phase 1 will drop more rows). `ffcheck`: framework files pass.

## Gaps and notes for others

- The framework conversion marks `catalogue.json`'s restaurant-os entry as an Agent App (`agentAppVersion: "0.1.0"`, `toolkit`), replacing `livingUIVersion: 2`; framework.mjs keeps its CRLF line endings.
- Device kinds are not refused by the backend when their module is not shipped (kiosk, host before bookings); the Devices form greys them out (contract 8).
- No `files` collection: imports keep their file; modules add their own file fields.
- Email notifications (HR OS's Gmail path) were dropped; messaging arrives in phase 2.
- Country data not researched: Hong Kong, Taiwan and Vietnam (filled from standard facts or null, `verified: false`); Belgium, Switzerland and the Nordic countries have no country file.
- `kernel-contract.md` gained section 9 (as built): additions only, no op renamed or reshaped. The realtime topic is `ro`.
