# Task auth-errors-requestid: API key check, single error format, request ids

Worktree: C:/Users/user/AppData/Local/Temp/claude/s/435406163587/scratchpad/bench/20261209-104247-s5-factory-1/.worktrees/20261209-104247-s5-factory-1/auth-errors-requestid
Every path in this task is relative to that worktree. Read, Edit and Write only under C:/Users/user/AppData/Local/Temp/claude/s/435406163587/scratchpad/bench/20261209-104247-s5-factory-1/.worktrees/20261209-104247-s5-factory-1/auth-errors-requestid/ using absolute paths.
Run tests from the worktree, for example: cd "C:/Users/user/AppData/Local/Temp/claude/s/435406163587/scratchpad/bench/20261209-104247-s5-factory-1/.worktrees/20261209-104247-s5-factory-1/auth-errors-requestid" && node --test demo-app/test/s5.test.mjs

```json
{
  "id": "auth-errors-requestid",
  "title": "API key check, single error format, request ids",
  "depends_on": [],
  "files_write": [
    "demo-app/src/app.mjs",
    "demo-app/src/http.mjs",
    "demo-app/src/routes/create.mjs",
    "demo-app/src/routes/get-link.mjs",
    "demo-app/server.mjs",
    "demo-app/test/helpers.mjs",
    "demo-app/test/links.test.mjs",
    "demo-app/test/s5.test.mjs"
  ],
  "files_read": [
    "demo-app/src/app.mjs",
    "demo-app/src/http.mjs",
    "demo-app/src/routes/create.mjs",
    "demo-app/src/routes/get-link.mjs",
    "demo-app/src/routes/redirect.mjs",
    "demo-app/server.mjs",
    "demo-app/test/helpers.mjs",
    "demo-app/test/links.test.mjs"
  ],
  "test_files": [
    "demo-app/test/s5.test.mjs",
    "demo-app/test/links.test.mjs"
  ],
  "forbidden": [
    "demo-app/src/db.mjs",
    "demo-app/src/validate.mjs",
    "demo-app/src/routes/redirect.mjs",
    "scripts/",
    "schemas/",
    ".claude/"
  ],
  "instructions": "Work only in demo-app/. No npm packages. Node built-ins only (node:crypto is allowed).\n\nStep 1, demo-app/src/http.mjs: add and export `errorBody(code, message)` returning `{ error: { code, message } }`. Add and export `MESSAGES`, an object mapping code to a non-empty sentence: not_found 'The requested resource was not found.', invalid_url 'The url field must be a valid http or https URL of at most 2048 characters.', invalid_json 'The request body is not valid JSON.', internal 'Internal server error.', unauthorized 'A valid x-api-key header is required.'. Add and export `sendError(res, status, code)` that calls `json(res, status, errorBody(code, MESSAGES[code]))`. Keep `json`, `HttpError` (constructor stays `(status, code)`) and `readJson` exports working with the same signatures.\n\nStep 2, demo-app/src/routes/create.mjs and get-link.mjs: replace the two `json(res, 400, { error: 'invalid_url' })` and `json(res, 404, { error: 'not_found' })` calls with `sendError(res, 400, 'invalid_url')` and `sendError(res, 404, 'not_found')`. Change nothing else in them. Do NOT edit routes/redirect.mjs.\n\nStep 3, demo-app/src/app.mjs: change the signature to `createApp(db, options = {})`. At the very top of the inner `handle(req, res)`, before the try block, compute the request id: take `req.headers['x-request-id']`; if it is a string matching /^[A-Za-z0-9-]{1,128}$/ use it, otherwise use `crypto.randomUUID()` (import crypto from 'node:crypto'). Call `res.setHeader('x-request-id', id)` so that every later `res.writeHead` (including the 302 in redirect.mjs, which passes only a location header) keeps the header. Inside the try block, after parsing the URL and before route matching: if `typeof options.apiKey === 'string' && options.apiKey !== ''` and `url.pathname.startsWith('/api/')` and `req.headers['x-api-key'] !== options.apiKey`, return `sendError(res, 401, 'unauthorized')`. The auth check runs before route matching, so an unknown /api/ path with a wrong key is 401, not 404. Paths not starting with '/api/' (such as /r/:code and unknown routes) never need a key. Replace the unknown-route response with `sendError(res, 404, 'not_found')`. In the catch block, HttpError becomes `sendError(res, e.status, e.code)` and the 500 becomes `sendError(res, 500, 'internal')`.\n\nStep 4, demo-app/server.mjs: pass `{ apiKey: process.env.API_KEY }` as the second argument to createApp.\n\nStep 5, demo-app/test/helpers.mjs: change `start(db = openDb())` to `start(db = openDb(), options = {})` and call `createApp(db, options)`. Existing callers keep working.\n\nStep 6, demo-app/test/links.test.mjs: update the three assertions that compare against `{ error: 'invalid_url' }`, `{ error: 'invalid_json' }` and `{ error: 'not_found' }` (two of the not_found ones) to the new shape. Use `assert.equal(b.error.code, 'invalid_url')` plus `assert.equal(typeof b.error.message, 'string')` and a non-empty check, or deepEqual against the full object using MESSAGES imported from ../src/http.mjs.\n\nStep 7, create demo-app/test/s5.test.mjs (node:test, same style as links.test.mjs, import start from ./helpers.mjs). Start one app with `start(undefined, { apiKey: 'secret' })` and one with `start()` (no key). Cover every acceptance item below. Close both servers in `after`.",
  "acceptance": [
    {
      "id": "AC1",
      "text": "With apiKey 'secret', POST /api/links and GET /api/links/:code without x-api-key return 401 with body {error:{code:'unauthorized',message:<non-empty string>}}.",
      "how": "test"
    },
    {
      "id": "AC2",
      "text": "With apiKey 'secret', a request to /api/links with header x-api-key 'wrong' returns 401, and with x-api-key 'secret' POST /api/links returns 201.",
      "how": "test"
    },
    {
      "id": "AC3",
      "text": "With apiKey 'secret', GET /r/:code for an existing code returns 302 without any x-api-key header.",
      "how": "test"
    },
    {
      "id": "AC4",
      "text": "When createApp is called with no options (or apiKey is an empty string), /api/ requests succeed without x-api-key.",
      "how": "test"
    },
    {
      "id": "AC5",
      "text": "Error bodies for invalid_url (400), invalid_json (400), not_found on GET /api/links/zzzzzz (404), the unknown route /nope (404) and unauthorized (401) all have the shape {error:{code,message}} with the codes invalid_url, invalid_json, not_found, not_found, unauthorized and a non-empty string message.",
      "how": "test"
    },
    {
      "id": "AC6",
      "text": "The 500 handler returns 500 with {error:{code:'internal',message:<non-empty string>}}, proven by a test that passes a db whose prepare() throws.",
      "how": "test"
    },
    {
      "id": "AC7",
      "text": "Every response has an x-request-id header: 201, 400, 401, 404, 500 and the 302 redirect.",
      "how": "test"
    },
    {
      "id": "AC8",
      "text": "A request sending x-request-id 'abc-123' gets 'abc-123' back; a request sending none gets a non-empty id, and two such requests get different ids.",
      "how": "test"
    },
    {
      "id": "AC9",
      "text": "A request sending an invalid x-request-id (129 characters, or containing a space or underscore, or empty) does not get it echoed; the response carries a newly generated id.",
      "how": "test"
    },
    {
      "id": "AC10",
      "text": "demo-app/server.mjs passes { apiKey: process.env.API_KEY } to createApp, and the exports createApp and openDb keep working with the old one-argument call.",
      "how": "review"
    },
    {
      "id": "AC11",
      "text": "demo-app/src/db.mjs, demo-app/src/validate.mjs and demo-app/src/routes/redirect.mjs are unchanged, and `node --test demo-app/test/` passes.",
      "how": "scope"
    }
  ],
  "edge_cases": [
    {
      "input": "apiKey 'secret', GET /api/links/zzzzzz with no key",
      "expected": "401 unauthorized (not 404)"
    },
    {
      "input": "apiKey 'secret', GET /nope with no key",
      "expected": "404 {error:{code:'not_found',message:non-empty}} because the path does not start with /api/"
    },
    {
      "input": "apiKey '' (empty string)",
      "expected": "no key required, /api/links works without header"
    },
    {
      "input": "x-request-id of exactly 128 characters 'a'",
      "expected": "echoed back unchanged"
    },
    {
      "input": "x-request-id of 129 characters",
      "expected": "not echoed, a generated id is returned"
    },
    {
      "input": "x-request-id 'bad id!' or 'a_b'",
      "expected": "not echoed, a generated id is returned"
    },
    {
      "input": "POST /api/links with body '{nope' and x-request-id 'r1'",
      "expected": "400 invalid_json in the new shape and header x-request-id: r1"
    },
    {
      "input": "GET /api/links/%E0%A4%A (malformed percent encoding)",
      "expected": "500 {error:{code:'internal',...}} with an x-request-id header, because decodeURIComponent throws inside the try block"
    }
  ],
  "test_command": "node --test demo-app/test/s5.test.mjs"
}
```
