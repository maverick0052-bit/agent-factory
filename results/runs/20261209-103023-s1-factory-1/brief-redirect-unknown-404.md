# Task redirect-unknown-404: Return JSON 404 for unknown short code on /r/:code

Worktree: C:/Users/user/AppData/Local/Temp/claude/s/435406163587/scratchpad/bench/20261209-103023-s1-factory-1/.worktrees/20261209-103023-s1-factory-1/redirect-unknown-404
Every path in this task is relative to that worktree. Read, Edit and Write only under C:/Users/user/AppData/Local/Temp/claude/s/435406163587/scratchpad/bench/20261209-103023-s1-factory-1/.worktrees/20261209-103023-s1-factory-1/redirect-unknown-404/ using absolute paths.
Run tests from the worktree, for example: cd "C:/Users/user/AppData/Local/Temp/claude/s/435406163587/scratchpad/bench/20261209-103023-s1-factory-1/.worktrees/20261209-103023-s1-factory-1/redirect-unknown-404" && node --test demo-app/test/links.test.mjs

```json
{
  "id": "redirect-unknown-404",
  "title": "Return JSON 404 for unknown short code on /r/:code",
  "depends_on": [],
  "files_write": [
    "demo-app/src/routes/redirect.mjs",
    "demo-app/test/links.test.mjs"
  ],
  "files_read": [
    "demo-app/src/routes/redirect.mjs",
    "demo-app/src/routes/get-link.mjs",
    "demo-app/src/http.mjs",
    "demo-app/test/links.test.mjs",
    "demo-app/test/helpers.mjs"
  ],
  "test_files": [
    "demo-app/test/links.test.mjs"
  ],
  "forbidden": [
    "demo-app/src/app.mjs",
    "demo-app/src/db.mjs",
    "demo-app/src/http.mjs",
    "demo-app/src/validate.mjs",
    "demo-app/src/routes/create.mjs",
    "demo-app/src/routes/get-link.mjs",
    "demo-app/test/helpers.mjs",
    "demo-app/server.mjs"
  ],
  "instructions": "Step 1: edit demo-app/src/routes/redirect.mjs. Add the import line `import { json } from '../http.mjs';` at the top (the same helper demo-app/src/routes/get-link.mjs uses). In the handler, after `const row = db.prepare('SELECT url FROM links WHERE code = ?').get(params.code);`, add the line `if (!row) return json(res, 404, { error: 'not_found' });` BEFORE the existing `res.writeHead(302, { location: row.url });`. Today row is undefined for an unknown code and `row.url` throws, which yields a 500. Keep method 'GET', path '/r/:code' and the 302 behavior unchanged. Step 2: in demo-app/test/links.test.mjs add a new test after the existing 'GET /r/:code redirects to the long URL' test, named 'GET /r/:code with an unknown code is a JSON 404'. It calls `app.api('/r/zzzzzz')` and asserts status 404, that `r.headers.get('content-type')` is 'application/json', and that `await r.json()` deepEquals { error: 'not_found' }. Reuse the existing `app` from `start()` and the existing imports. Do not change other tests, other source files, or add dependencies. Run `node --test demo-app/test/` and make sure the whole suite passes.",
  "acceptance": [
    {
      "id": "AC1",
      "text": "GET /r/zzzzzz (a code that was never created) returns status 404 with content-type application/json and body {\"error\":\"not_found\"}.",
      "how": "test"
    },
    {
      "id": "AC2",
      "text": "GET /r/<code of a created link> still returns 302 with the location header equal to the stored URL (existing test still passes).",
      "how": "test"
    },
    {
      "id": "AC3",
      "text": "demo-app/test/links.test.mjs contains a new test that requests an unknown code on /r/ and asserts 404, JSON content-type and the not_found body.",
      "how": "review"
    },
    {
      "id": "AC4",
      "text": "Only demo-app/src/routes/redirect.mjs and demo-app/test/links.test.mjs are changed, and no dependency is added.",
      "how": "scope"
    },
    {
      "id": "AC5",
      "text": "The full suite command node --test demo-app/test/ passes.",
      "how": "test"
    }
  ],
  "edge_cases": [
    {
      "input": "GET /r/zzzzzz with no such row",
      "expected": "404, content-type application/json, body {\"error\":\"not_found\"}"
    },
    {
      "input": "GET /r/ followed by a code that exists",
      "expected": "302 with location header set to the stored URL, empty body"
    },
    {
      "input": "GET /r/ with an empty code",
      "expected": "unchanged existing behavior, handled by the router (JSON 404 not_found from the unknown-route path); no new code needed"
    }
  ],
  "test_command": "node --test demo-app/test/links.test.mjs"
}
```
