# Aspen Grade & Schedule Viewer

One HTML file (`index.html`). No install, no extension, no server, so it works on a school Chromebook.

## Use it

1. Open `index.html` (or the GitHub Pages link, if enabled) in Chrome.
2. In another tab, log in to Aspen normally.
3. Open **Academics > Classes** (grades) or **My Info > Schedule**.
4. Press Ctrl+A, then Ctrl+C.
5. Back in the viewer, pick **Grades** or **Schedule**, click the box, press Ctrl+V.

Your pasted tables are saved in your browser only (localStorage). Nothing is uploaded and no password is needed.

## Why paste?

Aspen blocks other websites from logging in for you (CORS), and a plain HTML file can't get around that without a bookmarklet, extension, or server. Pasting the page you already have open is the one way that works with none of those.

Pages used (from [FollettAspen-GradeViewer](https://github.com/NicholasDawson/FollettAspen-GradeViewer) and [aspine](https://github.com/Sampriv/aspine)): `portalClassList.do` for classes/grades and `studentScheduleMatrix.do` / `studentScheduleContextList.do` for the schedule.
