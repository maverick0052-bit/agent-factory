# Task update-link: Add PATCH /api/links/:code endpoint

Worktree: C:/Users/user/AppData/Local/Temp/claude/s/435406163587/scratchpad/bench/20261209-103231-s2-factory-1/.worktrees/20261209-103231-s2-factory-1/update-link
Every path in this task is relative to that worktree. Read, Edit and Write only under C:/Users/user/AppData/Local/Temp/claude/s/435406163587/scratchpad/bench/20261209-103231-s2-factory-1/.worktrees/20261209-103231-s2-factory-1/update-link/ using absolute paths.
Run tests from the worktree, for example: cd "C:/Users/user/AppData/Local/Temp/claude/s/435406163587/scratchpad/bench/20261209-103231-s2-factory-1/.worktrees/20261209-103231-s2-factory-1/update-link" && node --test demo-app/test/update-link.test.mjs

```json
{
  "id": "update-link",
  "title": "Add PATCH /api/links/:code endpoint",
  "depends_on": [],
  "files_write": [
    "demo-app/src/routes/update-link.mjs",
    "demo-app/test/update-link.test.mjs"
  ],
  "files_read": [
    "demo-app/src/app.mjs",
    "demo-app/src/http.mjs",
    "demo-app/src/validate.mjs",
    "demo-app/src/routes/create.mjs",
    "demo-app/src/routes/get-link.mjs",
    "demo-app/test/helpers.mjs",
    "demo-app/test/links.test.mjs"
  ],
  "test_files": [
    "demo-app/test/update-link.test.mjs"
  ],
  "forbidden": [
    "demo-app/src/app.mjs",
    "demo-app/src/db.mjs",
    "demo-app/src/http.mjs",
    "demo-app/src/validate.mjs",
    "demo-app/src/routes/create.mjs",
    "demo-app/src/routes/get-link.mjs",
    "demo-app/src/routes/redirect.mjs",
    "demo-app/src/routes/list-links.mjs",
    "demo-app/src/routes/delete-link.mjs",
    "demo-app/test/links.test.mjs",
    "demo-app/test/helpers.mjs"
  ],
  "instructions": "Create the new file demo-app/src/routes/update-link.mjs. app.mjs loads every .mjs file in src/routes automatically, so do not edit app.mjs. The file default-exports { method: 'PATCH', path: '/api/links/:code', async handler({ req, res, db, params }) } and imports json and readJson from '../http.mjs' and isValidUrl from '../validate.mjs', in the style of src/routes/create.mjs. Steps in this order: (1) const body = await readJson(req); readJson throws HttpError 400 invalid_json for non-JSON bodies and app.mjs turns that into the response, so do not catch it. (2) if !isValidUrl(body?.url) respond json(res, 400, { error: 'invalid_url' }) and return; this also covers a JSON body of null, an array, a missing url and a non-string url. (3) const row = db.prepare('UPDATE links SET url = ? WHERE code = ? RETURNING code, url, created_at').get(body.url, params.code). (4) if row is undefined respond json(res, 404, { error: 'not_found' }) and return. (5) json(res, 200, row). The validation order means an invalid body for an unknown code returns 400, not 404. Response has only code, url and created_at (no short_url). Write demo-app/test/update-link.test.mjs using node:test and start() from ./helpers.mjs, creating links with POST /api/links and sending PATCH with api(path, { method: 'PATCH', json: {...} }) or a raw body string via the body option for the invalid JSON case. Close the server in an after hook. Do not change any existing file. Do not add dependencies.",
  "acceptance": [
    {
      "id": "AC1",
      "text": "PATCH /api/links/:code with {\"url\":\"https://example.org/new\"} on an existing code returns 200 with body {code, url, created_at} where url is the new url and code and created_at equal the values returned when the link was created.",
      "how": "test"
    },
    {
      "id": "AC2",
      "text": "After a successful PATCH, GET /api/links/:code returns the new url.",
      "how": "test"
    },
    {
      "id": "AC3",
      "text": "PATCH with url 'ftp://x.org', 'not a url', a number 5, or a missing url key returns 400 {\"error\":\"invalid_url\"} and the stored url is unchanged.",
      "how": "test"
    },
    {
      "id": "AC4",
      "text": "PATCH with raw body '{not json' returns 400 {\"error\":\"invalid_json\"}.",
      "how": "test"
    },
    {
      "id": "AC5",
      "text": "PATCH /api/links/unknown with a valid url returns 404 {\"error\":\"not_found\"}.",
      "how": "test"
    },
    {
      "id": "AC6",
      "text": "Only demo-app/src/routes/update-link.mjs and demo-app/test/update-link.test.mjs are created or changed.",
      "how": "scope"
    }
  ],
  "edge_cases": [
    {
      "input": "PATCH body {} on an existing code",
      "expected": "400 {\"error\":\"invalid_url\"}"
    },
    {
      "input": "PATCH body null (raw text 'null')",
      "expected": "400 {\"error\":\"invalid_url\"}"
    },
    {
      "input": "PATCH body with url of 2049 characters",
      "expected": "400 {\"error\":\"invalid_url\"}"
    },
    {
      "input": "PATCH empty body (empty string)",
      "expected": "400 {\"error\":\"invalid_json\"}"
    },
    {
      "input": "PATCH unknown code with invalid url",
      "expected": "400 {\"error\":\"invalid_url\"} (validation runs before lookup)"
    },
    {
      "input": "PATCH existing code with the same url it already has",
      "expected": "200 with unchanged row"
    }
  ],
  "test_command": "node --test demo-app/test/update-link.test.mjs"
}
```
