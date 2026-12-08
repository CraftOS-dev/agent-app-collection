/// <reference path="../pb_data/types.d.ts" />
/**
 * The only file of Restaurant OS that talks to the outside world for
 * messages (BUILD_SPEC 3.5 messaging). Every outbound request goes to one
 * of the https addresses written here:
 *
 *   SMS        Twilio's REST API          https://api.twilio.com
 *   WhatsApp   Meta's WhatsApp Cloud API  https://graph.facebook.com
 *   Email      PocketBase's own mailer (the SMTP server a person set up)
 *
 * Keys arrive here unsealed by lib_messaging for one call and are never
 * logged, stored unsealed or returned. Each function answers
 * { ok, ref, error, segments } and never throws for a provider's refusal.
 */

const TWILIO = 'https://api.twilio.com/2010-04-01';
const META = 'https://graph.facebook.com/v21.0';

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Base64 of an ASCII string (Goja has no btoa). */
function base64(s) {
  let out = '';
  let i = 0;
  while (i < s.length) {
    const a = s.charCodeAt(i++) & 255;
    const b = i < s.length ? s.charCodeAt(i++) & 255 : -1;
    const c = i < s.length ? s.charCodeAt(i++) & 255 : -1;
    out += B64.charAt(a >> 2);
    out += B64.charAt(((a & 3) << 4) | (b < 0 ? 0 : b >> 4));
    out += b < 0 ? '=' : B64.charAt(((b & 15) << 2) | (c < 0 ? 0 : c >> 6));
    out += c < 0 ? '=' : B64.charAt(c & 63);
  }
  return out;
}

function form(fields) {
  return Object.keys(fields)
    .filter((k) => fields[k] !== undefined && fields[k] !== '')
    .map((k) => encodeURIComponent(k) + '=' + encodeURIComponent(String(fields[k])))
    .join('&');
}

function bodyJson(res) {
  try {
    if (res.json !== undefined && res.json !== null) return res.json;
  } catch {
    /* fall back to the text */
  }
  try {
    return JSON.parse(toString(res.body));
  } catch {
    return null;
  }
}

function clip(s, n) {
  const t = String(s === undefined || s === null ? '' : s);
  return t.length > n ? t.slice(0, n) : t;
}

/** Send one SMS through Twilio. cfg: { account, from }, token: the auth token. */
function twilioSend(cfg, token, to, body) {
  const fields = { To: to, Body: body };
  if (String(cfg.from || '').indexOf('MG') === 0) fields.MessagingServiceSid = cfg.from;
  else fields.From = cfg.from;
  let res;
  try {
    res = $http.send({
      url: TWILIO + '/Accounts/' + encodeURIComponent(cfg.account) + '/Messages.json',
      method: 'POST',
      body: form(fields),
      headers: { Authorization: 'Basic ' + base64(cfg.account + ':' + token), 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      timeout: 15,
    });
  } catch (err) {
    return { ok: false, ref: '', error: 'Twilio could not be reached: ' + clip((err && err.message) || err, 200) };
  }
  const j = bodyJson(res) || {};
  if (res.statusCode >= 200 && res.statusCode < 300 && j.sid) return { ok: true, ref: String(j.sid), error: '', segments: Number(j.num_segments || 0) || 0 };
  return { ok: false, ref: '', error: 'Twilio answered ' + res.statusCode + (j.message ? ': ' + clip(j.message, 200) : '') };
}

/** Replies sent to our Twilio number since `since` (YYYY-MM-DD): [{ from, body, at }]. */
function twilioInbound(cfg, token, since) {
  const q = '?PageSize=100&To=' + encodeURIComponent(cfg.from) + '&DateSent%3E=' + encodeURIComponent(since);
  let res;
  try {
    res = $http.send({ url: TWILIO + '/Accounts/' + encodeURIComponent(cfg.account) + '/Messages.json' + q, method: 'GET', headers: { Authorization: 'Basic ' + base64(cfg.account + ':' + token), Accept: 'application/json' }, timeout: 15 });
  } catch (err) {
    return { ok: false, error: 'Twilio could not be reached: ' + clip((err && err.message) || err, 200), replies: [] };
  }
  const j = bodyJson(res) || {};
  if (res.statusCode < 200 || res.statusCode >= 300) return { ok: false, error: 'Twilio answered ' + res.statusCode, replies: [] };
  const replies = (j.messages || [])
    .filter((m) => String(m.direction || '').indexOf('inbound') === 0)
    .map((m) => ({ from: String(m.from || ''), body: String(m.body || ''), at: String(m.date_sent || m.date_created || ''), ref: String(m.sid || '') }));
  return { ok: true, error: '', replies: replies };
}

/**
 * Send one WhatsApp template message through Meta's Cloud API (business
 * messages outside a conversation must use an approved template). The
 * text goes into the template's one body variable.
 */
function metaSend(cfg, token, to, template, language, text) {
  const payload = {
    messaging_product: 'whatsapp',
    to: to,
    type: 'template',
    template: { name: template, language: { code: language || 'en' }, components: [{ type: 'body', parameters: [{ type: 'text', text: text }] }] },
  };
  let res;
  try {
    res = $http.send({
      url: META + '/' + encodeURIComponent(cfg.phone_number_id) + '/messages',
      method: 'POST',
      body: JSON.stringify(payload),
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      timeout: 15,
    });
  } catch (err) {
    return { ok: false, ref: '', error: 'WhatsApp could not be reached: ' + clip((err && err.message) || err, 200) };
  }
  const j = bodyJson(res) || {};
  const id = j.messages && j.messages[0] ? j.messages[0].id : '';
  if (res.statusCode >= 200 && res.statusCode < 300 && id) return { ok: true, ref: String(id), error: '', segments: 1 };
  const why = j.error && j.error.message ? j.error.message : '';
  return { ok: false, ref: '', error: 'WhatsApp answered ' + res.statusCode + (why ? ': ' + clip(why, 200) : '') };
}

/** Is PocketBase's mailer set up (SMTP on with a host)? */
function smtpOn(app) {
  try {
    const st = app.settings();
    return st.smtp.enabled === true && String(st.smtp.host || '') !== '';
  } catch {
    return false;
  }
}

/** Send one email through PocketBase's mailer. */
function emailSend(app, from, to, subject, html, text) {
  try {
    const st = app.settings();
    const msg = new MailerMessage({
      from: { address: from.address || st.meta.senderAddress, name: from.name || st.meta.senderName || '' },
      to: [{ address: to }],
      subject: subject,
      html: html,
      text: text,
    });
    app.newMailClient().send(msg);
    return { ok: true, ref: '', error: '', segments: 1 };
  } catch (err) {
    return { ok: false, ref: '', error: 'Email could not be sent: ' + clip((err && err.message) || err, 200) };
  }
}

module.exports = { base64: base64, twilioSend: twilioSend, twilioInbound: twilioInbound, metaSend: metaSend, smtpOn: smtpOn, emailSend: emailSend };
