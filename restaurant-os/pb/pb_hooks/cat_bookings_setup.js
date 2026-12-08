/**
 * Catalog: what shapes the booking book. Shifts (days, first and last
 * seating, slot, pacing per slot, turn times by party size, online maximum),
 * blocks on a day, and the booking settings (policies and the public pages).
 * Your AI agent reads them; changing them is for owners and managers.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const B = (desc, extra) => Object.assign({ type: 'boolean', desc: desc }, extra || {});
const OUTLET = S('Outlet id, name or code (default: yours)');
const SHIFT = S('Shift id', { required: true });
const FIELDS = {
  name: S('Name, e.g. Dinner'),
  days: S('JSON list of weekdays, 1 Monday to 7 Sunday, e.g. [2,3,4,5,6]'),
  from: S('First seating HH:MM'),
  to: S('Last seating HH:MM'),
  slot_min: N('Slot minutes: 15, 30 or 60'),
  pacing: S('JSON {"default_covers":10,"per_slot":{"19:30":14}} (covers starting per slot; null: no cap)'),
  turn: S('JSON minutes a table is held by party size, e.g. {"1-2":75,"3-4":90,"5-6":120,"7+":150}'),
  max_party: N('Largest party booked online (0: any)'),
  online: B('Open to online and agent bookings'),
  active: B('In use'),
};

module.exports = [
  {
    name: 'booking-shifts.list',
    method: 'GET',
    fn: 'lib_bookings_setup.listOp',
    perm: 'bookings:view',
    device: true,
    effect: 'read',
    desc: 'The booking shifts of an outlet with their pacing and turn times, and the turn times measured over 60 days.',
    params: { outlet: OUTLET },
  },
  {
    name: 'booking-shifts.defaults',
    method: 'POST',
    fn: 'lib_bookings_setup.defaultsOp',
    perm: 'bookings:full',
    agent: 'deny',
    effect: 'write',
    desc: 'Start an outlet with Lunch and Dinner (every day, 15-minute slots, 10 covers a slot).',
    params: { outlet: OUTLET },
  },
  {
    name: 'booking-shifts.add',
    method: 'POST',
    fn: 'lib_bookings_setup.addOp',
    perm: 'bookings:full',
    agent: 'deny',
    effect: 'write',
    desc: 'Add a booking shift.',
    params: Object.assign({ outlet: OUTLET }, FIELDS, { name: S('Name, e.g. Dinner', { required: true }), from: S('First seating HH:MM', { required: true }), to: S('Last seating HH:MM', { required: true }) }),
  },
  {
    name: 'booking-shifts.update',
    method: 'POST',
    fn: 'lib_bookings_setup.updateOp',
    perm: 'bookings:full',
    agent: 'deny',
    effect: 'write',
    desc: 'Change a booking shift.',
    params: Object.assign({ shift: SHIFT }, FIELDS),
  },
  {
    name: 'booking-shifts.delete',
    method: 'POST',
    fn: 'lib_bookings_setup.deleteOp',
    perm: 'bookings:full',
    agent: 'deny',
    destructive: true,
    effect: 'write',
    desc: 'Delete a booking shift with no bookings to come.',
    params: { shift: SHIFT },
  },
  {
    name: 'booking-shifts.blocks',
    method: 'GET',
    fn: 'lib_bookings_setup.blocksOp',
    perm: 'bookings:view',
    device: true,
    effect: 'read',
    desc: 'Blocks from a day (default today, 60 days): closed hours or tables held.',
    params: { outlet: OUTLET, from: S('Day YYYY-MM-DD'), to: S('Day YYYY-MM-DD') },
  },
  {
    name: 'booking-shifts.block',
    method: 'POST',
    fn: 'lib_bookings_setup.blockOp',
    perm: 'bookings:full',
    agent: 'deny',
    effect: 'write',
    desc: 'Block bookings on a day from a time to a time: some tables, or all.',
    params: { outlet: OUTLET, day: S('Day YYYY-MM-DD', { required: true }), from: S('From HH:MM (default 00:00)'), to: S('To HH:MM (default 23:59)'), tables: S('JSON list of table ids (none: the whole outlet), e.g. ["<table id>","<table id>"]'), reason: S('Why, e.g. private event') },
  },
  {
    name: 'booking-shifts.unblock',
    method: 'POST',
    fn: 'lib_bookings_setup.unblockOp',
    perm: 'bookings:full',
    agent: 'deny',
    effect: 'write',
    desc: 'Remove a block.',
    params: { block: S('Block id', { required: true }) },
  },
  {
    name: 'booking-settings.get',
    method: 'GET',
    fn: 'lib_bookings_setup.settingsGetOp',
    perm: 'bookings:view',
    device: true,
    effect: 'read',
    desc: 'Booking policies (late and no-show minutes, reminder hours, channels, cancel window, deposit, slow-shift threshold) and the public pages (on, lead time, days ahead, note, remote waitlist, links).',
    params: { outlet: OUTLET },
  },
  {
    name: 'booking-settings.save',
    method: 'POST',
    fn: 'lib_bookings_setup.settingsSaveOp',
    perm: 'bookings:full',
    agent: 'deny',
    effect: 'write',
    desc: 'Change booking policies or the public pages (the keys given).',
    params: { outlet: OUTLET, policies: S('JSON of the policy keys to change: {late_after_min, no_show_after_min, reminder_hours: [hours before], channels: [whatsapp|sms|email in order], cancel_hours}, e.g. {"late_after_min":15,"reminder_hours":[24,2],"channels":["whatsapp","sms"]}'), public: S('JSON {"on","lead_min","days_ahead","note","waitlist"}') },
  },
];
