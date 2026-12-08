# Kernel contract (phase 0)

Binding for kernel-backend (implements) and kernel-frontend (calls). Names follow HR OS where HR OS has them. Every answer is JSON; errors are `{status, message, code, data}` as HR OS. "member" = a back-office session (`Authorization: <member token>` as HR OS). "device" = a paired device (`X-RO-Device`, plus `X-RO-Session` when a person is in). Perm column uses BUILD_SPEC 3.1; `device` = callable from a paired device by the person on it (and by members with the perm).

The backend may add operations; it may not rename or reshape these without updating this file and telling the coordinator.

## 1. App, setup, countries

| Op | Method | Perm | Agent | Params | Answer |
|---|---|---|---|---|---|
| `app.guide` | GET | signed | allow | `topic?` | `{ text }` |
| `app.status` | GET | public | allow | | `{ setup_needed: bool, version, business_name }` |
| `app.shell` | GET | signed or device | allow | `outlet?` | Shell (2.1) |
| `setup.status` | GET | public | deny | | `{ needed: bool }` |
| `setup.countries` | GET | public | deny | | `[{ code, name, currency, verified }]` sorted by name |
| `setup.country` | GET | public | deny | `code` | Country defaults (2.2) |
| `setup.complete` | POST | public | deny | `business_name, service_style ('counter'|'tables'|'both'), outlet (json: name, country, region?, city?, currency, timezone, locale, tax_mode, taxes: [...], tenders: [...], service_charge, tips, rounding), owner (json: name, email, password), pin` | `{ token, member, outlet, recovery_code }` |
| `countries.list` | GET | signed | allow | | as setup.countries |
| `countries.get` | GET | signed | allow | `code` | country data incl. `restaurant` block |
| `search.query` | GET | signed or device | allow | `q, limit?` | `[{ kind, id, label, sub, to }]` (`to` = hash route) |

## 2. Shapes

### 2.1 Shell (`app.shell`)
```
{
  who: {
    kind: 'member' | 'device',
    member?: { id, name, email, role: { code, name }, levels: { <module>: 'view'|'edit'|'full' }, outlets: [ids] },
    device?: { id, name, kind, outlet, station, prefs },
    staff?:  { id, name, display_name, colour, role: { code, name }, levels, limits }   // the person switched in on a device; null when locked
  },
  business: { name, service_style, setup: { done: bool, steps: [{ key: 'menu'|'floor'|'devices'|'staff'|'outlet', done: bool, to }] } },
  outlets: [{ id, name, code, country, currency, locale, timezone, tax_mode }],
  outlet: <id>,                         // the current one (param, else member's last, else first)
  modules: ['menu', 'service', ...],    // shipped modules: a module is shipped when any cat_<module>_*.js is loaded
  counts: { inbox, proposals, asks_open, alerts },
  agent: { connected: bool, last_seen, open_asks },
  today: '<YYYY-MM-DD trading day of the current outlet>',
  now: '<ISO UTC>'
}
```

### 2.2 Country defaults (`setup.country`)
```
{ code, name, currency, currency_exponent, timezones: [..], default_timezone, locales: [..], default_locale,
  restaurant: <BUILD_SPEC 5 block>, holidays_known: bool }
```

## 3. Sign-in and members

| Op | Method | Perm | Agent | Params | Answer |
|---|---|---|---|---|---|
| `auth.login` | POST | public | deny | `email, password` | `{ token, member }` |
| `auth.signup` | POST | public | deny | `name, email, password` | `{ token?, member, status: 'active'|'waiting', admins?: [names] }` (local: active at once; shared link with approval on: waiting) |
| `auth.logout` | POST | signed | deny | | `{}` |
| `auth.me` | GET | signed | allow | | member |
| `auth.refresh` | POST | signed | deny | | `{ token }` |
| `auth.change-password` | POST | signed | deny | `current, next` | `{}` |
| `auth.recover` | POST | public | deny | `email, recovery_code, password` | `{ token, recovery_code }` (owner only, new code) |
| `pin.status` / `pin.set` / `pin.change` / `pin.verify` / `pin.reset` / `pin.recover` / `pin.recovery-new` | as HR OS | | deny | | the 6-digit approval PIN of members |
| `members.list` / `members.get` / `members.invite` / `members.update` / `members.disable` / `members.enable` / `members.delete` | as HR OS | admin | deny | `members.update` adds `outlets, staff` | |
| `members.approve` | POST | admin:edit | deny | `member` | `{}` (a waiting shared-link sign-up) |

## 4. Outlets and tax

| Op | Method | Perm | Agent | Params | Answer |
|---|---|---|---|---|---|
| `outlets.list` | GET | signed or device | allow | | `[outlet]` |
| `outlets.get` | GET | signed or device | allow | `outlet` | outlet with tax rates, tenders, receipt, tips, service charge, hours, kitchen thresholds |
| `outlets.add` | POST | admin:full | deny | outlet fields (defaults from the country) | outlet |
| `outlets.update` | POST | admin:full | deny | `outlet` + any outlet fields | outlet |
| `tax.classes` | GET | signed or device | allow | | `[{ id, code, name }]` |
| `tax.list` | GET | signed | allow | `outlet, day?` | `[rate]` in force that day, plus `upcoming` |
| `tax.save` | POST | admin:full | deny | `outlet, rates (json list)` | `[rate]` |

`outlets.update` and `tax.save` are `deny` for the agent (money and law).

## 5. Staff, roles, devices, sessions, approvals

| Op | Method | Perm | Agent | Params | Answer |
|---|---|---|---|---|---|
| `staff.list` | GET | signed | allow | `outlet?, role?, active?` | `[staff]` (pay only with team:full) |
| `staff.get` | GET | signed | allow | `staff` | staff |
| `staff.add` | POST | admin:edit | deny | `name, display_name?, role, outlets?, pin?, phone?, email?, colour?` | staff (a PIN is generated when missing and returned once as `pin_once`) |
| `staff.update` | POST | admin:edit | deny | `staff` + fields | staff |
| `staff.set-pin` | POST | admin:edit | deny | `staff, pin?` | `{ pin_once? }` |
| `staff.archive` / `staff.restore` | POST | admin:edit | deny | `staff` | staff |
| `roles.list` | GET | signed | allow | | `[role]` |
| `roles.add` / `roles.update` / `roles.delete` | POST | admin:full | deny | role fields | role |
| `devices.list` | GET | admin:view | allow | `outlet?` | `[device]` with `last_seen`, `online` (seen in the last 2 minutes) |
| `devices.add` | POST | admin:edit | deny | `outlet, name, kind, station?` | `{ device, code, expires }` |
| `devices.code` | POST | admin:edit | deny | `device` | `{ code, expires }` (new pairing code) |
| `devices.pair` | POST | public | deny | `code` | `{ device_token, device }` |
| `devices.pair-here` | POST | admin:edit | deny | `outlet, name, kind, station?` | `{ device_token, device }` (a signed-in member turns this browser into a device) |
| `devices.update` | POST | admin:edit | deny | `device` + name, kind, station, prefs | device |
| `devices.remove` | POST | admin:edit | deny | `device` | `{}` (its token stops working at once) |
| `devices.me` | GET | device | deny | | `{ device, outlet, staff? }` |
| `devices.tiles` | GET | device | deny | | `[{ id, display_name, colour, role }]` staff who may use this device kind at this outlet |
| `devices.unlock` | POST | device | deny | `staff, pin` | `{ session_token, staff }` (409 `pin_locked` with `until` after 5 wrong PINs) |
| `devices.lock` | POST | device | deny | | `{}` |
| `devices.prefs` | POST | device | deny | `prefs (json)` | device |
| `devices.unpair` | POST | device | deny | | `{}` |
| `approve.reasons` | GET | signed or device | allow | `rule?` | `[{ rule, code, label }]` |
| `approve.reasons-save` | POST | admin:full | deny | `rule, reasons (json)` | list |

Approval-gated ops (BUILD_SPEC 3.3.5) answer `409 { code: 'needs_approval', data: { rule, reasons: [..], approvers: [{ id, display_name }] } }`; the UI retries the same op adding `approver` (staff id), `approver_pin` and `reason`. A wrong PIN answers `403 approver_pin_wrong` (counts toward that person's lockout).

## 6. Settings, Inbox, agent, audit

| Op | Method | Perm | Agent | Params | Answer |
|---|---|---|---|---|---|
| `settings.get` | GET | signed | allow | | settings (guards, autonomy, automation, signup, public_base_url, service_style) |
| `settings.update` | POST | admin:full | deny | fields | settings |
| `settings.autonomy` | POST | admin:full | deny | `kind, mode ('propose'|'auto')` | settings |
| `settings.automatic` | POST | admin:full | deny | `key, on` | settings |
| `settings.guards` | POST | admin:full | deny | guard fields | settings |
| `inbox.list` | GET | signed | allow | `view? ('for_you'|'agent'|'alerts'|'done')` | `{ sections: [{ key, label, items: [{ id, kind, title, when, to, actions: [..] }] }] }` |
| `proposals.list` / `proposals.get` / `proposals.create` / `proposals.accept` / `proposals.dismiss` / `proposals.withdraw` / `proposals.undo` | as HR OS (Store OS model) | | create/withdraw allow; accept/dismiss/undo deny | | proposal with `changes: [{ op, params, before, after, label }]`, `stale`, `undo_until` |
| `questions.ask` / `questions.list` / `questions.get` / `questions.answer` / `questions.cancel` | as HR OS | | ask/cancel deny; answer allow | | |
| `agent.retry` | POST | signed | deny | `collection, record, job` | `{ ask }` |
| `agent.triggers` | GET | signed | allow | | jobs with their switches |
| `notifications.list` / `notifications.read` / `notifications.read-all` | as HR OS | | | | |
| `audit.list` | GET | admin:view | allow | `outlet?, actor?, op?, from?, to?, page?` | rows (`actor_kind: 'member'|'staff'|'agent'|'device'|'system'`, `approver`, `reason`) |
| `data.export` | GET | admin:full | deny | `what` | file |

## 7. Agent jobs (triggers) registration
Modules register jobs by shipping `pb/pb_hooks/jobs_<module>.js` (plain data, auto-discovered by `lib_agent.js` and `tools/gen_triggers.mjs`):
```
module.exports = [
  { job: 'menu_import', param: 'import_id', collection: 'menu_imports', cooldown: 30,
    title: 'Read a menu file into draft items',              // shown in Settings > Your AI agent
    automatic: null,                                          // or { key: 'briefing_on_day_close', label: 'When a trading day closes' }
    instruction: 'Run tasks.start ... (under 1,000 characters, no dashes)' }
];
```
`lib_agent.ask(ctx, record, job, opts)` fires once per record (refuses while open), stores the ask on `record.agent_asks`, and `agent.retry` re-fires after 24 hours unpicked. `lib_agent.automatic(app, key)` tells a module whether its automatic switch is on.

## 8. Shipped modules and navigation
A module is shipped when any `cat_<module>_*.js` file is loaded. `app.shell.modules` lists them; the sidebar shows only shipped places; Home shows only shipped modules' widgets; device kinds whose `deviceViews` are not registered cannot be paired (the Devices form greys them out with the reason "Needs <module>").

## 9. As built (kernel-backend, 2026-11-19): details the screens and modules rely on

No op of sections 1 to 6 was renamed or reshaped. These are the details the tables left open, and the additions.

### 9.1 Transport
- Realtime: subscribe to the topic `ro` (not `hr`); each message is `{ c: [collection names] }` after an operation or a job changed them. Reload through operations.
- Device requests send `X-RO-Device` and, with a person in, `X-RO-Session`. A device token that is unknown or removed answers `401 device_unknown` (forget the token), except on public ops (pairing again works with a stale token). A device op that needs a person answers `401 device_locked` while nobody is switched in. A back-office op called from a device answers `403 not_on_device`; a device-only op called without a device `403 device_only`.
- A waiting sign-up's token is never issued; `auth.login` answers `403 waiting_approval` with `data.admins: [names]`.

### 9.2 Shapes
- `app.shell.who.kind` is `'member' | 'device' | 'agent'`. `who.member` also has `limits`, `staff` (linked staff id or ''), `owner`, `admin` (admin edit or more) and `lands_on`. `who.staff` (device) also has `name` and `training`.
- `business.setup`: `{ done, steps: [{ key, label, done, to }] }`. Kernel steps `outlet` (done when the outlet has an address), `staff` (more than the owner), `devices` (one paired); modules add steps in `events_<module>.js` (`setup: [{ key, label, to, done: 'lib_x.fn' }]`, done(app, outletId) -> bool), ordered outlet, menu, floor, staff, devices.
- `setup.complete` also answers `staff: { id, display_name, pin_once }` (the owner's 4-digit device PIN, shown once). Its `outlet` param takes the outlet fields of `outlets.add` (below), `taxes` as rows `{ class (code), class_name?, name, label, rate_bp, mode, stack_order, compound?, inclusive?, effective_from?, effective_to? }`.
- `setup.country.restaurant` is BUILD_SPEC 5 plus `regional_tax: { <region code>: [tax rows] }` (when a region has its own rows, e.g. Canadian provinces, they replace `tax`), `notes: [text]`, and `fiscal.regions` (e.g. Quebec WEB-SRM). A row or field nobody verified is `null`; `outlets.add` and `setup.complete` refuse an empty rate with `409 tax_rates_needed`, `data.rows` naming them. Map the country block to outlet fields as: `tips.common` -> `tips.enabled`; `service_charge.rate_bp, label, taxable` -> `service_charge` with `applies: 'never'` until the owner switches it on.
- Outlet (`outlets.get`, `outlets.add`, `outlets.update`): `{ id, name, code, country, region, city, address, phone, email, currency, locale, timezone, tax_mode, active, tax_id_label, tax_id, service_charge: { rate_bp, applies: never|always|party, party_min, taxable, label }, rounding: { cash_step_minor, mode: nearest|down|up }, tenders: [{ code, name, kind: cash|card|wallet|qr|voucher|account|other, active }], tips: { enabled, presets_pct, basis: pre_tax|post_tax }, receipt: { header, footer, legends, show_tax_breakdown }, kitchen: { amber_min, red_min }, fiscal: { required, kind, note_code }, trading_cutoff, hours: [{ dow, open, close }], public_slug, allergen_list, calendar, today, tax_rates: [rate], created }`.
- Rate: `{ id, outlet, class, class_code, class_name, name, label, rate_bp, mode: all|dine_in|takeaway|delivery, stack_order, compound, inclusive: null|true|false, effective_from, effective_to, source, in_force, upcoming }`. `rate_bp` may carry two decimals (Quebec QST 997.5). `tax.list` answers the array of rates in force that day followed by the upcoming ones (flags `in_force`, `upcoming`). `tax.save` takes the full list (rows with `id` keep their history) and an optional `from` day.
- Staff: `{ id, name, display_name, role: { id, code, name }, outlets, pin_set, pin_locked, pin_locked_until, phone, email, colour (1 to 12), active, member, starts, notes, training, created, pay? }`; `staff.add` and `staff.set-pin` answer `pin_once` only when they made the PIN.
- Role: `{ id, code, name, levels, devices, limits: { discount_pct_max, comp_minor_max (null = no cap), refund, void_after_fire, cash, approve, reopen, no_sale, price_override, deposit_waive }, lands_on, rank, description, system, members, staff }`. Seeded lands_on: owner and manager `#/home`, host `#/bookings`, server `#/service`, bartender and cashier `#/register`, cook and expo `#/kitchen`.
- Device: `{ id, name, kind, outlet, outlet_name, station, status: unpaired|paired|removed, paired_by, paired_at, last_seen, online, code_expires, prefs, person: { staff, name } | null }`. Prefs keys: `theme (host|light|dark), text_size (normal|large|larger), layout, receipt_width (58|80), auto_lock_min (0 = never; default 5, and 0 on kitchen, expo, board and display), printer, language`. `devices.unlock` answers `403 pin_wrong { left }` for a wrong PIN and `409 pin_locked { until }` after five.
- Approvals: `409 needs_approval` carries `data: { rule, reasons: [{ rule, code, label }], approvers: [{ id, display_name }] }`; a wrong approver PIN `403 approver_pin_wrong { left }`; the approver as the actor `409 self_approval`; an unknown reason `400` with `data.param: 'reason'`. `approve.rules` lists the nine rules with the role limit each checks.
- Members (`members.list`): `{ members: [member], total, counts }`, member `{ id, name, email, status: invited|waiting|active|disabled, role, levels, outlets, staff, has_pin, joined_via: setup|invite|local|shared, last_seen, invite_expires, locked, created }`; waiting sign-ups sort first. `auth.login`, `auth.signup`, `auth.accept-invite` and `auth.recover` answer `member` in this shape.
- Proposal: `{ id, kind, title, why, origin, status: pending|accepted|partial|dismissed|withdrawn|failed|expired|undone, risk, target, outlet, note, changes: [{ index, op, params, label, before, after, fields: [{ name, before, after }], notes, risk, state, error, stale, undoable }], stale, undo_until, decided_by, decided_by_name, decided_at, undone_at, created }`.
- Inbox: `{ view, sections: [{ key, label, items: [{ id, kind: signup|proposal|ask|question|notification, title, when, to, actions, data }] }] }`. Section keys: for_you `signups, proposals, retry, handovers`; agent `working, proposals, retry, answers`; alerts `alerts`; done `decided, finished, read`. Actions map to ops: approve `members.approve`, delete `members.delete`, accept `proposals.accept`, dismiss `proposals.dismiss`, undo `proposals.undo`, retry `agent.retry { job: data.job, record: data.record }`, read `notifications.read`.
- `agent.triggers`: `{ jobs: [{ job, module, title, param, collection, record, cooldown_seconds, automatic: { key, label, tip, on } | null }], automatic: [{ key, label, tip, job, on }], open_hours }`. `agent.retry` takes `job, record, collection?` and answers `{ ask, asked }`.
- `settings.get`: `{ business_name, reporting_currency, default_locale, service_style, autonomy: { kind: propose|auto }, automation: { key: bool }, automation_switches: [{ key, label, tip, job, on }], guards: { max_price_change_pct, min_margin_pct, po_ceiling_minor: { outlet: minor }, recovery_offer_cap_minor, campaign_budget_minor_month }, signup, agent_sees_pay, public_base_url, rate_limits, setup_done }`.
- Routes the kernel puts in `to` and links: `#/settings/members/{id}`, `#/settings/staff/{id}`, `#/settings/staff`, `#/settings/outlets/{id}`, `#/settings/outlets`, `#/settings/devices/{id}`, `#/settings/devices`, `#/inbox/proposals/{id}`, `#/inbox?view=agent`.

### 9.3 Additional ops
`allergens.list` (signed, device; `outlet?` or `list?` -> `{ list, allergens: [{ code, name, level? }] }`), `holidays.list` (signed; `outlet?, from?, to?`), `approve.rules` (signed), `audit.revert` (signed, people only; `entry`: puts back one of the agent's direct changes when its op declares `undo`), `imports.list` (admin view), `inbox.route` (the agent's hand-over), `auth.accept-invite`, `auth.update-profile`, `members.reset`, `members.signout`.

### 9.4 For module builders
- Op fields: `device: true` (a device may call it), `approve: '<rule>'` plus, for `discount_over`, `comp_over` or a rule that applies only sometimes, `approve_in: 'handler'` and a call before any write: ``require(`${__hooks}/lib_approve.js`).need(ctx, { when: line.state !== 'held' })``, `need(ctx, { pct })`, `need(ctx, { amount_minor })` (it answers `null` or `{ rule, approver, reason }`, and throws `409 needs_approval`; the dispatcher records the one-time approval and names it in the audit row). Approval ops are `agent: 'deny'`. `guard: 'lib_x.fn'` (ctx, params, guards) -> `{ ok, reasons }` keeps an automatic change within the guards; `undo: 'lib_x.fn'` (ctx, { op, params, result, fields }) makes accepted proposals and the agent's direct changes revertible.
- Auto-discovered files: `cat_<module>_*.js`, `jobs_<module>.js`, `events_<module>.js` (`on`, `setup`), `guide_<module>.js` (`title, rules, events`), `search_<module>.js` (`[{ kind, collection, fields, label, sub?, to, perm?, outlet?, filter?, device? }]`), `cron_<module>.js`.
- Kernel calls: `lib_outlets.outletOf(ctx, p)`, `pick(ctx, ref)`, `mustSee(ctx, id)`, `today(app, outletId)` (trading day), `localTime(app, outletId, iso?)`; `lib_tax.ratesFor(app, outletId, day, mode)`; `lib_staff.staffOf(ctx)`; `lib_agent.ask(ctx, rec, job, { note, defer, later })`, `end(app, rec, job, outcome, result)`, `view(rec, job)`, `automatic(app, key)`; `lib_settings.guards(app)`, `autoAllowed(app, kind)`; `lib_notify.notify(app, memberIds, { kind, title, body, link, ref, facts })`, `toAdmins(app, n)`; `lib_events.emit(ctx, name, payload)`; `lib_countries.allergens(listId)`; `lib_util.nextNumber(app, key)` for gapless numbers in `counters`.
