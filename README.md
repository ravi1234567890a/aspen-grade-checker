# Aspen Grade Viewer

A simple browser page that shows your grades and class schedule from Aspen (default: Lexington, `ma-lexington.myfollett.com`).

## Run it

You need Node 18 or newer. There is nothing to install.

```
node server.js
```

Open http://localhost:3000, enter your Aspen login and click Load.

## Why a server?

Browsers block pages from logging in to another site (CORS), so `server.js` does the login on your computer and hands the page the tables. Your password is only sent to your school's Aspen site and is never saved.

## Other districts

Change the host box to your district's address, for example `ct-portland.myfollett.com`.

## Notes

- The Grades tab reads Aspen's class list page, and the Schedule tab reads the student schedule page. Both are shown as the tables Aspen returns.
- Idea based on [FollettAspen-GradeViewer](https://github.com/NicholasDawson/FollettAspen-GradeViewer).
