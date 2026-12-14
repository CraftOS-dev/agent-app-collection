/// <reference path="../pb_data/types.d.ts" />
/**
 * From outside this computer only the public pages answer (lib_guard.js).
 */
routerUse((e) => require(`${__hooks}/lib_guard.js`).guard(e));
