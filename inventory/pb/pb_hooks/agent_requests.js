/// <reference path="../pb_data/types.d.ts" />
/**
 * What this app asks its agent for, as records its screens can follow.
 *
 * `fire` saves an `agent_requests` record and queues the work as a task for an
 * agent; events.json says what may be asked for, with what, and how often. While
 * an agent works on the task the record follows it: pending, claimed, then done
 * or rejected, with what the agent said. The app's own code calls `fire`, a
 * screen creates the record (agent_requests.pb.js), and `onTask` in
 * operations.js calls `follow`.
 */
const COLLECTION = "agent_requests";
const ID = "abcdefghijklmnopqrstuvwxyz0123456789";

/** The record's status for each status of its task. */
const FOLLOWS = { submitted: "pending", working: "claimed", "input-required": "claimed", completed: "done", failed: "rejected", canceled: "rejected" };

/** `work(tx)` in one transaction. What it throws comes back as it was, which a
 *  PocketBase transaction does not do by itself. */
function inTransaction(app, work) {
  if (app.isTransactional()) return work(app);
  let thrown = null;
  try {
    app.runInTransaction((tx) => {
      try {
        work(tx);
      } catch (err) {
        thrown = { err: err };
        throw err;
      }
    });
  } catch (err) {
    throw thrown === null ? err : thrown.err;
  }
}

/** Give the record its id and queue its task, which names that id. */
function queue(tx, row, params) {
  row.set("id", $security.randomStringWithAlphabet(15, ID));
  row.set("status", "pending");
  const name = row.getString("trigger");
  require(`${__hooks}/_a2app_impl.js`).trigger(name, Object.assign({}, params, { request: row.id }), name, tx);
}

/** Which of an event's two limits (events.json) was met. */
function limitMet(app, name) {
  const event = require(`${__hooks}/../../events.json`).events.find((ev) => ev.type === name);
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString().replace("T", " ");
  const asked = app.countRecords(COLLECTION, $dbx.exp("[[trigger]] = {:name} AND [[created]] > {:since}", { name: name, since: since }));
  return asked >= event.perHour ? "rate_capped" : "cooldown";
}

/**
 * Ask for `name`. Answers `{ ok: true, id }` with the record's id, or
 * `{ ok: false, code, message }`; `code` is "cooldown" soon after the last one
 * and "rate_capped" after too many in an hour. It never throws: what the person
 * was doing goes on whether or not an agent hears of it.
 */
function fire(app, name, params, firedBy) {
  try {
    const row = new Record(app.findCollectionByNameOrId(COLLECTION));
    row.set("trigger", String(name));
    row.set("params", params || {});
    row.set("fired_by", firedBy || "hook");
    inTransaction(app, (tx) => {
      queue(tx, row, params || {});
      tx.save(row);
    });
    return { ok: true, id: String(row.id) };
  } catch (err) {
    const message = String((err && err.message) || err).replace(/ \([a-z_]+\)$/, "");
    return { ok: false, code: err && err.status === 429 ? limitMet(app, String(name)) : "fire_failed", message: message };
  }
}

/** A record created through the API: someone asks from a screen. */
function asked(e) {
  const who = require(`${__hooks}/_a2app_impl.js`).caller(e);
  e.record.set("fired_by", who !== null && who.agent ? "cli" : "ui");
  const params = JSON.parse(e.record.getString("params") || "null") || {};
  const app = e.app;
  try {
    inTransaction(app, (tx) => {
      e.app = tx;
      queue(tx, e.record, params);
      e.next();
    });
  } finally {
    e.app = app;
  }
}

/** The task of a request moved: its record says so. */
function follow(task, app) {
  const id = String((task.request && task.request.payload && task.request.payload.request) || "");
  const status = FOLLOWS[task.status];
  if (id === "" || status === undefined) return;
  let row;
  try {
    row = app.findRecordById(COLLECTION, id);
  } catch (_gone) {
    return;
  }
  const was = row.getString("status");
  if (was === status || was === "done" || was === "rejected") return;
  row.set("status", status);
  if (task.claim) row.set("claimed_by", String(task.claim.credentialId || "agent").slice(0, 120));
  if (status === "done") {
    const result = task.result || {};
    row.set("result", String(typeof result.summary === "string" ? result.summary : JSON.stringify(result)).slice(0, 10000));
  }
  if (status === "rejected") row.set("error", String(task.reason || task.status).slice(0, 2000));
  app.save(row);
}

module.exports = { COLLECTION: COLLECTION, fire: fire, asked: asked, follow: follow };
