/// <reference path="../pb_data/types.d.ts" />
/**
 * The public pages (lib_public.js): what recipients reach through the
 * public address. The guard (guard.pb.js) lets only /nl/* through from
 * outside this computer.
 */
routerAdd('GET', '/nl/ping', (e) => require(`${__hooks}/lib_public.js`).ping(e));
routerAdd('GET', '/nl/u/{token}', (e) => require(`${__hooks}/lib_public.js`).unsubPage(e));
routerAdd('POST', '/nl/u/{token}', (e) => require(`${__hooks}/lib_public.js`).unsubscribe(e));
routerAdd('POST', '/nl/u/{token}/again', (e) => require(`${__hooks}/lib_public.js`).again(e));
routerAdd('GET', '/nl/s', (e) => require(`${__hooks}/lib_public.js`).signupPage(e));
routerAdd('POST', '/nl/s', (e) => require(`${__hooks}/lib_public.js`).signup(e));
routerAdd('GET', '/nl/c/{token}', (e) => require(`${__hooks}/lib_public.js`).confirmPage(e));
routerAdd('POST', '/nl/c/{token}', (e) => require(`${__hooks}/lib_public.js`).confirm(e));
routerAdd('GET', '/nl/i/{id}/{file}', (e) => require(`${__hooks}/lib_assets.js`).serve(e));
routerAdd('GET', '/nl/o/{token}', (e) => require(`${__hooks}/lib_public.js`).opened(e));
routerAdd('GET', '/nl/l/{token}/{n}', (e) => require(`${__hooks}/lib_public.js`).clicked(e));
routerAdd('GET', '/nl/w', (e) => require(`${__hooks}/lib_public.js`).webIndex(e));
routerAdd('GET', '/nl/w/{slug}', (e) => require(`${__hooks}/lib_public.js`).webIssue(e));
