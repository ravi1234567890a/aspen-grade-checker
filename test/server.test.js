const test = require('node:test');
const assert = require('node:assert');
const { spawn } = require('child_process');
const path = require('path');
const { startMockAspen } = require('./mock-aspen');

let mock, app, base;

test.before(async () => {
  mock = await startMockAspen();
  const port = 30000 + Math.floor(Math.random() * 20000);
  app = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: { ...process.env, PORT: String(port), ASPEN_BASE: mock.base },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolve) => app.stdout.once('data', resolve));
  base = `http://127.0.0.1:${port}`;
});

test.after(() => { app.kill(); mock.server.close(); });

const login = (username, password) => fetch(base + '/api/login', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }),
});

test('page and script load', async () => {
  const page = await fetch(base + '/');
  assert.strictEqual(page.status, 200);
  assert.match(await page.text(), /What do I need\?/);
  assert.strictEqual((await fetch(base + '/calc.js')).status, 200);
  assert.strictEqual((await fetch(base + '/healthz')).status, 200);
});

test('data needs a login', async () => {
  assert.strictEqual((await fetch(base + '/api/grades')).status, 401);
});

test('log in, read grades, schedule and class detail, log out', async () => {
  const r = await login(mock.USER, mock.PASS);
  assert.strictEqual(r.status, 200, await r.clone().text());
  const sid = r.headers.get('set-cookie').split(';')[0];
  const get = (p) => fetch(base + p, { headers: { cookie: sid } }).then(async (x) => ({ status: x.status, body: await x.json() }));

  const grades = await get('/api/grades');
  assert.strictEqual(grades.status, 200);
  assert.deepStrictEqual(grades.body.ids, ['SSC1', 'SSC2']);
  assert.deepStrictEqual(grades.body.rows[0], ['Algebra II', 'Smith, A', 'FY', '88.5']);
  assert.strictEqual(grades.body.rows[1][3], '');

  const sched = await get('/api/schedule');
  assert.deepStrictEqual(sched.body.matrix[1], ['1', 'Algebra II\nSmith\n201']);
  assert.deepStrictEqual(sched.body.list, { columns: ['Course', 'Room'], rows: [['Algebra II', '201']] });

  const cls = await get('/api/class?id=SSC1');
  assert.strictEqual(cls.status, 200);
  assert.deepStrictEqual(cls.body.categories, [
    { name: 'Tests', weight: 60, earned: 85, possible: 100 },
    { name: 'Homework', weight: 40, earned: 10, possible: 10 },
  ]);
  assert.deepStrictEqual(cls.body.upcoming.map((u) => [u.name, u.category, u.due, u.points]), [
    ['Test 2', 'Tests', '2027-01-08', '50'], ['Test 3', 'Tests', '2027-01-15', '50'],
  ]);
  assert.strictEqual((await get('/api/class?id=../x')).status, 400);

  const out = await fetch(base + '/api/logout', { method: 'POST', headers: { cookie: sid } });
  assert.strictEqual(out.status, 200);
  assert.strictEqual((await get('/api/grades')).status, 401);
});

test('bad password stops after two tries so Aspen does not lock the account', async () => {
  assert.strictEqual((await login('STU999', 'wrong')).status, 401);
  assert.strictEqual((await login('STU999', 'wrong')).status, 401);
  const third = await login('STU999', 'wrong');
  assert.strictEqual(third.status, 429);
});

test('broken request body gets a clear error', async () => {
  const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{oops' });
  assert.strictEqual(r.status, 400);
});
