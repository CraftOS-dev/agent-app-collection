/// <reference path="../pb_data/types.d.ts" />
/** A screen asks the agent for something by creating a record: see agent_requests.js. */
onRecordCreateRequest((e) => require(`${__hooks}/agent_requests.js`).asked(e), "agent_requests");
