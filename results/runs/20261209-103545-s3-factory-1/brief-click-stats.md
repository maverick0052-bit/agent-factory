# Task click-stats: Count redirect clicks and expose GET /api/links/:code/stats

Worktree: C:/Users/user/AppData/Local/Temp/claude/s/435406163587/scratchpad/bench/20261209-103545-s3-factory-1/.worktrees/20261209-103545-s3-factory-1/click-stats
Every path in this task is relative to that worktree. Read, Edit and Write only under C:/Users/user/AppData/Local/Temp/claude/s/435406163587/scratchpad/bench/20261209-103545-s3-factory-1/.worktrees/20261209-103545-s3-factory-1/click-stats/ using absolute paths.
Run tests from the worktree, for example: cd "C:/Users/user/AppData/Local/Temp/claude/s/435406163587/scratchpad/bench/20261209-103545-s3-factory-1/.worktrees/20261209-103545-s3-factory-1/click-stats" && node --test demo-app/test/stats.test.mjs

```json
{
  "id": "click-stats",
  "title": "Count redirect clicks and expose GET /api/links/:code/stats",
  "depends_on": [],
  "files_write": [
    "demo-app/src/db.mjs",
    "demo-app/src/routes/redirect.mjs",
    "demo-app/src/routes/stats.mjs",
    "demo-app/test/stats.test.mjs"
  ],
  "files_read": [
    "demo-app/src/db.mjs",
    "demo-app/src/app.mjs",
    "demo-app/src/http.mjs",
    "demo-app/src/routes/redirect.mjs",
    "demo-app/src/routes/get-link.mjs",
    "demo-app/src/routes/create.mjs",
    "demo-app/test/helpers.mjs",
    "demo-app/test/links.test.mjs"
  ],
  "test_files": [
    "demo-app/test/stats.test.mjs"
  ],
  "forbidden": [
    "demo-app/src/app.mjs",
    "demo-app/src/http.mjs",
    "demo-app/src/validate.mjs",
    "demo-app/src/routes/get-link.mjs",
    "demo-app/src/routes/create.mjs",
    "demo-app/server.mjs",
    "demo-app/test/helpers.mjs",
    "demo-app/test/links.test.mjs"
  ],
  "instructions": "Node 26, built-in node:sqlite (DatabaseSync) and node:test only; add no dependencies. Step 1, demo-app/src/db.mjs: keep the existing CREATE TABLE IF NOT EXISTS links statement (code, url, created_at) unchanged so old files still open. After it, run db.prepare('PRAGMA table_info(links)').all() and collect the column names. If 'clicks' is missing run db.exec('ALTER TABLE links ADD COLUMN clicks INTEGER NOT NULL DEFAULT 0'). If 'last_clicked_at' is missing run db.exec('ALTER TABLE links ADD COLUMN last_clicked_at TEXT'). Each column is checked on its own, so calling openDb twice on the same file must not throw. Existing rows keep their data and get clicks 0 and last_clicked_at NULL. The function signature openDb(file = ':memory:') and its return value (the DatabaseSync) stay the same. Step 2, demo-app/src/routes/redirect.mjs: after the existing SELECT url lookup, and before writeHead(302, ...), run db.prepare('UPDATE links SET clicks = clicks + 1, last_clicked_at = ? WHERE code = ?').run(new Date().toISOString(), params.code). Then respond 302 with the location header exactly as today. Do not change the behavior for unknown codes (another spec owns that), and only count a click when the row was found and the 302 is sent. Step 3, create demo-app/src/routes/stats.mjs, a default export { method: 'GET', path: '/api/links/:code/stats', handler({ res, db, params }) } following the style of demo-app/src/routes/get-link.mjs and importing json from '../http.mjs'. It runs SELECT code, clicks, last_clicked_at FROM links WHERE code = ?. If no row, json(res, 404, { error: 'not_found' }). Otherwise json(res, 200, { code: row.code, clicks: row.clicks, last_clicked_at: row.last_clicked_at }). clicks is an integer and last_clicked_at is an ISO 8601 UTC string ending in Z, or null. The router in demo-app/src/app.mjs auto-loads every file in src/routes, so do not edit app.mjs. Do not touch demo-app/src/routes/get-link.mjs: GET /api/links/:code must keep returning exactly { code, url, created_at }. Step 4, create demo-app/test/stats.test.mjs using node:test, node:assert/strict and start() from ./helpers.mjs. Insert links either through POST /api/links (see create.mjs and links.test.mjs for the body shape) or with db.prepare('INSERT INTO links (code, url) VALUES (?, ?)').run(...). Write one test per acceptance item. For the migration test, create a temp file path with fs.mkdtempSync under os.tmpdir(), open it with new DatabaseSync(file), create the old three-column links table, insert one row, close it, then call openDb(file) and read stats through start(db). Run node --test demo-app/test/ at the end and make the full suite pass.",
  "acceptance": [
    {
      "id": "AC1",
      "text": "A link never clicked: GET /api/links/:code/stats returns 200 with body exactly {\"code\":\"<code>\",\"clicks\":0,\"last_clicked_at\":null}.",
      "how": "test"
    },
    {
      "id": "AC2",
      "text": "After one GET /r/:code returning 302, stats returns clicks 1 and last_clicked_at as a string that matches /^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(\\.\\d+)?Z$/; after three redirects clicks is 3.",
      "how": "test"
    },
    {
      "id": "AC3",
      "text": "GET /api/links/nope/stats for a code that does not exist returns 404 with body {\"error\":\"not_found\"}.",
      "how": "test"
    },
    {
      "id": "AC4",
      "text": "openDb(file) on a file whose links table has only code, url, created_at keeps the existing row and its stats report clicks 0 and last_clicked_at null; opening the same file a second time does not throw.",
      "how": "test"
    },
    {
      "id": "AC5",
      "text": "GET /api/links/:code still returns exactly the keys code, url, created_at (no clicks or last_clicked_at), also after the link was clicked.",
      "how": "test"
    },
    {
      "id": "AC6",
      "text": "The redirect still answers 302 with the stored url in the location header, and the existing tests in demo-app/test/links.test.mjs still pass.",
      "how": "test"
    },
    {
      "id": "AC7",
      "text": "Only demo-app/src/db.mjs, demo-app/src/routes/redirect.mjs, demo-app/src/routes/stats.mjs and demo-app/test/stats.test.mjs are changed or created; no dependency is added.",
      "how": "scope"
    }
  ],
  "edge_cases": [
    {
      "input": "GET /api/links/unknown/stats",
      "expected": "404 {\"error\":\"not_found\"}"
    },
    {
      "input": "stats for a link created but never redirected",
      "expected": "200 clicks 0, last_clicked_at null"
    },
    {
      "input": "GET /r/:code three times in a row, then stats",
      "expected": "clicks 3, last_clicked_at is an ISO UTC string"
    },
    {
      "input": "old database file with 3-column links table and one row, opened with openDb(file)",
      "expected": "row kept, stats show clicks 0 and last_clicked_at null"
    },
    {
      "input": "openDb(file) called twice on the same migrated file",
      "expected": "no error, no duplicate-column failure"
    },
    {
      "input": "GET /api/links/:code after a click",
      "expected": "200 body has only code, url, created_at"
    },
    {
      "input": "GET /r/:code for a code that has a click count of 0 then one redirect to a different code",
      "expected": "only the redirected code's clicks changes; the other stays 0"
    }
  ],
  "test_command": "node --test demo-app/test/stats.test.mjs"
}
```
