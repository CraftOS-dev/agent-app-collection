/**
 * Kitchen subscriptions (lib_events.js reads this file).
 *
 *   check.fired        one ticket per station of the fire (lib_kitchen.onFire)
 *   check.voided       the voided lines' kitchen items show VOID (lib_kitchen.onVoided)
 *   check.moved        the tickets show the new table and order type (lib_kitchen.onMoved)
 *   check.transferred  the tickets show the new server (lib_kitchen.onTransferred)
 *   check.merged       the merged checks' tickets and order join the check (lib_kitchen.onMerged)
 *   check.allergy      an allergy marked after sending reaches the items (lib_kitchen.onAllergy)
 *
 * The kitchen emits (lib_kitchen.js, inside the action's transaction):
 *   kitchen.ready { check, station, lines }   lines of a check just went ready
 *   order.ready { check }                     the whole order is ready (the last
 *                                             station bumped, or the expo's Ready)
 * Other modules subscribe to those, read kitchen.check or call
 * lib_kitchen.readyOf(app, checkId).
 */
module.exports = {
  on: {
    'check.fired': 'lib_kitchen.onFire',
    'check.voided': 'lib_kitchen.onVoided',
    'check.moved': 'lib_kitchen.onMoved',
    'check.transferred': 'lib_kitchen.onTransferred',
    'check.merged': 'lib_kitchen.onMerged',
    'check.allergy': 'lib_kitchen.onAllergy',
  },
  setup: [],
};
