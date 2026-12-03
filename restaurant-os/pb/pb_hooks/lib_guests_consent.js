/// <reference path="../pb_data/types.d.ts" />
/**
 * The consent ledger (phase2-contract 1, guest_consents): one row per change,
 * per guest, channel (sms, whatsapp, email) and purpose (marketing,
 * feedback), with when, where it came from (source), the proof (the staff
 * member, the page) and the wording the guest saw. The guest keeps the
 * latest state per channel and purpose in `consent` so sends and audiences
 * read it at once. lib_messaging checks it again at the moment of sending:
 * a revocation is honoured before the next message, whatever is queued.
 *
 * Revoking needs nothing; granting needs an address for the channel.
 * Replies of exactly an opt-out word of the outlet's country (STOP,
 * UNSUBSCRIBE and the local words in data/messaging_rules.js) revoke that
 * channel (consent.reply and the SMS reply check of lib_messaging).
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}
function G() {
  return L('lib_guests');
}

/** Record a change (nothing when the state is already that). o: { channel, purpose, status, source, proof, wording, by_name, outlet }. */
function setConsent(app, g, o) {
  const util = u();
  const key = o.channel + ':' + o.purpose;
  const cur = util.jsonOf(g, 'consent', {}) || {};
  if ((cur[key] || 'none') === o.status) return { changed: false };
  const r = util.newRecord(app, 'guest_consents');
  r.set('guest', g.id);
  r.set('channel', o.channel);
  r.set('purpose', o.purpose);
  r.set('status', o.status);
  r.set('at', util.nowIso());
  r.set('source', util.clip(o.source || '', 200));
  r.set('proof', util.clip(o.proof || '', 200));
  r.set('wording', util.clip(o.wording || '', 400));
  r.set('by_name', util.clip(o.by_name || '', 120));
  if (o.outlet) r.set('outlet', o.outlet);
  app.save(r);
  cur[key] = o.status;
  g.set('consent', cur);
  app.save(g);
  return { changed: true, row: r.id };
}

/** Rebuild a guest's current consent from its ledger (after a merge). */
function rebuild(app, g) {
  const util = u();
  const out = {};
  for (const r of util.rows(app, 'SELECT channel, purpose, status FROM guest_consents WHERE guest = {:g} ORDER BY at, created', { channel: '', purpose: '', status: '' }, { g: g.id })) out[r.channel + ':' + r.purpose] = r.status;
  g.set('consent', out);
  app.save(g);
  return out;
}

function rowView(r) {
  return {
    id: r.getString('id') || r.id,
    channel: r.getString('channel'),
    purpose: r.getString('purpose'),
    status: r.getString('status'),
    at: r.getString('at'),
    source: r.getString('source'),
    proof: r.getString('proof'),
    wording: r.getString('wording'),
    by_name: r.getString('by_name'),
    outlet: r.getString('outlet'),
  };
}

/** The ledger of a guest, newest first. */
function history(app, guestId, limit) {
  return u()
    .findMany(app, 'guest_consents', 'guest = {:g}', '-at,-created', limit || 200, { g: guestId })
    .map(rowView);
}

function who(ctx) {
  return ctx.isAgent ? 'your AI agent' : ctx.name || '';
}

function channelsOf(p, allowAll) {
  const util = u();
  const c = util.oneOf(p, 'channel', allowAll ? ['sms', 'whatsapp', 'email', 'all'] : ['sms', 'whatsapp', 'email'], '');
  if (c === '') throw util.fail(400, 'channel is sms, whatsapp or email' + (allowAll ? ' (or all)' : '') + '.', 'missing_param', { param: 'channel' });
  return c === 'all' ? G().CHANNELS : [c];
}

function purposesOf(p, allowAll) {
  const util = u();
  const v = util.oneOf(p, 'purpose', allowAll ? ['marketing', 'feedback', 'all'] : ['marketing', 'feedback'], '');
  if (v === '') throw util.fail(400, 'purpose is marketing or feedback' + (allowAll ? ' (or all)' : '') + '.', 'missing_param', { param: 'purpose' });
  return v === 'all' ? G().PURPOSES : [v];
}

/** consent.grant: the guest said yes to messages on a channel for a purpose (a person records it, with the wording shown). */
function grantOp(ctx, p) {
  const util = u();
  const g = G().ref(ctx.app, util.req(p, 'guest'));
  const chans = channelsOf(p, false);
  const purposes = purposesOf(p, false);
  for (const c of chans) {
    const has = c === 'email' ? g.getString('email') !== '' : g.getString('phone') !== '';
    if (!has) throw util.fail(409, (c === 'email' ? 'Add an email address' : 'Add a phone number') + ' to ' + g.getString('name') + ' first.', 'no_address', { channel: c });
  }
  const outlet = L('lib_outlets').pick(ctx, util.str(p, 'outlet', ''));
  const source = util.text(p, 'source', 200, '') || (ctx.device !== null ? 'At the register' : 'Recorded by staff');
  let changed = 0;
  for (const c of chans)
    for (const pu of purposes) {
      const r = setConsent(ctx.app, g, { channel: c, purpose: pu, status: 'granted', source: source, proof: util.text(p, 'proof', 200, '') || who(ctx), wording: util.text(p, 'wording', 400, ''), by_name: who(ctx), outlet: outlet ? outlet.id : '' });
      if (r.changed) changed++;
    }
  L('lib_audit').note(ctx, { collection: 'guests', record: g.id, summary: 'Consent granted: ' + chans.join(', ') + ' for ' + purposes.join(', ') + ' (' + g.getString('name') + ')' });
  return { guest: G().view(ctx.app.findRecordById('guests', g.id)), changed: changed };
}

/** consent.revoke: no more messages on a channel (or all) for a purpose (or all). Honoured at once. */
function revokeOp(ctx, p) {
  const util = u();
  const g = G().ref(ctx.app, util.req(p, 'guest'));
  const chans = channelsOf(p, true);
  const purposes = purposesOf(p, true);
  const outlet = L('lib_outlets').pick(ctx, util.str(p, 'outlet', ''));
  const source = util.text(p, 'source', 200, '') || (ctx.isAgent ? 'Asked your AI agent' : 'Recorded by staff');
  let changed = 0;
  for (const c of chans)
    for (const pu of purposes) {
      const r = setConsent(ctx.app, g, { channel: c, purpose: pu, status: 'revoked', source: source, proof: who(ctx), by_name: who(ctx), outlet: outlet ? outlet.id : '' });
      if (r.changed) changed++;
    }
  L('lib_audit').note(ctx, { collection: 'guests', record: g.id, summary: 'Consent revoked: ' + chans.join(', ') + ' for ' + purposes.join(', ') + ' (' + g.getString('name') + ')' });
  return { guest: G().view(ctx.app.findRecordById('guests', g.id)), changed: changed };
}

/** The opt-out words that count for a set of countries (always STOP and UNSUBSCRIBE). */
function optOutWords(countries) {
  const words = { STOP: true, UNSUBSCRIBE: true };
  for (const c of countries) for (const w of G().ruleOf(c).opt_out.words || []) words[String(w).toUpperCase()] = true;
  return Object.keys(words);
}

/**
 * The opt-out word a reply is, or '' (the whole reply, trimmed, upper case,
 * spaces collapsed and end punctuation dropped, must equal one word).
 */
function optOutOf(text, countries) {
  let t = u().squash(String(text || '')).toUpperCase();
  while (t !== '' && '.!,;'.indexOf(t.charAt(t.length - 1)) >= 0) t = t.slice(0, -1);
  return optOutWords(countries).indexOf(t) >= 0 ? t : '';
}

/** Every active outlet country (for the opt-out words of the whole business). */
function countries(app) {
  return u()
    .rows(app, "SELECT DISTINCT country FROM outlets WHERE country != ''", { country: '' })
    .map((r) => r.country);
}

/** A reply from a phone: an opt-out word revokes marketing and feedback on that channel for every guest with that phone. */
function replyFrom(app, phone, channel, text, source) {
  const util = u();
  const word = optOutOf(text, countries(app));
  if (word === '') return { revoked: 0, word: '' };
  let n = 0;
  for (const g of util.findMany(app, 'guests', 'phone = {:p} && deleted = false', '', 50, { p: phone })) {
    for (const pu of G().PURPOSES) if (setConsent(app, g, { channel: channel, purpose: pu, status: 'revoked', source: source + ' "' + word + '"', proof: phone, by_name: '' }).changed) n++;
  }
  return { revoked: n, word: word };
}

/** consent.reply: a guest's reply (an SMS or WhatsApp message a person or your AI agent read): an opt-out word revokes that channel. */
function replyOp(ctx, p) {
  const util = u();
  const channel = util.oneOf(p, 'channel', ['sms', 'whatsapp'], 'sms');
  const text = util.text(p, 'text', 1000, '');
  let phone = '';
  const gid = util.str(p, 'guest', '');
  if (gid !== '') phone = G().ref(ctx.app, gid).getString('phone');
  else phone = G().normPhone(util.req(p, 'phone'), G().countryOf(ctx.app, ''));
  if (phone === '') throw util.fail(400, 'Give the guest, or the phone the reply came from.', 'missing_param', { param: 'phone' });
  const r = replyFrom(ctx.app, phone, channel, text, 'Replied');
  if (r.revoked > 0) L('lib_audit').note(ctx, { collection: 'guest_consents', summary: 'Opt-out reply "' + r.word + '" from ' + phone + ': ' + channel + ' revoked' });
  else ctx.audited = true;
  return { revoked: r.revoked > 0, word: r.word, changes: r.revoked };
}

/**
 * events_guests: booking.created { booking, consent }: the marketing tick of
 * the public booking page ("Send me news and offers") goes into the ledger for
 * the booking's guest on the channels it names, with the page as the source.
 */
function onBookingCreated(ctx, payload) {
  const m = payload && payload.consent ? payload.consent.marketing : null;
  const b = payload ? payload.booking : null;
  if (!m || m.granted !== true || !b || !b.guest) return null;
  const g = u().byId(ctx.app, 'guests', b.guest);
  if (g === null || g.getBool('deleted')) return null;
  let n = 0;
  for (const ch of m.channels || []) {
    if (G().CHANNELS.indexOf(ch) < 0) continue;
    if (setConsent(ctx.app, g, { channel: ch, purpose: 'marketing', status: 'granted', source: 'Booking page', proof: String(m.proof || ''), wording: 'Send me news and offers', outlet: b.outlet || '' }).changed) n++;
  }
  return { granted: n };
}

module.exports = { onBookingCreated: onBookingCreated, setConsent: setConsent, rebuild: rebuild, history: history, rowView: rowView, grantOp: grantOp, revokeOp: revokeOp, optOutWords: optOutWords, optOutOf: optOutOf, replyFrom: replyFrom, replyOp: replyOp, countries: countries };
