/// <reference path="../pb_data/types.d.ts" />
/**
 * Operations that take a large file. PocketBase accepts 32 MB unless a route says
 * otherwise, so these have a route of their own; the operation is run as any other is.
 */
routerAdd("POST", "/api/ops/import.preview", (e) => require(`${__hooks}/_a2app_impl.js`).runOperation(e, "import.preview"), $apis.bodyLimit(62914560));
routerAdd("POST", "/api/ops/files.upload", (e) => require(`${__hooks}/_a2app_impl.js`).runOperation(e, "files.upload"), $apis.bodyLimit(1073741824));
routerAdd("POST", "/api/ops/notes.add-image", (e) => require(`${__hooks}/_a2app_impl.js`).runOperation(e, "notes.add-image"), $apis.bodyLimit(525336576));
routerAdd("POST", "/api/ops/exp.log", (e) => require(`${__hooks}/_a2app_impl.js`).runOperation(e, "exp.log"), $apis.bodyLimit(209715200));
routerAdd("POST", "/api/ops/repo.upload", (e) => require(`${__hooks}/_a2app_impl.js`).runOperation(e, "repo.upload"), $apis.bodyLimit(1090519040));
