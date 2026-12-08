/** SCRATCH ONLY (integration-1 tests): record the register's lifecycle events. Never shipped. */
module.exports = {
  on: {
    'check.moved': 'lib_zzitest.onMoved',
    'check.transferred': 'lib_zzitest.onTransferred',
    'check.merged': 'lib_zzitest.onMerged',
    'check.split': 'lib_zzitest.onSplit',
    'check.allergy': 'lib_zzitest.onAllergy',
  },
  setup: [],
};
