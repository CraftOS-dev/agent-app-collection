/// <reference path="../pb_data/types.d.ts" />
/**
 * Request limits per client address, per minute, replacing the platform's
 * loose defaults: `/api/ops/` 300 a minute is less than one busy screen
 * (Home, Review and an outreach open with realtime refreshes), so
 * operations get 1,800 a minute, as Venture OS. People reach the app through
 * CraftBot's relay or tunnel from loopback, so the limits follow the
 * address the relay forwards.
 */
migrate(
  (app) => {
    const s = app.settings();
    s.trustedProxy.headers = ['Cf-Connecting-Ip', 'X-Forwarded-For'];
    s.trustedProxy.useLeftmostIP = true;
    s.rateLimits.enabled = true;
    s.rateLimits.rules = [
      { label: '*:auth', maxRequests: 240, duration: 60 },
      { label: '/api/collections/', maxRequests: 1200, duration: 60 },
      { label: '/api/ops/', maxRequests: 1800, duration: 60 },
      { label: '/api/_console', maxRequests: 120, duration: 60 },
      { label: '/api/_coverage', maxRequests: 600, duration: 60 },
    ];
    app.save(s);
  },
  (app) => {
    const s = app.settings();
    s.rateLimits.rules = [
      { label: '*:auth', maxRequests: 30, duration: 60 },
      { label: '/api/collections/', maxRequests: 1200, duration: 60 },
      { label: '/api/ops/', maxRequests: 300, duration: 60 },
      { label: '/api/_console', maxRequests: 120, duration: 60 },
      { label: '/api/_coverage', maxRequests: 600, duration: 60 },
    ];
    app.save(s);
  },
);
