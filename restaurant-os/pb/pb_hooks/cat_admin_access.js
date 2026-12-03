/**
 * Catalog: sign-in and sign-up, the member approval PIN, members, settings,
 * the audit trail, data export and imports.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const B = (desc, extra) => Object.assign({ type: 'boolean', desc: desc }, extra || {});
const MEMBER = S('Member id or email', { required: true });
const PAGE = { limit: N('Rows (default 100)'), offset: N('Rows to skip') };

module.exports = [
  /* sign-in */
  { name: 'auth.login', method: 'POST', fn: 'lib_auth.login', perm: 'public', agent: 'deny', effect: 'write', desc: 'Sign in with email and password; answers a session token and the member.', params: { email: S('Email', { required: true }), password: S('Password', { required: true, secret: true }) } },
  { name: 'auth.signup', method: 'POST', fn: 'lib_auth.signup', perm: 'public', agent: 'deny', effect: 'write', desc: 'Make a back-office account. On the restaurant computer it joins at once in the lowest role; through a shared link it joins at once unless the owner asked to approve such sign-ups, then it waits and the answer names the admins.', params: { name: S('Your name', { required: true }), email: S('Email', { required: true }), password: S('Password (8 or more characters)', { required: true, secret: true }) } },
  { name: 'auth.logout', method: 'POST', fn: 'lib_auth.logout', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Sign out (the page forgets its token).' },
  { name: 'auth.me', method: 'GET', fn: 'lib_auth.getMe', perm: 'signed', effect: 'read', desc: 'Who is calling: the member, role, levels, outlets, linked staff record, whether a PIN is set.' },
  { name: 'auth.refresh', method: 'POST', fn: 'lib_auth.refresh', perm: 'signed', agent: 'deny', effect: 'write', desc: 'A fresh session token.' },
  { name: 'auth.accept-invite', method: 'POST', fn: 'lib_auth.acceptInvite', perm: 'public', agent: 'deny', effect: 'write', desc: 'Join with the invite code an administrator gave: set a password and sign in.', params: { email: S('Email', { required: true }), code: S('Invite code, e.g. ABCDE-FGHJK', { required: true, secret: true }), password: S('New password (8 or more characters)', { required: true, secret: true }), name: S('Your name (optional change)') } },
  { name: 'auth.change-password', method: 'POST', fn: 'lib_auth.changePassword', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Change your password (signs out your other sessions).', params: { current: S('Current password', { required: true, secret: true }), next: S('New password', { required: true, secret: true }) } },
  { name: 'auth.update-profile', method: 'POST', fn: 'lib_auth.updateProfile', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Change your own name or screen preferences.', params: { name: S('Name'), prefs: S('JSON object of your preferences to merge: {language} (empty follows the outlet), e.g. {"language":"ms"}') } },
  { name: 'auth.recover', method: 'POST', fn: 'lib_auth.recover', perm: 'public', agent: 'deny', effect: 'write', desc: 'An owner who lost the password signs in with the recovery code, sets a new password (and optionally a new PIN) and gets a new recovery code.', params: { email: S('Owner email', { required: true }), recovery_code: S('Recovery code', { required: true, secret: true }), password: S('New password', { required: true, secret: true }), new_pin: S('New six-digit PIN (optional)', { secret: true }) } },

  /* the member approval PIN */
  { name: 'pin.status', method: 'GET', fn: 'lib_auth.pinStatus', perm: 'signed', agent: 'deny', effect: 'read', desc: 'Whether you have an approval PIN, when it was set, whether it is locked.' },
  { name: 'pin.verify', method: 'POST', fn: 'lib_auth.pinVerify', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Check your approval PIN before a step that needs it: ok true, or ok false with wrong_pin and attempts_left, pin_locked or pin_not_set. Wrong tries count.', params: { pin: S('Your six-digit PIN', { required: true, secret: true }) } },
  { name: 'pin.set', method: 'POST', fn: 'lib_auth.pinSet', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Set your first approval PIN (six digits), proving it is you with your password.', params: { password: S('Your password', { required: true, secret: true }), new_pin: S('Six digits', { required: true, secret: true }) } },
  { name: 'pin.change', method: 'POST', fn: 'lib_auth.pinChange', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Change your approval PIN.', params: { current_pin: S('Current PIN', { required: true, secret: true }), new_pin: S('New six digits', { required: true, secret: true }) } },
  { name: 'pin.reset', method: 'POST', fn: 'lib_auth.pinReset', perm: 'admin:edit', agent: 'deny', effect: 'confirm', desc: "Clear someone's approval PIN (they set a new one with their password). Needs your PIN.", params: { member: MEMBER } },
  { name: 'pin.recover', method: 'POST', fn: 'lib_auth.pinRecover', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Owner: set a new PIN with the recovery code (a new recovery code is shown once).', params: { recovery_code: S('Recovery code', { required: true, secret: true }), new_pin: S('New six digits', { required: true, secret: true }) } },
  { name: 'pin.recovery-new', method: 'POST', fn: 'lib_auth.recoveryNew', perm: 'signed', agent: 'deny', effect: 'confirm', desc: 'Owner: replace the recovery code (shown once). Needs your PIN.' },

  /* members */
  { name: 'members.list', method: 'GET', fn: 'lib_auth.listMembers', perm: 'admin:view', effect: 'read', desc: 'Back-office accounts with role, outlets, linked staff record, PIN set, how they joined, last seen; waiting sign-ups first.', params: Object.assign({ q: S('Name or email contains'), status: S('invited, waiting, active or disabled', { enum: ['invited', 'waiting', 'active', 'disabled'] }), role: S('Role code or id') }, PAGE) },
  { name: 'members.get', method: 'GET', fn: 'lib_auth.getMember', perm: 'admin:view', effect: 'read', desc: 'One member.', params: { member: MEMBER } },
  {
    name: 'members.invite',
    method: 'POST',
    fn: 'lib_auth.invite',
    perm: 'admin:edit',
    agent: 'deny',
    effect: 'confirm',
    desc: 'Invite a person to the back office: answers an invite code (valid 7 days) to hand them. Optionally limit them to some outlets and link their staff record. Needs your PIN.',
    params: { email: S('Email', { required: true }), name: S('Name', { required: true }), role: S('Role code, e.g. manager', { required: true }), outlets: S('JSON list of outlet ids (empty = all), e.g. ["<outlet id>"]'), staff: S('Staff record to link') },
  },
  { name: 'members.update', method: 'POST', fn: 'lib_auth.updateMember', perm: 'admin:edit', agent: 'deny', effect: 'confirm', desc: "Change a member's name, email, role, outlets or linked staff record. Needs your PIN.", params: { member: MEMBER, name: S('Name'), email: S('Email'), role: S('Role code or id'), outlets: S('JSON list of outlet ids (empty list = all), e.g. ["<outlet id>"]'), staff: S('Staff record to link (empty to unlink)') } },
  { name: 'members.approve', method: 'POST', fn: 'lib_auth.approveMember', perm: 'admin:edit', agent: 'deny', effect: 'write', desc: 'Let in a person who signed up through a shared link and waits.', params: { member: MEMBER } },
  { name: 'members.disable', method: 'POST', fn: 'lib_auth.disable', perm: 'admin:edit', agent: 'deny', effect: 'confirm', desc: 'Disable a member (signs them out everywhere). Needs your PIN.', params: { member: MEMBER } },
  { name: 'members.enable', method: 'POST', fn: 'lib_auth.enable', perm: 'admin:edit', agent: 'deny', effect: 'confirm', desc: 'Enable a disabled member. Needs your PIN.', params: { member: MEMBER } },
  { name: 'members.reset', method: 'POST', fn: 'lib_auth.resetMember', perm: 'admin:edit', agent: 'deny', effect: 'confirm', desc: 'A new invite code for a member (an expired invite or a forgotten password). Needs your PIN.', params: { member: MEMBER } },
  { name: 'members.signout', method: 'POST', fn: 'lib_auth.signoutEverywhere', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Sign a member (yourself by default) out of every session.', params: { member: S('Member id or email (default: you)') } },
  { name: 'members.delete', method: 'POST', fn: 'lib_auth.deleteMember', perm: 'admin:edit', agent: 'deny', effect: 'confirm', destructive: true, desc: 'Remove an invite that was never used, or a waiting sign-up (people who used the app are disabled instead). Needs your PIN.', params: { member: MEMBER } },

  /* settings */
  { name: 'settings.get', method: 'GET', fn: 'lib_settings.get', perm: 'signed', effect: 'read', desc: "Business settings: name, reporting currency, locale, service style, your AI agent's autonomy per kind, the automatic switches, the guards, sign-up approval, whether your AI agent sees pay, the public address." },
  {
    name: 'settings.update',
    method: 'POST',
    fn: 'lib_settings.update',
    perm: 'admin:full',
    agent: 'deny',
    effect: 'write',
    desc: 'Change business settings.',
    params: {
      business_name: S('Business name'),
      reporting_currency: S('Currency for reports across outlets'),
      default_locale: S('Language tag, e.g. en-MY'),
      service_style: S('counter, tables or both', { enum: ['counter', 'tables', 'both'] }),
      signup: S('open, or approval_shared (shared-link sign-ups wait for an admin)', { enum: ['open', 'approval_shared'] }),
      agent_sees_pay: B('Your AI agent may read staff pay'),
      public_base_url: S('The address guests open for public pages (empty = local network only)'),
      rate_limits: S('JSON {login_fails, lock_minutes, pin_fails, pin_lock_minutes}, e.g. {"login_fails":5,"lock_minutes":15,"pin_fails":5,"pin_lock_minutes":5}'),
    },
  },
  { name: 'settings.autonomy', method: 'POST', fn: 'lib_settings.autonomy', perm: 'admin:full', agent: 'deny', effect: 'write', desc: "Your AI agent's autonomy for one kind of change: propose (it waits in the Inbox) or auto (it runs when within the guards).", params: { kind: S('menu, stock, purchasing, team, guests, reach, channels, bookings or packs', { required: true, enum: ['menu', 'stock', 'purchasing', 'team', 'guests', 'reach', 'channels', 'bookings', 'packs'] }), mode: S('propose or auto', { required: true, enum: ['propose', 'auto'] }) } },
  { name: 'settings.automatic', method: 'POST', fn: 'lib_settings.automatic', perm: 'admin:full', agent: 'deny', effect: 'write', desc: 'Switch one automatic source on or off: an event that may ask your AI agent without a click (all off until the owner turns them on). agent.triggers lists them.', params: { key: S('The switch, from agent.triggers', { required: true }), on: B('On or off', { required: true }) } },
  {
    name: 'settings.guards',
    method: 'POST',
    fn: 'lib_settings.guardsOp',
    perm: 'admin:full',
    agent: 'deny',
    effect: 'write',
    desc: 'The limits automatic changes by your AI agent stay within; outside them a change waits in the Inbox.',
    params: {
      max_price_change_pct: N('Largest price change in percent'),
      min_margin_pct: S('Lowest margin in percent (empty for none)'),
      po_ceiling_minor: S('JSON {"<outlet id>": largest purchase order in minor units}, e.g. {"<outlet id>":150000}'),
      recovery_offer_cap_minor: S('Largest recovery offer in minor units (empty for none)'),
      campaign_budget_minor_month: S('Campaign budget a month in minor units (empty for none)'),
    },
  },

  /* activity, export, imports */
  { name: 'audit.list', method: 'GET', fn: 'lib_audit.list', perm: 'admin:view', effect: 'read', desc: 'The activity trail, newest first: who (member, staff on a device, a device, your AI agent, the app) did what to which record, with before and after, and for a manager approval who approved and why.', params: Object.assign({ outlet: S('Outlet id, name or code'), actor: S('member, staff, agent, device or system', { enum: ['member', 'staff', 'agent', 'device', 'system'] }), who: S('A member, staff or device id'), op: S('Operation name'), collection: S('Collection name'), record: S('Record id'), q: S('Summary contains'), from: S('From day'), to: S('To day') }, PAGE) },
  { name: 'audit.revert', method: 'POST', fn: 'lib_audit.revert', perm: 'signed', agent: 'deny', effect: 'write', desc: "Put back one of your AI agent's direct changes from Activity (only entries marked revertible).", params: { entry: S('Activity entry id', { required: true }) } },
  { name: 'data.export', method: 'GET', fn: 'lib_files.exportOp', perm: 'admin:full', agent: 'deny', effect: 'read', desc: 'Download one table as CSV: audit, staff, members, outlets, tax_rates or devices.', params: { what: S('audit, staff, members, outlets, tax_rates or devices', { required: true, enum: ['audit', 'staff', 'members', 'outlets', 'tax_rates', 'devices'] }) } },
  { name: 'imports.list', method: 'GET', fn: 'lib_files.importsList', perm: 'admin:view', effect: 'read', desc: 'CSV imports (checks and commits) with their reports.', params: { kind: S('A module import kind'), limit: N('Rows (default 30)') } },
];
