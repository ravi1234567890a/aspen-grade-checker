const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { AspenSession } = require('./aspen');

const PORT = process.env.PORT || 3000;
const TTL = 20 * 60 * 1000;
const sessions = new Map(); // id -> { aspen, expires }; memory only
const fails = new Map();    // username -> { count, until }

const file = (name) => fs.readFileSync(path.join(__dirname, 'public', name));

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers });
  res.end(JSON.stringify(body));
}

async function readJson(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 4096) return null;
  }
  try { return JSON.parse(raw); } catch { return null; }
}

// the session, kept alive while it is being used
function current(req) {
  const s = sessions.get(sid(req));
  if (!s || s.expires < Date.now()) return null;
  s.expires = Date.now() + TTL;
  return s;
}

const sid = (req) => /(?:^|;\s*)sid=([a-f0-9]+)/.exec(req.headers.cookie || '')?.[1];

// no Max-Age = ends when the browser closes; the server times out idle sessions itself
function cookie(req, value, maxAge) {
  const secure = req.headers['x-forwarded-proto'] === 'https' || process.env.SECURE_COOKIE === '1';
  return `sid=${value}; HttpOnly; SameSite=Strict; Path=/${maxAge === undefined ? '' : `; Max-Age=${maxAge}`}${secure ? '; Secure' : ''}`;
}

async function handle(req, res) {
  const route = `${req.method} ${req.url.split('?')[0]}`;

  if (route === 'GET /') {
    res.writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      'x-frame-options': 'DENY',
      'referrer-policy': 'no-referrer',
    });
    return res.end(file('index.html'));
  }

  if (route === 'GET /healthz') return send(res, 200, { ok: true });

  if (route === 'GET /calc.js') {
    res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' });
    return res.end(file('calc.js'));
  }

  if (route === 'POST /api/login') {
    if (!(req.headers['content-type'] || '').startsWith('application/json')) return send(res, 415, { error: 'JSON only' });
    const { username, password } = (await readJson(req)) || {};
    if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) {
      return send(res, 400, { error: 'Enter your username and password' });
    }
    // Aspen locks accounts after 3 bad tries, so stop at 2
    const key = username.toLowerCase();
    const f = fails.get(key);
    if (f && f.count >= 2 && f.until > Date.now()) {
      return send(res, 429, { error: 'Two failed tries. Wait 15 minutes so Aspen does not lock the account.' });
    }
    const aspen = new AspenSession();
    try {
      await aspen.login(username, password);
    } catch (e) {
      if (e.badLogin) fails.set(key, { count: (f && f.until > Date.now() ? f.count : 0) + 1, until: Date.now() + 15 * 60 * 1000 });
      return send(res, 401, { error: e.message });
    }
    fails.delete(key);
    const id = crypto.randomBytes(24).toString('hex');
    sessions.set(id, { aspen, expires: Date.now() + TTL });
    return send(res, 200, { ok: true }, { 'set-cookie': cookie(req, id) });
  }

  if (route === 'POST /api/logout') {
    sessions.delete(sid(req));
    return send(res, 200, { ok: true }, { 'set-cookie': cookie(req, '', 0) });
  }

  if (route === 'GET /api/grades' || route === 'GET /api/schedule') {
    const s = current(req);
    if (!s) return send(res, 401, { error: 'Please log in again' });
    return send(res, 200, route.endsWith('grades') ? await s.aspen.grades() : await s.aspen.schedule());
  }

  if (route === 'GET /api/class') {
    const s = current(req);
    if (!s) return send(res, 401, { error: 'Please log in again' });
    const id = new URL(req.url, 'http://x').searchParams.get('id') || '';
    if (!/^[A-Za-z0-9]+$/.test(id)) return send(res, 400, { error: 'Bad class id' });
    return send(res, 200, await s.aspen.classDetail(id));
  }

  send(res, 404, { error: 'Not found' });
}

setInterval(() => {
  for (const [id, s] of sessions) if (s.expires < Date.now()) sessions.delete(id);
}, 60000).unref();

http.createServer((req, res) => {
  handle(req, res).catch((e) => {
    console.error(req.url, e.message); // never log request bodies
    send(res, 502, { error: 'Could not get that from Aspen' });
  });
}).listen(PORT, () => console.log(`Listening on http://localhost:${PORT}`));
