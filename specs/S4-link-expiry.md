# S4 (feature): links that expire

## Required behavior
- `createApp(db, options)` accepts an optional second argument. `options.now` is a function returning the current time in
  milliseconds; default `Date.now`. The app must read the current time only through it (so tests can control time).
- `POST /api/links` accepts an optional `expires_in`: an integer number of seconds, 1..31536000.
  - Any other value (0, negative, a fraction, a string, more than 31536000) -> **400** `{"error":"invalid_expires_in"}`.
  - The 201 response gains `"expires_at"`: an ISO 8601 UTC string (`now + expires_in`), or `null` when no expiry was given.
- A link is expired when `now >= expires_at`.
  - `GET /r/:code` of an expired link -> **410** `{"error":"expired"}` (no redirect).
  - `GET /api/links/:code` of an expired link -> **410** `{"error":"expired"}`.
  - Before expiry both behave as today; `GET /api/links/:code` also includes `expires_at`.
- `openDb(file)` must also open a database file created by the current version (no expiry column): add the column when
  missing; existing links never expire.

## Rules for every change
- The app is `demo-app/` (Node 26, built-in `node:sqlite` and `node:test`, no npm packages). Do not add dependencies.
- Keep the exports `createApp` from `demo-app/src/app.mjs` and `openDb` from `demo-app/src/db.mjs` working with the call shapes below.
- Every new behavior gets a test in `demo-app/test/`. The full suite runs with `node --test demo-app/test/` from the repo root and must pass.
- Error bodies use the existing shape `{"error": "<code>"}` unless this spec says otherwise.
