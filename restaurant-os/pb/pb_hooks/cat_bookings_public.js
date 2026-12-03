/**
 * Catalog: the public booking and waitlist pages, for guests without a
 * sign-in. Reached by the outlet's public address (slug) and the guest's own
 * token; rate-limited per address. Your AI agent books through bookings.*.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const B = (desc, extra) => Object.assign({ type: 'boolean', desc: desc }, extra || {});
const SLUG = S('Public page address of the outlet', { required: true });
const TOKEN = S('The booking token', { required: true });
const WTOKEN = S('The waitlist token', { required: true });

module.exports = [
  { name: 'book.page', agent: 'deny', method: 'GET', fn: 'lib_bookings_public.pageOp', perm: 'public', device: true, effect: 'read', desc: 'The booking page of an outlet.', params: { slug: SLUG } },
  {
    name: 'book.create',
    agent: 'deny',
    method: 'POST',
    fn: 'lib_bookings_public.createOp',
    perm: 'public',
    device: true,
    effect: 'write',
    desc: 'A guest books online.',
    params: { slug: SLUG, day: S('Day', { required: true }), time: S('Time', { required: true }), party: N('Guests', { required: true }), name: S('Name', { required: true }), phone: S('Phone'), email: S('Email'), note: S('Note'), occasion: S('Occasion', { enum: ['birthday', 'anniversary', 'date', 'business', 'celebration'] }), allergies: S('Allergies'), keep_allergies: B('Keep my allergies on file for my next visit'), marketing: B('Offers by message') },
  },
  { name: 'book.get', agent: 'deny', method: 'GET', fn: 'lib_bookings_public.getOp', perm: 'public', device: true, effect: 'read', desc: 'A guest reads their booking.', params: { token: TOKEN } },
  { name: 'book.change', agent: 'deny', method: 'POST', fn: 'lib_bookings_public.changeOp', perm: 'public', device: true, effect: 'write', desc: 'A guest changes their booking.', params: { token: TOKEN, day: S('Day'), time: S('Time'), party: N('Guests') } },
  { name: 'book.cancel', agent: 'deny', method: 'POST', fn: 'lib_bookings_public.cancelOp', perm: 'public', device: true, effect: 'write', desc: 'A guest cancels their booking.', params: { token: TOKEN } },
  { name: 'book.confirm', agent: 'deny', method: 'POST', fn: 'lib_bookings_public.confirmOp', perm: 'public', device: true, effect: 'write', desc: 'A guest confirms their booking.', params: { token: TOKEN } },
  { name: 'wait.page', agent: 'deny', method: 'GET', fn: 'lib_bookings_public.waitPageOp', perm: 'public', device: true, effect: 'read', desc: 'The waitlist page of an outlet.', params: { slug: SLUG } },
  { name: 'wait.join', agent: 'deny', method: 'POST', fn: 'lib_bookings_public.waitJoinOp', perm: 'public', device: true, effect: 'write', desc: 'A guest joins the waitlist.', params: { slug: SLUG, name: S('Name', { required: true }), phone: S('Phone', { required: true }), party: N('Guests', { required: true }), note: S('Note') } },
  { name: 'wait.status', agent: 'deny', method: 'GET', fn: 'lib_bookings_public.waitStatusOp', perm: 'public', device: true, effect: 'read', desc: 'A guest sees their place in line.', params: { token: WTOKEN } },
  { name: 'wait.leave', agent: 'deny', method: 'POST', fn: 'lib_bookings_public.waitLeaveOp', perm: 'public', device: true, effect: 'write', desc: 'A guest leaves the waitlist.', params: { token: WTOKEN } },
];
