/**
 * Catalog: staff with their device PINs, and roles.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const B = (desc, extra) => Object.assign({ type: 'boolean', desc: desc }, extra || {});
const STAFF = S('Staff id (or the exact name)', { required: true });
const FIELDS = {
  display_name: S('Short name for tiles and tickets'),
  role: S('Role code or id, e.g. server'),
  outlets: S('JSON list of outlet ids they work (empty = all), e.g. ["<outlet id>"]'),
  phone: S('Phone'),
  email: S('Email'),
  colour: N('Badge colour 1 to 12 (the owner badge on tables)'),
  starts: S('First day, YYYY-MM-DD'),
  notes: S('Notes'),
  training: B('Training mode (their sales never count)'),
  pay: S('JSON {type: hourly|salary, rate_minor (an hour, or a year for salary), currency} (team full access), e.g. {"type":"hourly","rate_minor":1500,"currency":"MYR"}'),
};
const ROLE_FIELDS = {
  name: S('Role name'),
  levels: S('JSON {module: none|view|edit|full} for service, register, kitchen, menu, bookings, guests, reach, channels, stock, safety, team, money, reports, admin, e.g. {"service":"edit","register":"edit","menu":"view"}'),
  devices: S('JSON list of device kinds the role may use: register, handheld, kitchen, expo, host, kiosk, board, display, e.g. ["register","handheld","kiosk"]'),
  limits: S('JSON {discount_pct_max, comp_minor_max, refund, void_after_fire, cash, approve, reopen, no_sale, price_override, deposit_waive}, e.g. {"discount_pct_max":10,"comp_minor_max":0,"refund":false}'),
  lands_on: S('The screen the role opens on, e.g. #/register'),
  rank: N('Rank 1 to 99 (sign-ups start in the lowest role)'),
  description: S('What the role does'),
};

module.exports = [
  { name: 'staff.list', method: 'GET', fn: 'lib_staff.list', perm: 'signed', effect: 'read', desc: 'Staff with role, outlets, whether their PIN is set or locked, badge colour and linked account; pay only for team full access (and your AI agent only when the owner allows it).', params: { outlet: S('Outlet id, name or code'), role: S('Role code or id'), active: S('true (default), false or all', { enum: ['true', 'false', 'all'] }) } },
  { name: 'staff.get', method: 'GET', fn: 'lib_staff.get', perm: 'signed', effect: 'read', desc: 'One staff member.', params: { staff: STAFF } },
  { name: 'staff.add', method: 'POST', fn: 'lib_staff.add', perm: 'admin:edit', agent: 'deny', effect: 'write', desc: 'Add a staff member. A PIN (4 to 6 digits, unique at their outlets) is set from --pin, or one is made and returned once as pin_once.', params: Object.assign({ name: S('Full name', { required: true }), pin: S('PIN, 4 to 6 digits (default: one is made)', { secret: true }) }, FIELDS, { role: S('Role code or id, e.g. server', { required: true }) }) },
  { name: 'staff.update', method: 'POST', fn: 'lib_staff.update', perm: 'admin:edit', agent: 'deny', effect: 'write', desc: 'Change a staff member.', params: Object.assign({ staff: STAFF, name: S('Full name') }, FIELDS) },
  { name: 'staff.photo', method: 'GET', fn: 'lib_staff.photoOp', perm: 'signed', device: true, effect: 'read', desc: "A staff member's photo (your AI agent gets its file path). Setting one is for people: Settings > Staff, the Team person sheet, or their own Me page.", params: { staff: STAFF } },
  { name: 'staff.set-photo', method: 'POST', fn: 'lib_staff.setPhotoOp', perm: 'signed', device: true, agent: 'deny', effect: 'write', files: ['photo'], desc: 'Set or remove the photo of a staff member (JPEG, PNG or WebP up to 5 MB): your own, or anyone with Team edit.', params: { staff: STAFF, remove: B('true removes the photo') } },
  { name: 'staff.set-pin', method: 'POST', fn: 'lib_staff.setPin', perm: 'admin:edit', agent: 'deny', effect: 'write', desc: 'Set a new PIN for a staff member (and clear a lock): from --pin, or a new one returned once as pin_once.', params: { staff: STAFF, pin: S('PIN, 4 to 6 digits (default: one is made)', { secret: true }) } },
  { name: 'staff.archive', method: 'POST', fn: 'lib_staff.archive', perm: 'admin:edit', agent: 'deny', effect: 'write', desc: 'Archive a staff member who left (signs them out of every device; history keeps their name).', params: { staff: STAFF } },
  { name: 'staff.restore', method: 'POST', fn: 'lib_staff.restore', perm: 'admin:edit', agent: 'deny', effect: 'write', desc: 'Bring back an archived staff member.', params: { staff: STAFF } },

  { name: 'roles.list', method: 'GET', fn: 'lib_auth.listRoles', perm: 'signed', effect: 'read', desc: 'Roles with their level per module, the device kinds they may use, their approval limits, the screen they open on, and how many members and staff have them.' },
  { name: 'roles.add', method: 'POST', fn: 'lib_auth.addRole', perm: 'admin:full', agent: 'deny', effect: 'confirm', desc: 'Add a role. Needs your PIN.', params: Object.assign({}, ROLE_FIELDS, { name: S('Role name', { required: true }), code: S('Code (lower case, default from the name)') }) },
  { name: 'roles.update', method: 'POST', fn: 'lib_auth.updateRole', perm: 'admin:full', agent: 'deny', effect: 'confirm', desc: 'Change a role (not Owner). Needs your PIN.', params: Object.assign({ role: S('Role code or id', { required: true }) }, ROLE_FIELDS) },
  { name: 'roles.delete', method: 'POST', fn: 'lib_auth.deleteRole', perm: 'admin:full', agent: 'deny', effect: 'confirm', destructive: true, desc: 'Delete a role nobody has (built-in roles stay). Needs your PIN.', params: { role: S('Role code or id', { required: true }) } },
];
