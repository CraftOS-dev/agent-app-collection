/**
 * Rule pack subscriptions (lib_events.js reads this file). Packs listen to
 * no other module's events: the register asks lib_packs.serviceBlock when it
 * prices a check, and screens read an outlet's rules when they open.
 *
 * Emitted by packs (no subscriber yet):
 *   pack.activated { pack, code, version, retired }
 *   pack.applied   { outlet, pack, code, version, from, apply }
 *   pack.undone    { outlet, apply, code }
 *
 * No setup step: the rules are applied from Settings, Outlets, Rules.
 */
module.exports = { on: {}, setup: [] };
