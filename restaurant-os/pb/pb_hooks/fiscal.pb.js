/// <reference path="../pb_data/types.d.ts" />
/**
 * The fiscal layer's record hooks.
 *
 * Signing after the commit: a fiscal_tx row is written in a due state inside
 * the register's transaction (lib_fiscal's event subscribers); PocketBase
 * runs these hooks once that transaction has committed, and lib_fiscal then
 * calls the signing device. A slow or absent device never holds the
 * database, and a rolled back sale never reaches it.
 *
 * Sealed credentials never leave in a record answer (as sealed.pb.js does
 * for channels and messaging): fiscal_outlets.secrets is a hidden field,
 * and this enrich hook empties it in every records API answer whoever asks
 * (PocketBase answers hidden fields to a superuser). The app reads it from
 * the stored record.
 */
onRecordAfterCreateSuccess((e) => {
  e.next();
  require(`${__hooks}/lib_fiscal.js`).afterSave(e.record.id);
}, 'fiscal_tx');

onRecordAfterUpdateSuccess((e) => {
  e.next();
  const st = e.record.getString('state');
  if (st === 'start_due' || st === 'order_due' || st === 'finish_due' || st === 'cancel_due') require(`${__hooks}/lib_fiscal.js`).afterSave(e.record.id);
}, 'fiscal_tx');

onRecordEnrich((e) => {
  e.record.set('secrets', '');
  e.record.hide('secrets');
  e.next();
}, 'fiscal_outlets');
