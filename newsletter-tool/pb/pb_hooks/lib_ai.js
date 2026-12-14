/// <reference path="../pb_data/types.d.ts" />
/**
 * Writing help on the screens, answered by the language model of whichever
 * agent runs the app (CraftBot, or any harness through the Agent App
 * Framework's bridge). Every answer is a set of options the person picks
 * from; nothing is replaced without their click. With no model connected the
 * screens hide these buttons (ai.status), and nothing pretends to write.
 */

function U() {
  return require(`${__hooks}/lib_util.js`);
}

function bridge() {
  return require(`${__hooks}/_craftbot_bridge.js`);
}

function status() {
  return { available: bridge().llmAvailable() };
}

/** Ask for one JSON object; answers it, or throws a 503/502 the screen can show. */
function askJson(prompt, system) {
  const u = U();
  if (!bridge().llmAvailable()) throw u.fail(503, 'No AI model is connected. Connect an AI agent to this app to use writing help.');
  const raw = bridge().callLLM(prompt, system, { json: true });
  if (!raw) throw u.fail(502, 'The AI model did not answer. Try again.');
  const text = String(raw).trim();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  try {
    return JSON.parse(start >= 0 && end > start ? text.slice(start, end + 1) : text);
  } catch {
    throw u.fail(502, 'The AI model answered in a form the app cannot read. Try again.');
  }
}

const SYSTEM = 'You help one person write their email newsletter. Write in their voice: plain, warm, specific, no hype, no emoji unless their text uses them, no clich\u00e9s ("dive in", "unlock", "game-changer"). Never invent facts, numbers, names or links; where something is unknown, leave a [placeholder] in square brackets. Answer with one JSON object only.';

function issueText(app, rec) {
  const B = require(`${__hooks}/lib_blocks.js`);
  const I = require(`${__hooks}/lib_issues.js`);
  return B.plain(I.blocksOf(rec)).slice(0, 12000);
}

function strings(v, n) {
  return (Array.isArray(v) ? v : [])
    .map((x) => String(x || '').replace(/\s+/g, ' ').trim())
    .filter((x) => x !== '')
    .slice(0, n);
}

/** Five subject lines and three preview texts for an issue. */
function subjects(app, p) {
  const u = U();
  const rec = u.must(app, 'issues', u.req(p, 'issue', '{id}'), 'issue');
  const body = issueText(app, rec);
  if (body.trim() === '') throw u.fail(400, 'Write some of the issue first, then ask for subject lines.');
  const out = askJson(
    'The newsletter email below needs a subject line and preview text.\n' +
      'Current subject: ' + (rec.getString('subject') || '(none)') + '\n' +
      'Current preview text: ' + (rec.getString('preheader') || '(none)') + '\n\n' +
      'EMAIL:\n' + body + '\n\n' +
      'Return {"subjects": [5 different subject lines, at most 60 characters each, each a different angle: plain, curious, benefit, specific detail, question], "preheaders": [3 preview texts, at most 90 characters, that add to the subject instead of repeating it]}',
    SYSTEM,
  );
  return { subjects: strings(out.subjects, 5), preheaders: strings(out.preheaders, 3) };
}

const HOW = {
  shorter: 'Make it about half as long. Keep every fact.',
  longer: 'Expand it a little with more concrete detail from what is already there. Do not invent facts.',
  clearer: 'Make it clearer and easier to read: short sentences, plain words.',
  friendlier: 'Make it warmer and more personal, like a note to a friend.',
  formal: 'Make it more professional and measured.',
  fix: 'Fix spelling, grammar and punctuation only. Change nothing else.',
};

/** Rewrite a passage (the selection in the editor). Answers three options. */
function rewrite(app, p) {
  const u = U();
  const text = u.raw(p, 'text', '', 8000).trim();
  if (text === '') throw u.fail(400, 'text is required: the words to rewrite');
  const how = u.str(p, 'how', 'clearer');
  const instruction = HOW[how] || u.str(p, 'how', '').slice(0, 300);
  const out = askJson('Rewrite this passage from a newsletter. ' + instruction + '\nKeep any {tags} in curly braces exactly as they are. Plain text, no markdown.\n\nPASSAGE:\n' + text + '\n\nReturn {"options": [3 rewrites]}', SYSTEM);
  return { options: strings(out.options, 3) };
}

/** A first draft from the person's brief: subject, preview text and blocks. */
function draft(app, p) {
  const u = U();
  const brief = u.raw(p, 'brief', '', 8000).trim();
  if (brief.length < 10) throw u.fail(400, 'Say what the issue is about in a sentence or two.');
  const tone = u.str(p, 'tone', '').slice(0, 80);
  const length = u.oneOf(p, 'length', ['short', 'medium', 'long'], 'medium');
  const st = require(`${__hooks}/lib_settings.js`).row(app);
  const name = st.getString('newsletter_name') || st.getString('sender_name');
  const words = { short: '150 to 250', medium: '300 to 500', long: '600 to 900' }[length];
  const out = askJson(
    'Write a first draft of a newsletter issue' + (name ? ' for "' + name + '"' : '') + '.\n' +
      'BRIEF FROM THE AUTHOR:\n' + brief + '\n\n' +
      (tone ? 'Tone: ' + tone + '\n' : '') +
      'Length: about ' + words + ' words.\n' +
      'Use these block types only:\n' +
      '{"type":"heading","text":"...","level":1|2|3}\n' +
      '{"type":"text","html":"... inline <b>, <i>, <a href=\\"https://...\\"> only; <br> for line breaks"}\n' +
      '{"type":"list","items":["...","..."],"ordered":false}\n' +
      '{"type":"quote","html":"...","cite":"..."}\n' +
      '{"type":"button","label":"...","url":"https://... from the brief, or empty"}\n' +
      '{"type":"divider"}\n' +
      'Greet the reader with {first_name|there}. Only use links that appear in the brief.\n' +
      'Return {"subject": "...", "preheader": "...", "blocks": [...]}',
    SYSTEM,
  );
  const B = require(`${__hooks}/lib_blocks.js`);
  const n = B.normalize(Array.isArray(out.blocks) ? out.blocks : []);
  if (n.blocks.length === 0) throw u.fail(502, 'The AI model did not write anything usable. Try again with more detail in the brief.');
  return { subject: String(out.subject || '').slice(0, 300), preheader: String(out.preheader || '').slice(0, 300), blocks: n.blocks };
}

module.exports = { status: status, subjects: subjects, rewrite: rewrite, draft: draft };
