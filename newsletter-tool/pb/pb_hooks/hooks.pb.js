/// <reference path="../pb_data/types.d.ts" />
/**
 * The clock.
 * - every minute: start scheduled issues that are due and send what is
 *   queued (about 45 seconds of work; the pace and daily limit of the
 *   channel hold across runs).
 * - hourly: remind people who signed up 2 days ago and have not confirmed
 *   (once), and forget old rate-limit counters.
 */

cronAdd('nl_send', '* * * * *', () => {
  try {
    require(`${__hooks}/lib_jobs.js`).refire($app);
    require(`${__hooks}/lib_send.js`).pump($app, 45000);
  } catch (err) {
    console.error('[newsletter] send clock failed:', err);
  }
});

// The free web address: the heartbeat its tunnel waits for, a restart when
// it stopped, a new address adopted and checked (lib_tunnel.js).
cronAdd('nl_tunnel', '* * * * *', () => {
  try {
    require(`${__hooks}/lib_tunnel.js`).pump($app, null, true);
  } catch (err) {
    console.error('[newsletter] tunnel clock failed:', err);
  }
});

cronAdd('nl_hourly', '17 * * * *', () => {
  try {
    const U = require(`${__hooks}/lib_util.js`);
    const S = require(`${__hooks}/lib_settings.js`);
    const st = S.row($app);
    if (st.getBool('double_opt_in') && S.publicBase(st) !== '') {
      const due = $app.findRecordsByFilter('subscribers', "status = 'pending' && reminded_at = '' && joined_at <= {:a} && joined_at >= {:b}", '', 50, 0, { a: U.pbTime(Date.now() - 48 * 3600000), b: U.pbTime(Date.now() - 7 * 86400000) });
      for (const s of due) {
        const res = require(`${__hooks}/lib_send.js`).sendConfirm($app, s);
        s.set('reminded_at', U.pbTime());
        $app.save(s);
        if (!res.ok) break;
      }
    }
    // Rate-limit counters older than an hour.
    const store = $app.store();
    const all = store.getAll();
    for (const k of Object.keys(all)) {
      if (k.indexOf('nl.rate.') !== 0) continue;
      const slot = Number(k.slice(k.lastIndexOf('.') + 1));
      if (!(slot > 0) || slot * 600000 < Date.now() - 3600000) store.remove(k);
    }
  } catch (err) {
    console.error('[newsletter] hourly clock failed:', err);
  }
});
