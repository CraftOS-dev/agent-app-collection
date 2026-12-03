/**
 * Reports subscriptions (BUILD_SPEC 3.4): when a trading day closes, its
 * facts are worked out at once (lib_reports.onDayClosed), so no report pays
 * for it later. A day closed before this ran is worked out on its first read.
 */
module.exports = {
  on: {
    'day.closed': 'lib_reports.onDayClosed',
  },
  setup: [],
};
