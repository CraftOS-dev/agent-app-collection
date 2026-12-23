/// <reference path="../pb_data/types.d.ts" />
/**
 * Operations that take a large file. PocketBase accepts 32 MB unless a route says
 * otherwise, so these have a route of their own; the operation is run as any other is.
 */
routerAdd("POST", "/api/ops/sources.upload", (e) => require(`${__hooks}/_a2app_impl.js`).runOperation(e, "sources.upload"), $apis.bodyLimit(52428800));
