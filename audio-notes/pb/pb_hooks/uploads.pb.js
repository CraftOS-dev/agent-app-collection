/// <reference path="../pb_data/types.d.ts" />
/**
 * Operations that take a large file. PocketBase accepts 32 MB unless a route says
 * otherwise, so these have a route of their own; the operation is run as any other is.
 */
routerAdd("POST", "/api/ops/notes.attach-audio", (e) => require(`${__hooks}/_a2app_impl.js`).runOperation(e, "notes.attach-audio"), $apis.bodyLimit(2147483648));
routerAdd("POST", "/api/ops/notes.finish-live", (e) => require(`${__hooks}/_a2app_impl.js`).runOperation(e, "notes.finish-live"), $apis.bodyLimit(2147483648));
