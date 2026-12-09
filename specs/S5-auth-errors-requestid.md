# S5 (cross-cutting): API keys, one error format, request ids

This changes every route. All existing tests must be updated to the new behavior.

## A. API key
- `createApp(db, options)` accepts an optional second argument. When `options.apiKey` is a non-empty string, every request
  whose path starts with `/api/` must send header `x-api-key` equal to it. Missing or wrong key -> **401** (error code `unauthorized`).
- `/r/:code` stays public. When `options.apiKey` is not given, no key is required (local development).
- `demo-app/server.mjs` passes `process.env.API_KEY` as `apiKey`.

## B. One error format
- Every error response, from every route, the unknown-route 404 and the 500 handler, uses
  `{"error": {"code": "<code>", "message": "<human readable sentence>"}}`.
- The codes stay the same as today: `not_found`, `invalid_url`, `invalid_json`, `internal`, plus `unauthorized`.
- `message` is a non-empty string.

## C. Request ids
- Every response (success and error, including redirects) has header `x-request-id`.
- If the request sent `x-request-id` (1..128 chars of `[A-Za-z0-9-]`), echo it back; otherwise generate a new unique id.

## Rules for every change
- The app is `demo-app/` (Node 26, built-in `node:sqlite` and `node:test`, no npm packages). Do not add dependencies.
- Keep the exports `createApp` from `demo-app/src/app.mjs` and `openDb` from `demo-app/src/db.mjs` working with the call shapes above.
- Every new behavior gets a test in `demo-app/test/`. The full suite runs with `node --test demo-app/test/` from the repo root and must pass.
