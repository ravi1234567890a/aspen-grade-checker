// A small stand-in for Aspen, so the login and data flow can be tested without a real account.
const http = require('http');

const USER = 'STU123', PASS = 'right-pass';

function cookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(/;\s*/).filter(Boolean).map((c) => {
    const i = c.indexOf('=');
    return [c.slice(0, i), c.slice(i + 1)];
  }));
}

function startMockAspen() {
  const sessions = new Set(); // JSESSIONIDs that finished the login
  let n = 0;
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const c = cookies(req);
    const json = (status, body, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(JSON.stringify(body)); };
    const html = (body) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(body); };
    const signedIn = sessions.has(c.JSESSIONID);

    if (url.pathname === '/app/rest/i18n/locales') {
      return json(200, ['en_US'], { 'set-cookie': [`JSESSIONID=s${++n}; Path=/`, 'XSRF-TOKEN=tok%3D1; Path=/'] });
    }
    if (url.pathname === '/app/rest/auth' && req.method === 'POST') {
      if (req.headers['x-xsrf-token'] !== 'tok=1') return json(403, { message: 'Missing XSRF token' });
      let body = '';
      for await (const chunk of req) body += chunk;
      const form = new URLSearchParams(body);
      if (form.get('username') !== USER || form.get('password') !== PASS) return json(401, { message: 'Invalid login.' });
      return json(200, { aspenUrl: '/aspen/logonSSO.do' });
    }
    if (url.pathname === '/app/rest/aspen/sso') { res.writeHead(302, { location: '/aspen/ssoDone' }); return res.end(); }
    if (url.pathname === '/aspen/ssoDone') return html('ok');
    if (url.pathname === '/aspen/logonSSO.do') {
      if (!c.user) return html('no user');
      sessions.add(c.JSESSIONID);
      res.writeHead(302, { location: '/aspen/home.do' });
      return res.end();
    }
    if (!signedIn) { res.writeHead(302, { location: '/aspen-login/' }); return res.end(); }

    if (url.pathname === '/aspen/home.do') return html('<input name="org.apache.struts.taglib.html.TOKEN" value="x">');
    if (url.pathname === '/aspen/rest/users/students') return json(200, [{ studentOid: 'STD1' }]);
    if (url.pathname === '/aspen/rest/lists/academics.classes.list') {
      return json(200, [
        { oid: 'SSC1', relSscMstOid_mstDescription: 'Algebra II', relSscMstOid_mstStaffView: [{ name: 'Smith, A' }], sscTermView: 'FY', cfTermAverage: 88.5 },
        { oid: 'SSC2', relSscMstOid_mstDescription: 'Biology', relSscMstOid_mstStaffView: [], sscTermView: 'FY', cfTermAverage: null },
      ]);
    }
    if (url.pathname === '/aspen/rest/lists/academics.classes.list/studentGradeTerms') {
      return json(200, [{ gradeTermId: 'Q1', oid: 'GTM1' }, { gradeTermId: 'Q2', oid: 'GTM2' }]);
    }
    const m = /^\/aspen\/rest\/studentSchedule\/(\w+)\/(gradeTerms|academics|categoryDetails\/(pastDue|upcoming))$/.exec(url.pathname);
    if (m) {
      if (m[2] === 'gradeTerms') return json(200, { currentTermIndex: 1 });
      if (m[2] === 'academics') {
        return json(200, { averageSummary: [
          { category: 'Tests', categoryOid: 'CAT1', percentageQ2: '60' },
          { category: 'Homework', categoryOid: 'CAT2', percentageQ2: '40' },
          { category: 'Gradebook average', percentageQ2: '' },
        ] });
      }
      if (url.searchParams.get('gradeTermOid') !== 'GTM2') return json(400, { message: 'wrong term' });
      if (m[3] === 'pastDue') {
        return json(200, [
          { name: 'Test 1', categoryOid: 'CAT1', scoreElements: [{ score: '85', pointMax: '100' }] },
          { name: 'HW 1', categoryOid: 'CAT2', scoreElements: [{ score: '10', pointMax: '10' }] },
          { name: 'HW 2', categoryOid: 'CAT2', scoreElements: [{ score: 'Exc', pointMax: '10' }] },
        ]);
      }
      return json(200, [
        { name: 'Test 2', categoryOid: 'CAT1', dueDate: Date.UTC(2027, 0, 8), scoreElements: [{ pointMax: '50' }] },
        { name: 'Test 3', categoryOid: 'CAT1', dueDate: Date.UTC(2027, 0, 15), scoreElements: [{ pointMax: '50' }] },
      ]);
    }
    if (url.pathname === '/aspen/studentScheduleContextList.do') {
      return html('<div id="dataGrid"><table><tr><th><input type="checkbox"></th><th>Course</th><th>Room</th></tr><tr><td></td><td>Algebra II</td><td>201</td></tr></table></div>');
    }
    if (url.pathname === '/aspen/studentScheduleMatrix.do') {
      return html('<table cellspacing="1"><tr><th>Period</th><th>Mon</th></tr><tr><td>1</td><td>Algebra II<br>Smith<br>201</td></tr></table>');
    }
    json(404, { message: 'not found' });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, base: `http://127.0.0.1:${server.address().port}`, USER, PASS })));
}

module.exports = { startMockAspen };
