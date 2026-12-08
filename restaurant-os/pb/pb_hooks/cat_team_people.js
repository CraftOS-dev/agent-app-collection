/**
 * Catalog: the person's own team view, availability, work terms, time off
 * and swaps (give away, swap, pick up an open shift) with a manager's
 * approval.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const B = (desc, extra) => Object.assign({ type: 'boolean', desc: desc }, extra || {});
const OUTLET = S('Outlet id, name or code');
const STAFF = S('Staff id (Team editors; default yourself)');

module.exports = [
  {
    name: 'team.me',
    method: 'GET',
    fn: 'lib_team_people.meOp',
    perm: 'signed',
    device: true,
    effect: 'read',
    desc: 'Your shifts for three weeks, open shifts you could take, offers from colleagues, your requests, availability, time off, tips and where you stand on the clock.',
    params: { outlet: OUTLET },
  },
  { name: 'team.notices-seen', method: 'POST', fn: 'lib_team_people.noticesSeen', perm: 'signed', device: true, agent: 'deny', effect: 'write', desc: 'Mark your schedule notices seen (all, or a list).', params: { notices: S('JSON list of notice ids (default all), e.g. ["<notice id>"]') } },
  {
    name: 'team.terms-save',
    method: 'POST',
    fn: 'lib_team_people.termsSave',
    perm: 'team:edit',
    agent: 'deny',
    effect: 'write',
    desc: 'Work terms of a person: birth date (for the minor rules), employment, contract minutes a week, overtime exemption.',
    params: { staff: S('Staff id', { required: true }), birth_day: S('YYYY-MM-DD'), employment: S('full_time, part_time or casual', { enum: ['full_time', 'part_time', 'casual'] }), contract_week_min: N('Contract minutes a week'), ot_exempt: B('Exempt from overtime'), note: S('A note') },
  },
  { name: 'availability.get', method: 'GET', fn: 'lib_team_people.availabilityGet', perm: 'signed', device: true, effect: 'read', desc: 'Weekly availability of a person (null weekly: any time) and their work terms.', params: { staff: STAFF } },
  { name: 'availability.list', method: 'GET', fn: 'lib_team_people.availabilityList', perm: 'team:view', effect: 'read', desc: 'Weekly availability of everyone at the outlet.', params: { outlet: OUTLET } },
  {
    name: 'availability.save',
    method: 'POST',
    fn: 'lib_team_people.availabilitySave',
    perm: 'signed',
    device: true,
    agent: 'deny',
    effect: 'write',
    desc: 'Save weekly availability: weekly is {"1":[{"from":"09:00","to":"17:00"}],"7":[]}, keys 1 Monday to 7 Sunday, an empty list a day off, a missing day any time.',
    params: { staff: STAFF, weekly: S('JSON object of windows by weekday, keys 1 (Monday) to 7, each a list of {from: "HH:MM", to: "HH:MM"} (an empty list is a day off), e.g. {"1":[{"from":"10:00","to":"18:00"}],"7":[]}'), notes: S('A note') },
  },
  {
    name: 'time-off.list',
    method: 'GET',
    fn: 'lib_team_people.offList',
    perm: 'team:view',
    effect: 'read',
    desc: 'Time off requests of the people of the outlet, waiting ones first.',
    params: { outlet: OUTLET, status: S('requested, approved, declined, cancelled or all', { enum: ['requested', 'approved', 'declined', 'cancelled', 'all'] }), from: S('Requests ending on or after this day') },
  },
  {
    name: 'time-off.request',
    method: 'POST',
    fn: 'lib_team_people.offRequest',
    perm: 'signed',
    device: true,
    agent: 'deny',
    effect: 'write',
    desc: 'Ask for time off (managers are told).',
    params: { staff: STAFF, from: S('First day YYYY-MM-DD', { required: true }), to: S('Last day (default from)'), part: S('full, am or pm', { enum: ['full', 'am', 'pm'] }), kind: S('holiday, sick, personal or other', { enum: ['holiday', 'sick', 'personal', 'other'] }), note: S('A note') },
  },
  { name: 'time-off.approve', method: 'POST', fn: 'lib_team_people.offApprove', perm: 'team:edit', agent: 'deny', effect: 'write', desc: 'Approve a time off request (the person is told).', params: { request: S('Request id', { required: true }), note: S('A note') } },
  { name: 'time-off.decline', method: 'POST', fn: 'lib_team_people.offDecline', perm: 'team:edit', agent: 'deny', effect: 'write', desc: 'Decline a time off request (the person is told).', params: { request: S('Request id', { required: true }), note: S('A note') } },
  { name: 'time-off.cancel', method: 'POST', fn: 'lib_team_people.offCancel', perm: 'signed', device: true, agent: 'deny', effect: 'write', desc: 'Withdraw a time off request (yours, or anyone for Team editors).', params: { request: S('Request id', { required: true }) } },
  {
    name: 'swaps.list',
    method: 'GET',
    fn: 'lib_team_people.swapList',
    perm: 'team:view',
    effect: 'read',
    desc: 'Swap, give-away and pick-up requests; those waiting for a manager carry the rule warnings the new person would have.',
    params: { outlet: OUTLET, open: B('Only open requests (default true)') },
  },
  {
    name: 'swaps.ask',
    method: 'POST',
    fn: 'lib_team_people.swapAsk',
    perm: 'signed',
    device: true,
    agent: 'deny',
    effect: 'write',
    desc: 'Give away your published shift (to a colleague or anyone), swap it for a shift of a colleague, or pick up an open shift.',
    params: { kind: S('swap, give_away or pick_up', { required: true, enum: ['swap', 'give_away', 'pick_up'] }), shift: S('Shift id', { required: true }), to_staff: S('The colleague (swap; optional for give_away)'), other_shift: S('Their shift (swap)'), note: S('A note') },
  },
  { name: 'swaps.accept', method: 'POST', fn: 'lib_team_people.swapAccept', perm: 'signed', device: true, agent: 'deny', effect: 'write', desc: 'Take a shift offered to you or to anyone; a manager then approves.', params: { swap: S('Request id', { required: true }) } },
  { name: 'swaps.approve', method: 'POST', fn: 'lib_team_people.swapApprove', perm: 'team:edit', agent: 'deny', effect: 'write', desc: 'Approve a request: the shifts change at once and both people are told.', params: { swap: S('Request id', { required: true }) } },
  { name: 'swaps.decline', method: 'POST', fn: 'lib_team_people.swapDecline', perm: 'team:edit', agent: 'deny', effect: 'write', desc: 'Decline a request (the asker is told).', params: { swap: S('Request id', { required: true }) } },
  { name: 'swaps.cancel', method: 'POST', fn: 'lib_team_people.swapCancel', perm: 'signed', device: true, agent: 'deny', effect: 'write', desc: 'Withdraw your request.', params: { swap: S('Request id', { required: true }) } },
];
