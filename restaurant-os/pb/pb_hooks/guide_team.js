/**
 * app.guide section: the team (schedule, time clock, timesheets, tips,
 * labour). Plain data.
 */
module.exports = {
  title: 'Team: schedule, time clock, timesheets, tips and labour',
  rules: [
    'schedule.week --outlet {id} --week {any day} (or --week {week id}): one read with people by role (availability, time off, minor), shifts with rule warnings (overtime, max_week, long_day, clopening, break, notice, minor, unavailable, time_off, overlap), open shifts (no staff), the labour strip (forecast sales by day and hour, hours, cost, labour % or SPLH against the target) and what changed since publishing.',
    'Shifts: schedule.copy --outlet --week (last week as drafts in one call), roster.add --outlet --staff --day --start --end (no --staff: an open shift; the break defaults to the rules), roster.update, roster.update-many --shifts \'[{"shift":"<id>","end":"18:30"}]\' (drafts, all or none), roster.remove. A thin forecast (strip.forecast_thin, forecast_days_with_data) is flagged, not graded. Your shifts are drafts; you change drafts only. A person publishes (schedule.publish); only people whose shifts changed are told.',
    'When asked (schedule_draft) draft the week and finish with schedule.draft-done --week {week id} --note. schedule.copy copies another week as drafts. schedule.forecast-set sets the expected sales of a day.',
    'Labour rules come from the outlet country pack and jurisdiction (labour.settings): verified or not, with sources; the owner overrides them. Warnings never stop a person unless the owner set them to block publishing.',
    'Time clock: people clock themselves (a time clock device with their PIN, or their phone; outside the geofence is flagged, never refused). clock.board shows who is on and late; clock.punches a person by day. You never punch or edit punches.',
    'Timesheets: timesheets.period --outlet --from --to (exceptions first: missed_out, no_show, late, early_out, no_break, unscheduled, flagged, edited, overtime). People approve and export payroll (timesheets.approve, timesheets.export).',
    'Tips: tips.pools, tips.preview --pool --from --to (the arithmetic: a role nobody worked in drops out and the percents left share in proportion), tips.run makes a draft. Pool changes from you are proposals (tips.pool-save). People approve and export runs.',
    'Requests: time-off.list, swaps.list (with the warnings the new person would have), availability.list. People ask, accept, approve and decline.',
    'Figures: labour.today (Home), labour.report --from --to (sales, scheduled and worked hours, cost, labour %, SPLH, overtime by day), labour.cost. Staff pay rates show only when the owner allows it.',
  ],
  events: ['staff.clocked { punch, staff, outlet, kind }', 'schedule.published { week, outlet, day, version, staff }'],
};
