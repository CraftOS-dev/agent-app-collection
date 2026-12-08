# Kernel frontend (phase 0): notes

Builder: kernel-frontend, 2026-11-19. Scratch: `SCR/kernel-frontend/app` (port 3242). Tests: `reference/tests/kernel-frontend/` (`shots.mjs`, `e2e.mjs`, `approval.mjs`).

## What was built

HR OS's frontend turned into the Restaurant OS kernel frontend (BUILD_SPEC 0.2, 2.1, 3.3, 10, 11).

- **The look**: `theme.css`, `components/ui.tsx`, `lib/themeColors.ts` copied from HR OS and renamed (`--hr-*` to `--ro-*`, `.hr-*` to `.ro-*`, `data-hr-*` to `data-ro-*`). Same tokens, Inter Variable and JetBrains Mono, type scale, hover tokens, focus rings, light and dark from the host with the contrast-checked derivation. Logical CSS everywhere (`ms/me/ps/pe/start/end/text-start/border-s`); direction icons flip with `rtl:-scale-x-100`; keypads and code boxes stay `dir="ltr"`.
- **No secondary descriptions**: `PageHeader` takes a title and actions only (no `meta`); `Dialog` and `SheetHeader` have no meta line; `Empty` takes an icon, a title and an action (no paragraph); `Field` lost `hint` (kept `help` as a `?` hint, `unit`, `error`); `Row` lost `hint` (has `help`); confirm dialogs ask with the title alone (`confirmAsk(title, ok, tone)`, `confirmPin(title, ok, tone)`). New in `ui.tsx`: `Disclosure` ("More options"), `ChoiceTiles` (a few big choices), `PercentInput` (basis points), `Avatar`/`PersonChip` with a staff `colour`.
- **Two shells** (`App.tsx`):
  - back office (`components/shell/*`): sidebar with the title and lucide `UtensilsCrossed`, the outlet switch (two or more outlets), one black primary action ("New order" to `/register` once the register ships and the role may sell; a module's `primary` export comes first), the places of the shipped modules in the fixed order (Home, Floor, Register, Kitchen, Bookings, Guests, Menu, Stock, Team, Channels, Reports, Inbox), your AI agent at the foot (black and white, `Sparkle`, ask box and latest questions), Settings; folds to a rail; Ctrl K search over `search.query`; the notifications bell; under 768 px a bottom bar (Home, the floor or the register by service style, Inbox, Reports, More) and a drawer.
  - device (`components/device/*`): no sidebar; a slim top bar (outlet, device name, the person in with Switch, a clock, "This device" settings) and the module's `deviceViews[kind]` full height. Registers, handhelds, host stands and time clocks open on the lock view (staff tiles from `devices.tiles`, initials in the person's colour, 48 px+ PIN keys, shake on a wrong PIN, "Locked until 14:05" after five); kitchen, expo, board and display screens need nobody and offer "Switch in". Auto-lock after the device's `auto_lock_min` idle minutes. Prefs: theme (pins `data-theme`), text size (`zoom`), receipt width, lock minutes, "Stop using as a device". Inside `.ro-device` controls are 48 px, `.ro-row` 56 px, text one step up.
- **Guest-facing devices** (`board`, `display`; integration-1): no top bar at all (no Switch in, no settings, no clock), only the job. Staff open the device settings by pressing and holding the top right corner for three seconds: a ring fills while it is held, then a manager picks their tile and types their PIN (checked by `devices.unlock`, lockout included; the person is switched out again at once with `devices.lock`, so the screen keeps working as itself); only a role that may approve gets in, then the usual "This device" dialog opens.
- **Pairing**: the first screen offers "Sign in" and "Use as a device"; `#/pair/<code>` opens the code boxes filled in (pairing needs a click); Settings, Devices has "Add device" (code shown big with its QR code, the `qrcode` package, a 15 minute countdown and "New pairing code" when it expires) and "Use this browser" (`devices.pair-here`). The QR link uses `settings.public_base_url` when set, else this app's address.
- **Manager approval** (`components/device/Approval.tsx`, `lib/api.ts`): any op answering `409 needs_approval` shows the approver tiles, the reason codes and a PIN pad, and repeats the op with `approver`, `approver_pin`, `reason`. A wrong PIN (`403 approver_pin_wrong`), a locked approver (`409 pin_locked`), `409 self_approval`, or an approver who may not approve this much keeps the same dialog and shakes in place. Mounted once in App; nothing to wire in modules.
- **Setup** (`pages/setup`): business name and service style (three big choices); country (searchable list) with the defaults from `setup.country` shown as a compact summary (currency, time zone, tax, payments, tips, service charge; a region picker when the country has regional rates; research notes behind a `?`); "More options" opens outlet name, city, time zone, locale, tax mode and the rates table, tenders, tips, service charge, cash rounding; an unknown rate stays empty and blocks Continue ("Fill in every rate or remove it"). Owner name, email, password, approval PIN twice. Then the recovery code (copy, download, "I saved it") and the owner's 4-digit device PIN, both shown once. Then Home.
- **Settings** (`pages/settings`): Business; Outlets (list, add, one outlet's tabs Details, Tax, Payments, Receipt, Hours, Kitchen with one Save bar); Staff and roles (staff with role, outlets, colour, PIN set/locked; add and New PIN show the PIN once; archive and restore; roles with module levels for shipped modules, device kinds served by shipped modules and the till limits once the register ships; reason codes per rule once a module asks for approvals); Devices (shown once a shipped module brings a device's job); Your AI agent (state, autonomy per kind of shipped modules, automatic switches from `agent.triggers`, guards of shipped modules, staff pay visibility, "Never on its own"); Sign-in and members (the sign-up rule, waiting sign-ups to let in or decline, members with role menu, invite with code and link, PIN clear, disable, enable); Data (audit log with actor filter, days, "Put back" for revertible entries; CSV export per table); Your account (password, approval PIN, owner recovery). Links `#/settings/staff/<id>` and `#/settings/devices/<id>` open that record.
- **Inbox** (`pages/inbox`): For you (proposal cards with before and after per changed field, Approve and Reject, a "Changed since" tag that blocks Approve on stale ones; the server's sections; the modules' `inboxSections`), Your AI agent (ask box, your questions with state and Retry, the server's asks), Alerts, Done (decided proposals with Undo while `undo_until`). `#/inbox/proposals/<id>` shows one proposal. Server item actions map by kind and verb to ops (signup approve/delete, ask retry, notification read).
- **Home frame** (`pages/home/index.tsx`): the setup checklist leads until done (steps whose page exists; "Pair a device" only once a device kind can be paired), Needs you (proposals, the For you items, module section items, alerts; one tap each; "All clear" when empty), the briefing slot (your AI agent's state, its latest answer, the ask box). Module widgets sit among them by `order`.
- **Print frame** (`pages/print/index.tsx`): toolbar (Back, the paper switch, Open in a new tab first inside a frame, Print), the page on an 80 mm or 58 mm roll or A4, `@page` set per paper, `usePaper()`, `PrintHead` and `PrintTable` that adapt to rolls.
- **i18n**: all copy in `i18n/kernel.en.ts`.
- **Stubs**: `pages/{menu,service,register,kitchen,reports}/index.tsx` export empty arrays (no route, so no place in navigation).
- **package.json**: added `qrcode` 1.5.4 and `@types/qrcode`; removed `three`, `@types/three`, `topojson-client`, `@types/topojson-client`, `world-atlas` (HR OS's globe, unused). `package-lock.json` updated to match.

## For module builders: what to use

- Read with `useOp(name, params, reads, { keep, minGap })`; write with `op()` or `act()`. `minGap` throttles reloads caused by other people's changes (kitchen and floor screens). The realtime topic is `ro`.
- Who and where: `useShell()`, `useWho()`, `useOutlet()` (`{ id, outlet }` with currency, locale, time zone), `useModules()`, `useStaff()` (the person on a device), `can(who, module, level)`, `allowed(who, perm)`, `useCan()`. `refreshShell()` after a change the shell shows.
- Formatting follows the outlet's locale and time zone: `fmtDay`, `fmtRange`, `fmtMonth`, `fmtDateTime`, `time`, `clock`, `ago`, `relDay`, `today()` (the trading day), `calendarToday()`, `number`, `percentBp`; money with `<Money>` / `formatMoney` / `<MoneyInput>`; rates with `<PercentInput>` (basis points).
- Device screens: export `deviceViews: { register: View }`; the view gets `{ device, outlet, staff }` and fills the screen. Use `Keypad`, `pressAmount`, `usePinPad`/`PinPad`, `Qr` from `components/device/*`. Mark tall rows `ro-row`.
- Approvals: declare `approve` on the op; the UI part is automatic.
- Print pages: `{ path: '/print/<module>/...', frame: 'print', paper: ['80', '58', 'a4'] }`; render content with `PrintHead`, `PrintTable`, `usePaper()`; the device's receipt-width pref picks the default roll.
- Home: `homeWidgets: [{ key, component, order, size: 'wide'|'narrow'|'third', perm?, slot?, useShow? }]`; the widget gets `{ index }` for its `Panel`. `slot: 'briefing'` replaces the kernel's briefing panel (order 40; setup is 0, Needs you 30). `useShow?: () => boolean` (added by integration-1, optional, backwards compatible): a hook the frame calls for every widget before it places and numbers them; a widget answering false takes no grid cell and no panel number (the floor answers false for counter-only businesses and outlets with no table drawn). Call only hooks inside it, the same ones on every render, and answer at once (from the shell or a cheap read); the frame keys its grid by the list of widgets so the hook order never changes within one grid. The setup checklist uses the same rule (no steps: no cell).
- Staff colours: `staffColour(1..12)` from `lib/colours.ts` (the owner badge on tables).

## Contract changes (lib/contract.ts and routes.tsx)

- `routes.tsx` discovers modules itself with `import.meta.glob('./pages/*/index.tsx')`: a module never edits routes.tsx. The folder name is the module key; a place shows when `app.shell.modules` lists the module and it has a route.
- `ModuleExports` adds `deviceViews`; drops HR's `profileTabs` and `approvalViews`.
- `HomeWidget`: `for` (admin, manager, employee) replaced by `perm?`; `size` adds `third`; `slot?: 'briefing'`. Widgets show only for shipped modules.
- `PrimaryDef`: `for` dropped, `order?` added (the first non-null one wins, else the kernel's "New order").
- `RouteDef` adds `paper?: Paper[]` for print routes.
- `confirmAsk(title, ok?, tone?)` and `confirmPin(title, ok, tone?)` lost the text argument (the title is the question).
- `AgentAskStatus` takes `collection?` (for `agent.retry`); the ask field is `job` (the backend's view), not HR's `trigger`.

## Decisions

- One session state machine (`lib/auth.tsx`): loading, offline, setup, welcome, member, device. A paired device wins over a member token in the same browser. A 401 is never trusted by its code: one quiet call decides (a member signed out; a device's person switched out; a removed device forgets its token).
- `app.shell` is re-read on any realtime message (at most once a second in the back office, every 5 seconds on devices) instead of guessing which collections it depends on.
- The Settings section list sits beside the content from 1280 px; below it is a strip, so tablet tables keep their columns.
- Proposals render as cards from `proposals.list`, so inbox.list items of kind `proposal` are left out of the generic rows (no duplicates).
- Approve buttons in the Inbox are quiet (not the black primary): one primary action per screen.

## Tests and checks

- `npm run build` (strict tsc and vite) passes against APP's generated `ops.gen.ts` (100 ops).
- Against a scratch mock of the contract and then against the landed kernel backend (APP's `pb/` copied into a scratch folder with the backend's test hooks and a scratch-only test module providing device views): setup, sign in, settings pages, outlet save, staff add with the PIN shown once, a register paired by its code, lock view, wrong and right PIN, a void needing a manager (wrong approver PIN, then right), print view on 80 mm, device prefs (large text), Switch; all without console errors except the browser's own resource lines for the deliberate 403/409 answers.
- Screenshots of every page, dialog and device view in light and dark at 1440, 1024 (touch) and 390 (about 230), reviewed against BUILD_SPEC 0.2; automatic checks for page overflow and for panels, tables or dialogs wider than their box. Scans: no U+2013/U+2014, no emoji, no placeholder words.

## Changes by integration-1 (2026-11-19)

- `lib/contract.ts` `HomeWidget.useShow` and the frame's numbering (above).
- `components/device/DeviceFrame.tsx`: guest-facing devices without a bar, the hidden corner and the manager PIN (above).
- `lib/format.ts` `fmtRange`: Intl lays the range out (`formatRangeToParts`) and the dash between the ends becomes the word "to" (`format.to`): "12 to 18 Nov", "Nov 12 to 18", "12. to 18. Nov."; no U+2013 or U+2014 ever reaches the screen.
- `components/shell/SearchPalette.tsx`: an icon for every registered search kind (item, category, check, sale, table besides staff, member, outlet, device).

## Gaps

- `frontend/index.html` (not owned here) still has the title "HR OS"; the app sets `document.title` itself once it runs.
- `frontend/package.json` `name` is still `agent-app-hr-os` (only dependencies are owned here).
- The Devices add dialog has no kitchen station field: the kitchen builder sets `station` through `devices.update` (or the kitchen view picks it on the device).
- The print frame has no image (rasterised) mode for printers without CJK fonts (BUILD_SPEC 10); the register and kitchen builders own their print pages.
- Member invites use HR's `auth.accept-invite` flow (code plus link); members' outlets are set at invite time (the role menu changes roles only).
- Only English copy; right-to-left is supported by layout (logical CSS) but no RTL language ships yet (phase 6).
