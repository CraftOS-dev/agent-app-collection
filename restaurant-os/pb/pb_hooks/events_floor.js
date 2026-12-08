/**
 * Service subscriptions (BUILD_SPEC 3.4):
 *   outlet.created  a new outlet gets its first area ("Main", no tables) and its floor settings
 *   check.opened    the table is no longer dirty or blocked (a party sat down)
 *   check.closed    the table goes dirty when the outlet marks tables dirty after payment (on by default)
 * Setup step "Floor": done once the outlet has a table (always done for counter-only businesses).
 */
module.exports = {
  on: {
    'outlet.created': 'lib_floor.onOutlet',
    'check.opened': 'lib_floor.onCheckOpened',
    'check.closed': 'lib_floor.onCheckClosed',
  },
  setup: [{ key: 'floor', label: 'Floor', to: '#/service/edit', done: 'lib_floor.setupDone' }],
};
