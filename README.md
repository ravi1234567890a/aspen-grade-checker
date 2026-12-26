# Aspen Grade & Schedule Viewer (unofficial)

Log in on your own site and see grades and schedule. Built for Lexington (`ma-lexington.myfollett.com`).

## Run

Needs Node 20+ on a host that runs server code (VPS, Render, Railway, etc). Static hosting such as GitHub Pages will not work.

```
npm install
npm start
```

Put it behind HTTPS on your domain. Never serve the login over plain HTTP.

Check it works: `npm test` (uses a stand-in Aspen, no real account needed). `GET /healthz` answers `{"ok":true}` for your host's health check.

## Using it on a school Chromebook

A school Chromebook can't run `node`, so it has to use the hosted site:

1. Deploy this on a host that runs Node (for example a Render or Railway web service: build `npm install`, start `npm start`), or a VPS behind Caddy or nginx.
2. Point a subdomain of your domain at it (for example `grades.yourdomain.com`) and turn on HTTPS. Use the normal port 443; school networks often block other ports.
3. Log in once yourself from a home computer to check it reaches Aspen.
4. On the Chromebook, open `https://grades.yourdomain.com` and log in with the Aspen login ID (it starts with STU, not the Google email).

If the page doesn't open at school, the school's web filter is blocking the new domain; that can't be fixed in code. The Aspen password is often the same as the school Google password, and some school Chromebooks warn or report when that password is typed into another site.

Settings (environment variables): `PORT`, `SECURE_COOKIE=1` (if your proxy does not send `X-Forwarded-Proto`), `ASPEN_DEPLOYMENT` (another district that uses the same new login page).

## Your site's API

| Route | What it does |
| --- | --- |
| `POST /api/login` | JSON `{username, password}`, sets a session cookie |
| `GET /api/grades` | `{columns, rows}` |
| `GET /api/schedule` | `{matrix, list}` |
| `GET /api/class?id=` | category weights, scores and upcoming work |
| `POST /api/logout` | ends the session |

## Aspen links it uses

All on `https://ma-lexington.myfollett.com`:

| Path | Purpose |
| --- | --- |
| `/app/rest/i18n/locales` | start a session |
| `/app/rest/auth` | log in |
| `/app/rest/aspen/sso?deploymentId=ma-lexington` | hand off into Aspen |
| `/aspen/home.do` | confirm the login |
| `/aspen/rest/users/students` | student id |
| `/aspen/rest/lists/academics.classes.list` | grades (JSON) |
| `/aspen/portalClassList.do?navkey=academics.classes.list` | grades fallback |
| `/aspen/studentScheduleContextList.do?navkey=myInfo.sch.list` | schedule list |
| `/aspen/studentScheduleMatrix.do?navkey=myInfo.sch.matrix` | schedule grid |

The **What do I need?** tab works out the score needed on your next tests to keep an average. It also uses `/aspen/rest/studentSchedule/{class}/gradeTerms`, `/academics` and `/categoryDetails/pastDue|upcoming`.

Passwords are never saved or logged. Sessions live in memory and end after 20 minutes without use.

The tab also fills in how many tests are left and their points from the upcoming work Aspen lists in that category.

Endpoints learned from [zoron](https://github.com/halp1/zoron), [aspine](https://github.com/Sampriv/aspine) and [FollettAspen-GradeViewer](https://github.com/NicholasDawson/FollettAspen-GradeViewer).
