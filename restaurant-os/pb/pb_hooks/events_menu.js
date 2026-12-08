/**
 * Menu subscriptions and setup step (lib_events.js reads this file).
 *
 *   outlet.created  a new outlet gets a Kitchen and a Bar station
 *   day.closed      the end-of-day 86s of that outlet come back
 *
 * Emitted by the menu: item.86 { item, option, outlet, until, reason } and
 * item.back { item, option, outlet, how: time | person | day_close }.
 *
 * Setup checklist: the menu step is done when the outlet has at least one
 * item on sale.
 */
module.exports = {
  on: {
    'outlet.created': 'lib_menu_setup.onOutlet',
    'day.closed': 'lib_menu_86.onDayClosed',
  },
  setup: [{ key: 'menu', label: 'Menu', to: '#/menu', done: 'lib_menu.setupDone' }],
};
