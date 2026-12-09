# S1 (small fix): unknown short code must return 404, not 500

## Problem
`GET /r/:code` with a code that does not exist crashes the handler and returns HTTP 500 `{"error":"internal"}`.

## Required behavior
- `GET /r/<unknown code>` returns **404** with content-type `application/json` and body `{"error":"not_found"}`.
- `GET /r/<known code>` still returns **302** with the `location` header set to the stored URL.
- Add a regression test for the unknown-code case.

## Rules for every change
- The app is `demo-app/` (Node 26, built-in `node:sqlite` and `node:test`, no npm packages). Do not add dependencies.
- Keep the exports `createApp` from `demo-app/src/app.mjs` and `openDb` from `demo-app/src/db.mjs` working with the call shapes below.
- Every new behavior gets a test in `demo-app/test/`. The full suite runs with `node --test demo-app/test/` from the repo root and must pass.
- Error bodies use the existing shape `{"error": "<code>"}` unless this spec says otherwise.
