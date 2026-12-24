/// <reference path="../pb_data/types.d.ts" />
/**
 * Operations that take a large file. PocketBase accepts 32 MB unless a route says
 * otherwise, so these have a route of their own; the operation is run as any other is.
 */
routerAdd("POST", "/api/ops/images.import", (e) => require(`${__hooks}/_a2app_impl.js`).runOperation(e, "images.import"), $apis.bodyLimit(2147483648));
