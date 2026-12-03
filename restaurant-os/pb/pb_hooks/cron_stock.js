/**
 * Stock housekeeping (plain code, never a trigger): every night the value
 * kept on each stock level follows the item's current cost (a receipt at
 * one outlet moves the shared moving-average cost of the others).
 */
module.exports = [{ name: 'stock_revalue_levels', schedule: '17 3 * * *', fn: 'lib_stock.revalueLevels' }];
