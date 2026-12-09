# Task list-links: Add GET /api/links list endpoint

Worktree: C:/Users/user/AppData/Local/Temp/claude/s/435406163587/scratchpad/bench/20261209-103231-s2-factory-1/.worktrees/20261209-103231-s2-factory-1/list-links
Every path in this task is relative to that worktree. Read, Edit and Write only under C:/Users/user/AppData/Local/Temp/claude/s/435406163587/scratchpad/bench/20261209-103231-s2-factory-1/.worktrees/20261209-103231-s2-factory-1/list-links/ using absolute paths.
Run tests from the worktree, for example: cd "C:/Users/user/AppData/Local/Temp/claude/s/435406163587/scratchpad/bench/20261209-103231-s2-factory-1/.worktrees/20261209-103231-s2-factory-1/list-links" && node --test demo-app/test/list-links.test.mjs

```json
{
  "id": "list-links",
  "title": "Add GET /api/links list endpoint",
  "depends_on": [],
  "files_write": [
    "demo-app/src/routes/list-links.mjs",
    "demo-app/test/list-links.test.mjs"
  ],
  "files_read": [
    "demo-app/src/app.mjs",
    "demo-app/src/http.mjs",
    "demo-app/src/routes/get-link.mjs",
    "demo-app/src/routes/create.mjs",
    "demo-app/test/helpers.mjs",
    "demo-app/test/links.test.mjs"
  ],
  "test_files": [
    "demo-app/test/list-links.test.mjs"
  ],
  "forbidden": [
    "demo-app/src/app.mjs",
    "demo-app/src/db.mjs",
    "demo-app/src/http.mjs",
    "demo-app/src/validate.mjs",
    "demo-app/src/routes/create.mjs",
    "demo-app/src/routes/get-link.mjs",
    "demo-app/src/routes/redirect.mjs",
    "demo-app/src/routes/delete-link.mjs",
    "demo-app/src/routes/update-link.mjs",
    "demo-app/test/links.test.mjs",
    "demo-app/test/helpers.mjs"
  ],
  "instructions": "Create the new file demo-app/src/routes/list-links.mjs. app.mjs loads every .mjs file in src/routes automatically, so do not edit app.mjs. The file default-exports { method: 'GET', path: '/api/links', handler({ res, db, query }) } in the same style as src/routes/get-link.mjs, and imports json from '../http.mjs'. query is a URLSearchParams. Steps in the handler: (1) Read limit: if query.has('limit') the raw string must match /^\\d+$/ and its Number value must be between 1 and 100 inclusive, otherwise respond json(res, 400, { error: 'invalid_limit' }) and return. If limit is absent use 20. An empty string value (?limit=) is invalid. (2) Read offset the same way: if present it must match /^\\d+$/ (so '-1', 'x', '1.5' and '' are invalid) otherwise json(res, 400, { error: 'invalid_offset' }); absent means 0. Check limit before offset, so a request with both invalid returns invalid_limit. (3) Query rows with db.prepare('SELECT code, url, created_at FROM links ORDER BY rowid LIMIT ? OFFSET ?').all(limit, offset). (4) Get total with db.prepare('SELECT COUNT(*) AS n FROM links').get().n and convert with Number(). (5) json(res, 200, { links: rows, total }). Rows must contain only code, url and created_at. Write demo-app/test/list-links.test.mjs using node:test and start() from ./helpers.mjs, creating links through POST /api/links; close the server in an after hook. Do not change any existing file. Do not add dependencies.",
  "acceptance": [
    {
      "id": "AC1",
      "text": "GET /api/links with no query on an empty database returns 200 with body {\"links\":[],\"total\":0}.",
      "how": "test"
    },
    {
      "id": "AC2",
      "text": "With 3 links created in order A, B, C, GET /api/links returns 200 with links in order A, B, C, each object having exactly the keys code, url, created_at, and total equal to 3.",
      "how": "test"
    },
    {
      "id": "AC3",
      "text": "GET /api/links?limit=2&offset=1 on links A, B, C returns links [B, C] and total 3; limit=1 returns only the first link while total stays 3.",
      "how": "test"
    },
    {
      "id": "AC4",
      "text": "limit values 0, 101, abc, 1.5 and the empty string each return 400 with body {\"error\":\"invalid_limit\"}.",
      "how": "test"
    },
    {
      "id": "AC5",
      "text": "offset values -1, x and 1.5 each return 400 with body {\"error\":\"invalid_offset\"}.",
      "how": "test"
    },
    {
      "id": "AC6",
      "text": "An offset past the end (offset=10 with 3 links) returns 200 with {\"links\":[],\"total\":3}.",
      "how": "test"
    },
    {
      "id": "AC7",
      "text": "Only demo-app/src/routes/list-links.mjs and demo-app/test/list-links.test.mjs are created or changed.",
      "how": "scope"
    }
  ],
  "edge_cases": [
    {
      "input": "GET /api/links?limit=100",
      "expected": "200, accepted (upper boundary)"
    },
    {
      "input": "GET /api/links?limit=1",
      "expected": "200, accepted (lower boundary)"
    },
    {
      "input": "GET /api/links?limit=101",
      "expected": "400 {\"error\":\"invalid_limit\"}"
    },
    {
      "input": "GET /api/links?limit=0",
      "expected": "400 {\"error\":\"invalid_limit\"}"
    },
    {
      "input": "GET /api/links?offset=0",
      "expected": "200, accepted (lower boundary)"
    },
    {
      "input": "GET /api/links?limit=abc&offset=x",
      "expected": "400 {\"error\":\"invalid_limit\"}"
    },
    {
      "input": "GET /api/links?offset=-1",
      "expected": "400 {\"error\":\"invalid_offset\"}"
    }
  ],
  "test_command": "node --test demo-app/test/list-links.test.mjs"
}
```
