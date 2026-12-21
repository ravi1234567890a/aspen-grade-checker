// Tiny local server: serves the page and logs in to Aspen for you.
// Browsers can't log in to Aspen directly (CORS), so this does it.
// Your password only goes from this server to your school's Aspen site.
// Run: node server.js   (Node 18+, no installs needed)

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const DEFAULT_HOST = 'ma-lexington.myfollett.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36';

// ---- tiny HTTP client with cookies + manual redirects ----
class Session {
  constructor() { this.jar = {}; }
  cookieHeader() { return Object.entries(this.jar).map(([k, v]) => `${k}=${v}`).join('; '); }
  store(res) {
    for (const c of res.headers.getSetCookie?.() || []) {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      this.jar[pair.slice(0, i).trim()] = pair.slice(i + 1).trim();
    }
  }
  async fetch(url, opts = {}) {
    for (let hops = 0; hops < 8; hops++) {
      const res = await fetch(url, {
        ...opts,
        redirect: 'manual',
        headers: { 'user-agent': UA, cookie: this.cookieHeader(), ...(opts.headers || {}) },
      });
      this.store(res);
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        url = new URL(res.headers.get('location'), url).href;
        opts = {}; // follow redirects as GET
        continue;
      }
      return { text: await res.text(), url, status: res.status };
    }
    throw new Error('Too many redirects');
  }
}

// ---- HTML helpers ----
const clean = (s) =>
  s.replace(/<script[\s\S]*?<\/script>/gi, '')
   .replace(/<[^>]+>/g, ' ')
   .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
   .replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"')
   .replace(/\s+/g, ' ').trim();

function hiddenInputs(html) {
  const out = {};
  for (const m of html.matchAll(/<input[^>]*>/gi)) {
    const tag = m[0];
    if (!/type=["']?hidden/i.test(tag)) continue;
    const name = /name=["']([^"']+)["']/i.exec(tag)?.[1];
    const value = /value=["']([^"']*)["']/i.exec(tag)?.[1] ?? '';
    if (name) out[name] = value;
  }
  return out;
}

// Pull the biggest table out of a page as {headers, rows}
function parseTables(html) {
  const tables = [];
  for (const t of html.matchAll(/<table[\s\S]*?<\/table>/gi)) {
    const rows = [...t[0].matchAll(/<tr[\s\S]*?<\/tr>/gi)].map((r) => {
      const isHeader = /<th[\s>]/i.test(r[0]);
      const cells = [...r[0].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => clean(c[1]));
      return { isHeader, cells };
    }).filter((r) => r.cells.some(Boolean));
    const header = rows.find((r) => r.isHeader);
    const body = rows.filter((r) => !r.isHeader && r.cells.length > 2);
    if (body.length >= 1) tables.push({ headers: header ? header.cells : [], rows: body.map((r) => r.cells) });
  }
  tables.sort((a, b) => b.rows.length - a.rows.length);
  return tables[0] || { headers: [], rows: [] };
}

async function loadAspen({ username, password, host }) {
  host = (host || DEFAULT_HOST).replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (!/^[a-z0-9.-]+\.myfollett\.com$/i.test(host)) throw new Error('Host must be something.myfollett.com');
  if (!username || !password) throw new Error('Enter username and password');
  const base = `https://${host}/aspen`;
  const s = new Session();

  const first = await s.fetch(`${base}/logon.do`);
  const body = new URLSearchParams({
    ...hiddenInputs(first.text),
    userEvent: '930',
    deploymentId: host.split('.')[0],
    username,
    password,
  });
  await s.fetch(`${base}/logon.do`, {
    method: 'POST',
    body,
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
  });

  const grades = await s.fetch(`${base}/portalClassList.do?navkey=academics.classes.list`);
  if (/name=["']password["']/i.test(grades.text)) throw new Error('Login failed - check username/password');

  const sched = await s.fetch(`${base}/studentScheduleContextList.do?navkey=myInfo.sch.list`);
  return { host, grades: parseTables(grades.text), schedule: parseTables(sched.text) };
}

// ---- server ----
const server = http.createServer(async (req, res) => {
  if (req.method === 'POST' && req.url === '/api/data') {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    try {
      const data = await loadAspen(JSON.parse(raw));
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(data));
    } catch (e) {
      res.writeHead(400, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }
  fs.readFile(path.join(__dirname, 'index.html'), (err, html) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(html);
  });
});

server.listen(PORT, '127.0.0.1', () => console.log(`Aspen viewer running: http://localhost:${PORT}`));
