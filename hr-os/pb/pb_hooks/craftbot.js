/// <reference path="../pb_data/types.d.ts" />
/**
 * What CraftBot lends this app when it runs it: a language model, and the
 * services its user has connected there. Run by anything else, the app has
 * neither: `llmAvailable()` is false, `callLLM` answers "" and the other two
 * answer status 503, so whatever is built on them needs an answer for that.
 *
 *   const craftbot = require(`${__hooks}/craftbot.js`);
 *   const text = craftbot.callLLM("Summarize: …", "You are terse.");
 *   const data = JSON.parse(craftbot.callLLM(prompt, system, { json: true }) || "null");
 *   const sent = craftbot.callAction("send_gmail", { to, subject, body });
 *   const raw = craftbot.callIntegration("slack", "POST", "/chat.postMessage", { … });
 *
 * They call out over HTTP, so never use them inside a transaction.
 */
const NOT_HERE = "CraftBot integration bridge is unavailable";

/** The model's answer, or "". `options.json` asks for one JSON object, whose
 *  shape the prompt still has to describe. */
function callLLM(prompt, systemMessage, options) {
  return require(`${__hooks}/_a2app_ai.js`).ask(prompt, { system: systemMessage || "", json: !!(options && options.json) });
}

/** Whether a language model answers `callLLM` here. */
function llmAvailable() {
  return require(`${__hooks}/_a2app_ai.js`).available();
}

/** One of CraftBot's actions by name. `options.confirmIrreversible` for one that
 *  cannot be undone, `options.dryRun` to only check it. */
function callAction(actionName, params, options) {
  return post("/api/integrations/action", {
    action: actionName,
    params: params || {},
    confirm_irreversible: !!(options && options.confirmIrreversible),
    dry_run: !!(options && options.dryRun),
  });
}

/** A request to a connected service's own API, sent with the user's connection. */
function callIntegration(integration, method, url, body, headers) {
  return post("/api/integrations/proxy", { integration: integration, method: method, url: url, body: body || null, headers: headers || {} });
}

function post(path, body) {
  const url = $os.getenv("CRAFTBOT_BRIDGE_URL");
  const token = $os.getenv("CRAFTBOT_BRIDGE_TOKEN");
  if (!url || !token) return { status: 503, error: NOT_HERE };
  try {
    const res = $http.send({
      url: url + path,
      method: "POST",
      body: JSON.stringify(body),
      headers: { "content-type": "application/json", authorization: "Bearer " + token },
      timeout: 120,
    });
    const out = res.json || { error: "Empty bridge response" };
    if (out.status === undefined) out.status = res.statusCode || 502;
    return out;
  } catch (err) {
    return { status: 502, error: String(err) };
  }
}

module.exports = { callLLM: callLLM, llmAvailable: llmAvailable, callAction: callAction, callIntegration: callIntegration };
