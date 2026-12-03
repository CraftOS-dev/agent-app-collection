/** SCRATCH ONLY (i18n tests). Never shipped. */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
module.exports = [
  { name: 'zzi18n.rows', method: 'GET', fn: 'lib_zzi18n.rows', perm: 'admin:view', agent: 'deny', effect: 'read', desc: 'Test: rows of a collection.', params: { collection: S('Collection', { required: true }), sql: S('Filter') } },
  { name: 'zzi18n.set', method: 'POST', fn: 'lib_zzi18n.set', perm: 'admin:edit', agent: 'deny', effect: 'write', desc: 'Test: set fields of a record.', params: { collection: S('Collection', { required: true }), id: S('Id', { required: true }), fields: S('JSON fields', { required: true }) } },
  { name: 'zzi18n.words', method: 'GET', fn: 'lib_zzi18n.words', perm: 'admin:view', agent: 'deny', effect: 'read', desc: 'Test: guest words for unsaved outlets.', params: { cases: S('JSON list of {country, locale, language, currency}', { required: true }) } },
  { name: 'zzi18n.fake-myinvois', method: 'POST', fn: 'lib_zzi18n.fakeMyinvois', perm: 'admin:edit', agent: 'deny', effect: 'write', desc: 'Test: a MyInvois connection without the service.', params: { outlet: S('Outlet', { required: true }) } },
];
