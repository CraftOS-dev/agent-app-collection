/**
 * Food safety subscriptions (lib_events.js reads this file). Safety listens
 * to no other module's events: it reads recipes, stock items and menu items
 * when it needs them (the allergen matrix, labels, the HACCP context).
 *
 * Emitted by safety: none. Missed checklists and certificate expiry are
 * found by plain code (cron_safety.js), which tells the administrators.
 *
 * No setup step: food safety is set up from its own Today screen.
 */
module.exports = { on: {}, setup: [] };
