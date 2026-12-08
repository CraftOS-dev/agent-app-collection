/**
 * Team jobs for your AI agent (plain data; lib_agent.js and
 * tools/gen_triggers.mjs read it). One job per kind of work, fired with the
 * record's id by a person's click ("Draft with agent" on a week). Never by
 * a timer. The agent drafts shifts; it never publishes. app.guide --topic
 * {job} gives the recipe with the task steps lib_guide.js adds.
 */
module.exports = [
  {
    job: 'schedule_draft',
    first: { op: 'schedule.week', param: 'week' },
    param: 'week_id',
    collection: 'schedule_weeks',
    record: 'schedule week',
    label: 'week',
    outlet: 'outlet',
    cooldown: 30,
    title: 'Draft the schedule of a week',
    automatic: null,
    deliver: [{ op: 'schedule.draft-done', param: 'week' }],
    summary: 'lib_team_shifts.askResult',
    instruction:
      'Draft one week of shifts; never publish. schedule.week --week {week_id}: a summary (people, availability, time off, totals by day and role, warned shifts, labour strip); --shifts true lists shifts. schedule.copy --outlet {outlet} --week {week_id} copies the week before as drafts in one call; roster.add --outlet {outlet} --staff {id} --day YYYY-MM-DD --start HH:MM --end HH:MM adds one; roster.update-many --shifts \'[{"shift":"<id>","end":"18:30"}]\' changes many. Keep availability, time off, overtime and rest rules. Deliver: schedule.draft-done --week {week_id} --note "{hours, labour, what to check}".',
    recipe: [
      'Draft the schedule of one week (schedule_draft). The note says what the person wants (cover, budget, who is away).',
      '1) schedule.week --week {week_id} answers a summary: { week, days, status, people: [{ id, name, role, availability, time_off, paid_min, cost_minor }], totals: { shifts, open, hours_min, warned_shifts }, by_day: [{ day, shifts, open, hours_min, forecast_minor, cost_minor, pct_bp, status, busy_hours }], by_role: [{ role, shifts, open, hours_min }], warnings: ["<shift id> <day> <start>-<end> <name>: <rule broken>"], strip: { week, target, forecast_days_with_data, forecast_thin }, rules }. --shifts true answers the shifts [{ id, day, start, end, break_min, staff_name, role, warnings }]; narrow it with --day YYYY-MM-DD or --staff <id or name>. A thin forecast (forecast_thin true) is not a reason to cut hours: say so instead.',
      '2) labour.settings --outlet {outlet} answers the rules in force at the outlet: overtime thresholds, rest between shifts, breaks, minors.',
      '3) Fastest start: schedule.copy --outlet {outlet} --week {week_id} copies the week before as drafts (people on approved time off are skipped). Add one: roster.add --outlet {outlet} --staff {staff id} --day YYYY-MM-DD --start 10:00 --end 19:00 (no --staff: an open shift; --role cook for its role). Change many at once: roster.update-many --shifts \'[{"shift":"<id>","end":"18:30"},{"shift":"<id>","staff":"<staff id>"}]\'. Remove: roster.remove --shift {id}.',
      '4) schedule.week again (the summary is enough): fix each warning line on your drafts (its shift id is first) with roster.update-many or roster.remove; keep labour near the target where the forecast has data. Read the summary again only after a change.',
      '5) schedule.draft-done --week {week_id} --note "{shifts and hours, labour against target, open shifts, what to check}". A person publishes.',
    ],
  },
];
