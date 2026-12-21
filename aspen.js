// Everything that talks to Aspen lives here.
const cheerio = require('cheerio');

const DEPLOYMENT = process.env.ASPEN_DEPLOYMENT || 'ma-lexington';
const BASE = process.env.ASPEN_BASE || `https://${DEPLOYMENT}.myfollett.com`;
const LOGIN_PAGE = `${BASE}/aspen-login/?deploymentId=${DEPLOYMENT}`;
const UA = 'Mozilla/5.0 (X11; CrOS x86_64) AppleWebKit/537.36 Chrome/131 Safari/537.36';

const API = {
  init: `${BASE}/app/rest/i18n/locales`,
  auth: `${BASE}/app/rest/auth`,
  sso: `${BASE}/app/rest/aspen/sso?deploymentId=${DEPLOYMENT}`,
  home: `${BASE}/aspen/home.do`,
  rest: `${BASE}/aspen/rest`,
  students: `${BASE}/aspen/rest/users/students`,
  classesJson: `${BASE}/aspen/rest/lists/academics.classes.list`,
  classesPage: `${BASE}/aspen/portalClassList.do?navkey=academics.classes.list`,
  scheduleList: `${BASE}/aspen/studentScheduleContextList.do?navkey=myInfo.sch.list`,
  scheduleMatrix: `${BASE}/aspen/studentScheduleMatrix.do?navkey=myInfo.sch.matrix`,
};

class AspenSession {
  constructor() {
    this.jar = new Map([['deploymentId', DEPLOYMENT], ['locale', 'en_US']]);
  }

  // fetch with a cookie jar, following redirects only within Aspen
  async request(url, opts = {}) {
    for (let hop = 0; hop < 10; hop++) {
      if (new URL(url).origin !== new URL(BASE).origin) throw new Error('Aspen redirected somewhere unexpected');
      const headers = {
        'user-agent': UA,
        referer: LOGIN_PAGE,
        deploymentid: DEPLOYMENT,
        cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join('; '),
        ...opts.headers,
      };
      if (this.jar.has('XSRF-TOKEN')) headers['x-xsrf-token'] = decodeURIComponent(this.jar.get('XSRF-TOKEN'));
      const res = await fetch(url, { ...opts, headers, redirect: 'manual', signal: AbortSignal.timeout(20000) });
      for (const c of res.headers.getSetCookie()) {
        const pair = c.split(';')[0];
        const i = pair.indexOf('=');
        this.jar.set(pair.slice(0, i), pair.slice(i + 1));
      }
      const next = res.headers.get('location');
      if (res.status >= 300 && res.status < 400 && next) {
        url = new URL(next, url).href;
        opts = {};
        continue;
      }
      return { status: res.status, text: await res.text() };
    }
    throw new Error('Too many redirects');
  }

  async login(username, password) {
    await this.request(API.init, { headers: { accept: 'application/json' } });
    const auth = await this.request(API.auth, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: new URLSearchParams({ username, password }).toString(),
    });
    let info = {};
    try { info = JSON.parse(auth.text); } catch {}
    if (auth.status !== 200) {
      const err = new Error(info.message || `Aspen refused the login (${auth.status})`);
      err.badLogin = [400, 401, 403].includes(auth.status);
      throw err;
    }
    await this.request(API.sso);
    this.jar.set('user', encodeURIComponent(auth.text));
    if (info.aspenUrl) await this.request(new URL(info.aspenUrl, BASE).href);
    const home = await this.request(API.home);
    if (home.status !== 200 || !home.text.includes('org.apache.struts.taglib.html.TOKEN')) {
      throw new Error('Signed in, but could not open the Aspen home page');
    }
  }

  async json(url) {
    const r = await this.request(url, { headers: { accept: 'application/json' } });
    if (r.status !== 200) throw new Error(`Aspen API returned ${r.status}`);
    return JSON.parse(r.text);
  }

  // Grades: JSON API first, the normal class list page if that fails
  async grades() {
    try {
      const [{ studentOid }] = await this.json(API.students);
      const query = new URLSearchParams({
        count: '50', offset: '1', sort: 'default', unique: 'true',
        selectedStudent: studentOid, customParams: 'selectedYear|current;selectedTerm|current',
      });
      const list = await this.json(`${API.classesJson}?${query}&fieldSetOid=fsnX2ClsMbl+++&filter=%23%23%23all`);
      if (!list.length) throw new Error('empty');
      return {
        ids: list.map((c) => c.oid),
        columns: ['Class', 'Teacher', 'Term', 'Grade'],
        rows: list.map((c) => [
          c.relSscMstOid_mstDescription || '',
          (c.relSscMstOid_mstStaffView || []).map((t) => t.name).join('; '),
          String(c.sscTermView || ''),
          String(c.cfTermAverage ?? ''),
        ]),
      };
    } catch {
      const page = await this.request(API.classesPage);
      return parseGrid(page.text);
    }
  }

  // Category weights, scores so far and upcoming work for one class (current quarter)
  async classDetail(id) {
    const [{ studentOid }] = await this.json(API.students);
    const { currentTermIndex } = await this.json(`${API.rest}/studentSchedule/${id}/gradeTerms`);
    const q = currentTermIndex + 1;
    const query = new URLSearchParams({
      count: '25', offset: '1', sort: 'default', unique: 'true', filter: '###all',
      selectedStudent: studentOid, customParams: 'selectedYear|current;selectedTerm|current',
    });
    const terms = await this.json(`${API.classesJson}/studentGradeTerms?${query}&fieldSetOid=fsnX2ClsMbl+++`);
    const term = terms.find((t) => t.gradeTermId === `Q${q}`);
    if (!term) throw new Error('No current quarter found');

    const { averageSummary } = await this.json(`${API.rest}/studentSchedule/${id}/academics`);
    const list = (kind) => this.json(`${API.rest}/studentSchedule/${id}/categoryDetails/${kind}?gradeTermOid=${term.oid}`);
    const [past, upcoming] = await Promise.all([list('pastDue'), list('upcoming')]);

    const categories = averageSummary
      .filter((c) => c.category !== 'Gradebook average')
      .map((c) => ({ oid: c.categoryOid, name: c.category, weight: parseFloat(c[`percentageQ${q}`]) || 0, earned: 0, possible: 0 }));
    for (const a of [...past, ...upcoming]) {
      const cat = categories.find((c) => c.oid === a.categoryOid);
      const { score, pointMax } = a.scoreElements?.[0] || {};
      const s = parseFloat(score), max = parseFloat(pointMax);
      if (cat && Number.isFinite(s) && max > 0) { cat.earned += s; cat.possible += max; }
    }
    return {
      categories: categories.map(({ oid, ...c }) => c),
      upcoming: upcoming.map((a) => ({
        name: a.name,
        category: categories.find((c) => c.oid === a.categoryOid)?.name || '',
        due: a.dueDate ? new Date(a.dueDate).toISOString().slice(0, 10) : '',
        points: a.scoreElements?.[0]?.pointMax ?? '',
      })),
    };
  }

  async schedule() {
    const list = await this.request(API.scheduleList);
    const matrix = await this.request(API.scheduleMatrix);
    return { matrix: parseMatrix(matrix.text), list: parseGrid(list.text) };
  }
}

const tidy = (s) => s.replace(/\s+/g, ' ').trim();

// Aspen's standard list page: <div id="dataGrid"><table>...
function parseGrid(html) {
  const $ = cheerio.load(html);
  const rows = $('#dataGrid table').first().find('> tbody > tr, > tr').toArray()
    .map((tr) => $(tr).children('th,td').toArray().map((td) => tidy($(td).text())));
  if (!rows.length) return { columns: [], rows: [] };
  const [head, ...body] = rows;
  const keep = head.map((_, i) => i).filter((i) => body.some((r) => r[i])); // drop checkbox/empty columns
  return { columns: keep.map((i) => head[i]), rows: body.map((r) => keep.map((i) => r[i] || '')) };
}

// Schedule grid: keep the line breaks inside each period box
function parseMatrix(html) {
  const $ = cheerio.load(html);
  $('br').replaceWith('\n');
  const table = $('table[cellspacing="1"]').first();
  return table.find('> tbody > tr, > tr').toArray()
    .map((tr) => $(tr).children('th,td').toArray()
      .map((td) => $(td).text().split('\n').map(tidy).filter(Boolean).join('\n')))
    .filter((r) => r.some(Boolean));
}

module.exports = { AspenSession, API };
