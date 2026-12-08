/**
 * Catalog: the waitlist of today. Quotes are suggested by plain code from the
 * tables and turn times; the table-ready text goes at once. Your AI agent
 * reads the list and may add a caller to it; seating and texts are for people.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const B = (desc, extra) => Object.assign({ type: 'boolean', desc: desc }, extra || {});
const OUTLET = S('Outlet id, name or code (default: yours)');
const ENTRY = S('Waitlist entry id', { required: true });

module.exports = [
  {
    name: 'waitlist.list',
    method: 'GET',
    fn: 'lib_bookings_wait.listOp',
    perm: 'bookings:view',
    device: true,
    effect: 'read',
    desc: 'Parties waiting today in order, with quote, quoted at, status (waiting, notified) and table; all true adds seated and gone.',
    params: { outlet: OUTLET, day: S('Day YYYY-MM-DD (default today)'), all: B('Include seated and gone') },
  },
  {
    name: 'waitlist.quote',
    method: 'GET',
    fn: 'lib_bookings_wait.quoteOp',
    perm: 'bookings:view',
    device: true,
    effect: 'read',
    desc: 'The suggested wait for a party now: minutes, ready (a table free now), the table, parties ahead.',
    params: { outlet: OUTLET, party: N('Guests', { required: true }), entry: S('A waiting entry (to re-quote it)') },
  },
  {
    name: 'waitlist.add',
    method: 'POST',
    fn: 'lib_bookings_wait.addOp',
    perm: 'bookings:edit|service:edit',
    device: true,
    undo: 'lib_bookings_wait.unadd',
    effect: 'write',
    desc: 'Add a party to the waitlist with a quote (default the suggested one); with a phone they get a text with their place in line.',
    params: { outlet: OUTLET, name: S('Name', { required: true }), party: N('Guests', { required: true }), phone: S('Phone'), quote_min: N('Quoted minutes'), note: S('Note') },
  },
  {
    name: 'waitlist.update',
    method: 'POST',
    fn: 'lib_bookings_wait.updateOp',
    perm: 'bookings:edit|service:edit',
    device: true,
    agent: 'deny',
    effect: 'write',
    desc: 'Change a waiting party: a new quote (its timer starts again), party, name, phone, note.',
    params: { entry: ENTRY, quote_min: N('Quoted minutes'), party: N('Guests'), name: S('Name'), phone: S('Phone'), note: S('Note') },
  },
  {
    name: 'waitlist.notify',
    method: 'POST',
    fn: 'lib_bookings_wait.notifyOp',
    perm: 'bookings:edit|service:edit',
    device: true,
    agent: 'deny',
    effect: 'write',
    desc: 'Table ready: the party gets its text now.',
    params: { entry: ENTRY, table: S('The table kept for them') },
  },
  {
    name: 'waitlist.seat',
    method: 'POST',
    fn: 'lib_bookings_wait.seatOp',
    perm: 'bookings:edit|service:edit',
    device: true,
    agent: 'deny',
    effect: 'write',
    desc: 'Seat a waiting party at tables (opens the check); the wait is kept against the quote.',
    params: { entry: ENTRY, tables: S('JSON list of table ids, e.g. ["<table id>"]'), table: S('One table id') },
  },
  {
    name: 'waitlist.remove',
    method: 'POST',
    fn: 'lib_bookings_wait.removeOp',
    perm: 'bookings:edit|service:edit',
    device: true,
    agent: 'deny',
    effect: 'write',
    desc: 'Take a party off the list: left (walked away) or cancelled.',
    params: { entry: ENTRY, status: S('left (default) or cancelled', { enum: ['left', 'cancelled'] }) },
  },
];
