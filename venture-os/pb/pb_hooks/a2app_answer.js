/// <reference path="../pb_data/types.d.ts" />
/**
 * This app's operations answer with `e.blob(status, "application/json", text)`:
 * plain JSON, without the HTML escaping `e.json` adds. For the adapter a blob is
 * a file, which it sends as it is. So the handlers in operations.js are given
 * this event instead, on which a JSON blob that is no download answers as
 * `e.json` does, and anything else is written as before.
 */
function answering(ev) {
  const shim = Object.create(ev);
  shim.blob = function (status, contentType, data) {
    if (/^application\/json\b/i.test(String(contentType || "")) && !download(ev)) {
      let body;
      try {
        body = JSON.parse(typeof data === "string" ? data : toString(data));
      } catch (_e) {
        return ev.blob(status, contentType, data);
      }
      return ev.json(status, body);
    }
    return ev.blob(status, contentType, data);
  };
  return shim;
}

function download(ev) {
  return /attachment/i.test(String(ev.response.header().get("Content-Disposition") || ""));
}

module.exports = { answering: answering };
