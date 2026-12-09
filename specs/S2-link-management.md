# S2 (feature): list, delete and update links

Three new endpoints. They are independent of each other.

## A. List links: `GET /api/links`
- Query parameters: `limit` (integer 1..100, default 20) and `offset` (integer >= 0, default 0).
- Response **200**: `{"links": [{"code","url","created_at"}, ...], "total": <number of links in the database>}`.
- Order: oldest first (insertion order).
- `limit` that is not an integer in 1..100 (for example `0`, `101`, `abc`, `1.5`) -> **400** `{"error":"invalid_limit"}`.
- `offset` that is not an integer >= 0 (for example `-1`, `x`) -> **400** `{"error":"invalid_offset"}`.
- An offset past the end returns `{"links": [], "total": <n>}`.

## B. Delete a link: `DELETE /api/links/:code`
- Existing code -> **204** with an empty body. Afterwards `GET /api/links/:code` returns 404 `{"error":"not_found"}`.
- Unknown code -> **404** `{"error":"not_found"}`.

## C. Change a link's target: `PATCH /api/links/:code`
- Body `{"url": "<new url>"}`. The URL must pass `isValidUrl` from `demo-app/src/validate.mjs`; otherwise **400** `{"error":"invalid_url"}`.
- Body that is not JSON -> **400** `{"error":"invalid_json"}`.
- Unknown code -> **404** `{"error":"not_found"}`.
- Success -> **200** `{"code","url","created_at"}` with the new url. `code` and `created_at` do not change.

## Rules for every change
- The app is `demo-app/` (Node 26, built-in `node:sqlite` and `node:test`, no npm packages). Do not add dependencies.
- Keep the exports `createApp` from `demo-app/src/app.mjs` and `openDb` from `demo-app/src/db.mjs` working with the call shapes below.
- Every new behavior gets a test in `demo-app/test/`. The full suite runs with `node --test demo-app/test/` from the repo root and must pass.
- Error bodies use the existing shape `{"error": "<code>"}` unless this spec says otherwise.
