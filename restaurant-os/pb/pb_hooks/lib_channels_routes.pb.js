/// <reference path="../pb_data/types.d.ts" />
/**
 * Channels: the inbound hook route platforms post orders and statuses to
 * (lib_channels_hook.js).
 *
 *   POST /api/channels/hook/{channel}            orders and statuses
 *   POST|PUT|GET /api/channels/hook/{channel}/{action}   oauth, order-state, menu
 *
 * The kitchen's ready reaches channel orders through its order.ready event
 * (events_channels.js), not through a record hook.
 */

routerAdd('POST', '/api/channels/hook/{channel}', (e) => require(`${__hooks}/lib_channels_hook.js`).receive(e), $apis.bodyLimit(4194304));
routerAdd('POST', '/api/channels/hook/{channel}/{action}', (e) => require(`${__hooks}/lib_channels_hook.js`).receive(e), $apis.bodyLimit(4194304));
routerAdd('PUT', '/api/channels/hook/{channel}/{action}', (e) => require(`${__hooks}/lib_channels_hook.js`).receive(e), $apis.bodyLimit(4194304));
routerAdd('GET', '/api/channels/hook/{channel}/{action}', (e) => require(`${__hooks}/lib_channels_hook.js`).receive(e));
