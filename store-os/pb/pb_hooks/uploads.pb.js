/// <reference path="../pb_data/types.d.ts" />
/**
 * Operations that take a large file. PocketBase accepts 32 MB unless a route says
 * otherwise, so these have a route of their own; the operation is run as any other is.
 */
routerAdd("POST", "/api/ops/products.add-images", (e) => require(`${__hooks}/_a2app_impl.js`).runOperation(e, "products.add-images"), $apis.bodyLimit(62914560));
