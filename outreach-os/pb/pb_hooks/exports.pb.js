/// <reference path="../pb_data/types.d.ts" />
/**
 * Downloads of the files pipeline.export and results.export write (the
 * exports folder in the app's data folder): GET /api/exports/<filename>.
 * Only names the app writes, only from that folder; the caller is checked
 * by the kit as for every request.
 */
routerAdd('GET', '/api/exports/{name}', (e) => require(`${__hooks}/lib_pipeline.js`).serve(e));
