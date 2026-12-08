/**
 * Catalog: target groups (an outreach's audience as several groups).
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const GROUP = S('The group (its id)', { required: true });
const CRITERIA = S('JSON object, every key optional: roles, seniority (owner, c_level, vp, director, manager, staff), departments, industries, company_size {min,max}, locations, languages, include_keywords, exclude_keywords, exclude_companies, signals (hiring, funding, new_office, product_launch, leadership_change, tech_change, none), lawful_basis [{market,note}]');
const COLORS = ['blue', 'green', 'amber', 'violet', 'rose', 'teal', 'orange', 'slate'];

module.exports = [
  { name: 'groups.list', method: 'GET', fn: 'lib_groups.list', effect: 'read', desc: "An outreach's target groups (suggested ones last), each with its criteria, angle, target, status and figures (people, contacted, replied, interested, meetings, reply_rate), and the figures of Ungrouped.", params: { outreach: S('The outreach (id or name)', { required: true }), status: S('Only this status', { enum: ['active', 'paused', 'suggested'] }) } },
  { name: 'groups.get', method: 'GET', fn: 'lib_groups.get', effect: 'read', desc: 'One group: its criteria (also in plain words), angle, target, figures, people per stage and its find_people ask.', params: { group: GROUP } },
  { name: 'groups.create', method: 'POST', fn: 'lib_groups.create', effect: 'write', desc: 'A new group in an outreach: a name, criteria, the message angle (what this group cares about) and a target count.', params: { outreach: S('The outreach (id or name)', { required: true }), name: S('A short name', { required: true }), criteria: CRITERIA, angle: S('What this group cares about and what to emphasise'), target: N('How many people to reach in this group'), color: S('Its color', { enum: COLORS }) } },
  { name: 'groups.update', method: 'POST', fn: 'lib_groups.update', effect: 'write', desc: "Change a group's name, criteria (replaced whole), angle, target, color or order.", params: { group: GROUP, name: S('A short name'), criteria: CRITERIA, angle: S('What this group cares about and what to emphasise'), target: N('How many people to reach in this group'), color: S('Its color', { enum: COLORS }), order: N('Its place in the list') } },
  { name: 'groups.pause', method: 'POST', fn: 'lib_groups.pause', effect: 'write', desc: 'Pause a group: its queued people wait for research and its emails hold (answers to replies still go) until it is resumed.', params: { group: GROUP } },
  { name: 'groups.resume', method: 'POST', fn: 'lib_groups.resume', effect: 'write', desc: 'Resume a paused group.', params: { group: GROUP } },
  { name: 'groups.duplicate', method: 'POST', fn: 'lib_groups.duplicate', effect: 'write', desc: 'Copy a group (criteria, angle, target, color) without its people.', params: { group: GROUP, name: S('The name of the copy (default: the name with "(copy)")') } },
  { name: 'groups.delete', method: 'POST', fn: 'lib_groups.remove', agent: 'deny', where: 'the outreach page, Target groups, Delete', effect: 'write', destructive: true, desc: 'Delete an empty group (move or remove its people first).', params: { group: GROUP } },
  { name: 'groups.accept', method: 'POST', fn: 'lib_groups.accept', agent: 'deny', where: 'the outreach page, Target groups, Accept', effect: 'write', desc: 'Accept a group your AI agent suggested: it becomes active.', params: { group: GROUP } },
  { name: 'groups.dismiss', method: 'POST', fn: 'lib_groups.dismiss', agent: 'deny', where: 'the outreach page, Target groups, Dismiss', effect: 'write', desc: 'Dismiss a group your AI agent suggested: it goes away.', params: { group: GROUP } },
];
