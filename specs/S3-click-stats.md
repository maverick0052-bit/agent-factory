# S3 (feature): click statistics

## Required behavior
- Every **successful** redirect `GET /r/:code` (a 302) adds 1 to that link's click count and sets its last-click time.
- New endpoint `GET /api/links/:code/stats` -> **200** `{"code": "<code>", "clicks": <integer>, "last_clicked_at": <ISO 8601 UTC string or null>}`.
  - A link that was never clicked has `"clicks": 0, "last_clicked_at": null`.
  - Unknown code -> **404** `{"error":"not_found"}`.
- `openDb(file)` must also open a database file created by the current version (table `links` with only `code, url, created_at`):
  add the new columns when they are missing, keep existing rows, and report their clicks as 0.
- `GET /api/links/:code` keeps its current response shape.

## Rules for every change
- The app is `demo-app/` (Node 26, built-in `node:sqlite` and `node:test`, no npm packages). Do not add dependencies.
- Keep the exports `createApp` from `demo-app/src/app.mjs` and `openDb` from `demo-app/src/db.mjs` working with the call shapes below.
- Every new behavior gets a test in `demo-app/test/`. The full suite runs with `node --test demo-app/test/` from the repo root and must pass.
- Error bodies use the existing shape `{"error": "<code>"}` unless this spec says otherwise.
