/// <reference path="../pb_data/types.d.ts" />
/**
 * What CraftBot lends this app when it runs it: a language model.
 * Run by anything else, the app has none: `llmAvailable()` is false and `callLLM`
 * answers "", so whatever is built on it needs an answer for that.
 *
 *   const craftbot = require(`${__hooks}/craftbot.js`);
 *   const text = craftbot.callLLM("Summarize: …", "You are terse.");
 *   const data = JSON.parse(craftbot.callLLM(prompt, system, { json: true }) || "null");
 *
 * It calls out over HTTP, so never use it inside a transaction.
 */

/** The model's answer, or "". `options.json` asks for one JSON object, whose
 *  shape the prompt still has to describe. */
function callLLM(prompt, systemMessage, options) {
  return require(`${__hooks}/_a2app_ai.js`).ask(prompt, { system: systemMessage || "", json: !!(options && options.json) });
}

/** Whether a language model answers `callLLM` here. */
function llmAvailable() {
  return require(`${__hooks}/_a2app_ai.js`).available();
}

module.exports = { callLLM: callLLM, llmAvailable: llmAvailable };
