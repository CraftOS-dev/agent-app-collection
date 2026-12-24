/// <reference path="../pb_data/types.d.ts" />
/**
 * The records of what the app asked its agent for (pb/pb_hooks/agent_requests.js).
 * The toolkit this app was first built on made this collection at its first
 * start, so an app that has been running has it, with its records: there, only
 * the rule changes. A record follows its task, and nobody else changes it.
 */
migrate((app) => {
  let requests;
  try {
    requests = app.findCollectionByNameOrId("agent_requests");
  } catch (_none) {
    const signedIn = $os.getenv("A2APP_AUTH_MODE") === "multi-user" ? '@request.auth.id != ""' : "";
    requests = new Collection({
      type: "base",
      name: "agent_requests",
      listRule: signedIn,
      viewRule: signedIn,
      createRule: signedIn,
      fields: [
        { name: "trigger", type: "text", required: true, max: 64 },
        { name: "params", type: "json" },
        { name: "status", type: "select", required: true, maxSelect: 1, values: ["pending", "claimed", "done", "rejected"] },
        { name: "fired_by", type: "select", required: true, maxSelect: 1, values: ["ui", "hook", "cli"] },
        { name: "claimed_by", type: "text", max: 120 },
        { name: "result", type: "text", max: 10000 },
        { name: "error", type: "text", max: 2000 },
        { name: "created", type: "autodate", onCreate: true },
        { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
      ],
    });
  }
  requests.updateRule = null;
  requests.deleteRule = null;
  app.save(requests);
}, () => {
  // Kept: an older version of the app reads it.
});
