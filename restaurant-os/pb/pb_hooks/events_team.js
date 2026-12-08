/**
 * Team subscriptions (BUILD_SPEC 3.4):
 *   staff.changed  a person archived: their shifts from today on become open shifts
 *                  (published ones show as changed until the week is published again)
 * Team emits: staff.clocked { punch, staff, outlet, kind } (clock.punch) and
 * schedule.published { week, outlet, day, version, staff } (schedule.publish, staff = the people told).
 * No setup step.
 */
module.exports = {
  on: { 'staff.changed': 'lib_team_people.onStaffChanged' },
  setup: [],
};
