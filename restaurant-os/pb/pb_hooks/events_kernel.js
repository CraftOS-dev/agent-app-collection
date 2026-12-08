/**
 * Kernel subscriptions (BUILD_SPEC 3.4). The kernel subscribes to nothing;
 * it emits these events, which modules subscribe to in their own
 * events_<module>.js:
 *
 *   outlet.created   { outlet, country, region }        (setup and outlets.add)
 *   outlet.currency  { outlet, from, to }               (outlets.update; answer { block: 'reason' } to refuse)
 *   staff.changed    { staff, change: 'added' | 'updated' | 'pin' | 'archived' | 'restored' }
 *                    or { role, change: 'role' }        (roles.update)
 *   device.paired    { device, outlet, kind }           (devices.pair, devices.pair-here)
 *
 * Modules add setup checklist steps here too:
 *   setup: [{ key: 'menu', label: 'Menu', to: '#/menu', done: 'lib_menu.setupDone' }]
 */
module.exports = {
  on: {},
  setup: [],
};
