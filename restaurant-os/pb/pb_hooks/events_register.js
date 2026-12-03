/**
 * Register subscriptions (BUILD_SPEC 3.4). The register emits:
 *
 *   check.opened   { check }
 *   check.fired    { check, lines }        lines carry station, course, seat, allergens, fire_at (fire by prep time)
 *   check.voided   { check, lines, whole } a sent line voided (whole false) or the whole check (whole true)
 *   check.moved    { check, from_table, from_label, from_mode }   the check now sits at check.table (counter and takeaway become dine_in)
 *   check.transferred { check, kind: 'staff', from_staff, from_staff_name }   a new owner (check.staff, check.staff_name)
 *                  { check, kind: 'lines', to_check, lines }       line ids moved to the open check to_check
 *   check.merged   { check, from }         the checks in from (summaries, status merged) joined check
 *   check.split    { check, by: 'seat'|'item'|'even', parts, checks }   checks: the new checks (none for even)
 *   check.allergy  { check, lines }        a guest allergy (line.allergy { codes, note }) marked on lines already sent
 *   check.reopened { check, sale }         a paid check opened again (its sale is reversed)
 *   check.closed   { check, sale }
 *   sale.refunded  { sale, refund }
 *   register.closed { shift }
 *   day.closed     { outlet, day, record }
 *
 * It answers outlet.currency: an outlet with sales or open checks keeps its currency.
 */
module.exports = {
  on: {
    'outlet.currency': 'lib_days.blockCurrency',
  },
  setup: [],
};
