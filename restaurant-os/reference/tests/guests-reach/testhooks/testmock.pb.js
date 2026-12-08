/// <reference path="../pb_data/types.d.ts" />
// SCRATCH ONLY (guests-reach tests): a mock Twilio and a mock Meta WhatsApp
// Cloud API inside the scratch server (port rule: one port), recording every
// request in the app store. The scratch copy of lib_messaging_providers.js
// points its two https hosts at /mock/... on this server. Never shipped.

routerAdd('POST', '/mock/twilio/2010-04-01/Accounts/{sid}/Messages.json', (e) => {
  const info = e.requestInfo();
  const list = JSON.parse($app.store().get('mock_reqs') || '[]');
  const body = info.body || {};
  const fail = String(body.To || '').indexOf('+60100000000') === 0;
  list.push({ provider: 'twilio', path: e.request.url.path, sid: e.request.pathValue('sid'), auth: String(e.request.header.get('Authorization') || ''), type: String(e.request.header.get('Content-Type') || ''), body: body });
  $app.store().set('mock_reqs', JSON.stringify(list));
  if (fail) return e.json(400, { code: 21211, message: "The 'To' number is not a valid phone number.", status: 400 });
  const segs = Math.max(1, Math.ceil(String(body.Body || '').length / 153));
  return e.json(201, { sid: 'SM' + $security.randomStringWithAlphabet(32, '0123456789abcdef'), status: 'queued', num_segments: String(segs), to: body.To, from: body.From || '' });
});

routerAdd('GET', '/mock/twilio/2010-04-01/Accounts/{sid}/Messages.json', (e) => {
  const list = JSON.parse($app.store().get('mock_reqs') || '[]');
  list.push({ provider: 'twilio', method: 'GET', query: e.request.url.rawQuery, auth: String(e.request.header.get('Authorization') || '') });
  $app.store().set('mock_reqs', JSON.stringify(list));
  return e.json(200, { messages: JSON.parse($app.store().get('mock_inbound') || '[]') });
});

routerAdd('POST', '/mock/meta/v21.0/{id}/messages', (e) => {
  const list = JSON.parse($app.store().get('mock_reqs') || '[]');
  let body = {};
  try {
    body = JSON.parse(toString(e.request.body));
  } catch (err) {
    body = { unreadable: String(err) };
  }
  list.push({ provider: 'meta', path: e.request.url.path, id: e.request.pathValue('id'), auth: String(e.request.header.get('Authorization') || ''), type: String(e.request.header.get('Content-Type') || ''), body: body });
  $app.store().set('mock_reqs', JSON.stringify(list));
  return e.json(200, { messaging_product: 'whatsapp', contacts: [{ input: body.to, wa_id: body.to }], messages: [{ id: 'wamid.' + $security.randomString(20) }] });
});
