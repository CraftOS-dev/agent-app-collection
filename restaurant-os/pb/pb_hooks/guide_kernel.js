/**
 * app.guide section: the kernel (outlets and tax, staff and roles, devices,
 * manager approvals, settings, the Inbox, proposals, questions). Plain data.
 */
module.exports = {
  title: 'Outlets, staff, devices and the Inbox',
  rules: [
    'app.shell: who you are, the business and its setup checklist, the outlets and the current one, the modules that are on, Inbox counts, today (the trading day) and now. One read; call it first.',
    'Outlets: outlets.list, outlets.get --outlet {id} (address, currency, time zone, tax mode, tax rates in force, tenders, rounding, tips, service charge, receipt, kitchen thresholds, hours). Changing an outlet, its taxes or its tenders is for people (money and law).',
    'Tax: tax.classes (food, drink, alcohol, service, exempt and the country\'s own), tax.list --outlet {id} --day {day}: the rates in force that day and the upcoming ones. rate_bp is basis points; mode is all, dine_in, takeaway or delivery; rates stack in stack_order.',
    'Countries: countries.list and countries.get --code MY: the restaurant block (tax mode and rates, rounding, service charge and tipping norms, tenders, allergen list, receipt legends, fiscal regime, channels, languages). A value nobody verified is null with verified false: say so, never fill it in.',
    'Staff and roles: staff.list --outlet {id} (pay only when the owner allows it), staff.get --staff {id}, roles.list (levels per module, the device kinds a role may use, approval limits). Adding staff, PINs, roles, members and devices is for people.',
    'Devices: devices.list --outlet {id} shows each register, handheld and kitchen screen, whether it is online and who is switched in.',
    'Manager approvals happen at the till: an over-limit discount, a void after firing, a comp, a refund or a cash move needs a manager\'s PIN and a reason. You never approve; approve.reasons lists the reason codes.',
    'Settings: settings.get (autonomy per kind, automatic switches, guards, sign-up approval). Changing them is for the owner.',
    'Inbox: inbox.list --view for_you|agent|alerts|done. Your proposals: proposals.list, proposals.get; withdraw one that no longer applies with proposals.withdraw. A person accepts, dismisses or undoes.',
    'Questions: when a person asks you something (job question_asked), read it with questions.get and answer with questions.answer.',
    'Hand-over: inbox.route --op {op} --request "{what was asked, with the record, dates and amounts}" --record {id} puts it in the Inbox of the people who can do it; the same hand-over is not repeated while it is unread.',
    'Activity: audit.list --outlet --actor member|staff|agent|device|system --op --from --to. Your direct changes that can be put back show revertible true.',
    'Holidays: holidays.list --outlet {id} --from --to (public holidays of the outlet\'s country and region).',
  ],
  events: [
    'outlet.created { outlet, country, region }',
    'outlet.currency { outlet, from, to } (answer { block: "reason" } to refuse the change)',
    'staff.changed { staff, change: added|updated|pin|archived|restored } or { role, change: role }',
    'device.paired { device, outlet, kind }',
  ],
};
