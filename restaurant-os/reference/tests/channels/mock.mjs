// SCRATCH ONLY: a mock of the providers' APIs. Records every call; answers tokens and 200s.
//   node mock.mjs [portfile]  -> listens on a free port (written to portfile)
//   GET /_calls, POST /_reset, POST /_fail {"prefix":"/grab/","status":503,"times":2}
import http from 'node:http';
import { writeFileSync } from 'node:fs';
const calls = [];
let fails = [];
const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const url = req.url || '';
    const send = (status, obj) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(obj));
    };
    if (url === '/_calls') return send(200, calls);
    if (url === '/_reset') {
      calls.length = 0;
      fails = [];
      return send(200, { ok: true });
    }
    if (url === '/_fail') {
      fails.push(JSON.parse(body || '{}'));
      return send(200, { ok: true });
    }
    let json = null;
    try {
      json = body ? JSON.parse(body) : null;
    } catch {
      json = null;
    }
    calls.push({ method: req.method, path: url, auth: req.headers['authorization'] || '', store: req.headers['x-store-id'] || '', biz: req.headers['x-upr-biz-id'] || '', sig: req.headers['x-ro-signature'] || '', body: json !== null ? json : body, at: new Date().toISOString() });
    const f = fails.find((x) => url.startsWith(x.prefix) && x.times > 0);
    if (f) {
      f.times--;
      return send(f.status || 503, { message: 'mock failure' });
    }
    if (url.includes('/oauth/token') || url.includes('/oauth2/token') || url.endsWith('/v1/auth/token')) return send(200, { access_token: 'tok-' + Math.random().toString(36).slice(2), expires_in: 3600 });
    return send(200, { ok: true });
  });
});
server.listen(0, '127.0.0.1', () => {
  const port = server.address().port;
  if (process.argv[2]) writeFileSync(process.argv[2], String(port));
  console.log('mock on ' + port + ' pid ' + process.pid);
});
