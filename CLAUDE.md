# Flex Khata — notes for Claude Code

Plain HTML/CSS/JS web app, no build step. Open `index.html` (or run `npm start` → http://localhost:8080).
Read README.md first: it explains every screen, the data model and the files.

- Edit only files in `js/`, `css/app.css`, `index.html`. `vendor/` and `fonts/` are copied by `npm run vendor`; don't hand-edit.
- After any change: `npm run format`, `npm run test:unit`, `npm run test:e2e` (needs Chrome; set CHROME_PATH if not found), then `npm run build` to refresh `dist/Flex-Khata.html`.
- Money/quantity arithmetic lives in `js/engine.js`, `js/stock.js`, `js/cash.js` — add a case to `tests/engine.test.js` when you change it.
- UI text is English. Client-facing material must not mention Claude — say "software development".
- Never put real Firebase credentials or party data in the repo; `js/config.js` ships with `firebase: null`.
