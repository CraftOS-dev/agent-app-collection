/// <reference path="../pb_data/types.d.ts" />
/**
 * Operations that take a large file. PocketBase accepts 32 MB unless a route says
 * otherwise, so these have a route of their own; the operation is run as any other is.
 */
routerAdd("POST", "/api/ops/files.upload", (e) => require(`${__hooks}/_a2app_impl.js`).runOperation(e, "files.upload"), $apis.bodyLimit(209715200));
routerAdd("POST", "/api/ops/files.version", (e) => require(`${__hooks}/_a2app_impl.js`).runOperation(e, "files.version"), $apis.bodyLimit(209715200));
routerAdd("POST", "/api/ops/intake.add", (e) => require(`${__hooks}/_a2app_impl.js`).runOperation(e, "intake.add"), $apis.bodyLimit(209715200));
routerAdd("POST", "/api/ops/updates.add", (e) => require(`${__hooks}/_a2app_impl.js`).runOperation(e, "updates.add"), $apis.bodyLimit(209715200));
