/**
 * Menu housekeeping (plain code, never a trigger): every minute, items and
 * options whose 86 reached its return time come back on sale.
 */
module.exports = [{ name: 'menu_86_return', schedule: '* * * * *', fn: 'lib_menu_86.returnDue' }];
