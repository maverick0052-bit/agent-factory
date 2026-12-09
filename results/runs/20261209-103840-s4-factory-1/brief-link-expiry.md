# Task link-expiry: Add expiring links with injectable clock

Worktree: C:/Users/user/AppData/Local/Temp/claude/s/435406163587/scratchpad/bench/20261209-103840-s4-factory-1/.worktrees/20261209-103840-s4-factory-1/link-expiry
Every path in this task is relative to that worktree. Read, Edit and Write only under C:/Users/user/AppData/Local/Temp/claude/s/435406163587/scratchpad/bench/20261209-103840-s4-factory-1/.worktrees/20261209-103840-s4-factory-1/link-expiry/ using absolute paths.
Run tests from the worktree, for example: cd "C:/Users/user/AppData/Local/Temp/claude/s/435406163587/scratchpad/bench/20261209-103840-s4-factory-1/.worktrees/20261209-103840-s4-factory-1/link-expiry" && node --test demo-app/test/expiry.test.mjs

```json
{
  "id": "link-expiry",
  "title": "Add expiring links with injectable clock",
  "depends_on": [],
  "files_write": [
    "demo-app/src/app.mjs",
    "demo-app/src/db.mjs",
    "demo-app/src/routes/create.mjs",
    "demo-app/src/routes/get-link.mjs",
    "demo-app/src/routes/redirect.mjs",
    "demo-app/test/helpers.mjs",
    "demo-app/test/expiry.test.mjs"
  ],
  "files_read": [
    "demo-app/src/app.mjs",
    "demo-app/src/db.mjs",
    "demo-app/src/http.mjs",
    "demo-app/src/routes/create.mjs",
    "demo-app/src/routes/get-link.mjs",
    "demo-app/src/routes/redirect.mjs",
    "demo-app/test/helpers.mjs",
    "demo-app/test/links.test.mjs",
    "demo-app/server.mjs"
  ],
  "test_files": [
    "demo-app/test/expiry.test.mjs"
  ],
  "forbidden": [
    "demo-app/test/links.test.mjs",
    "demo-app/src/validate.mjs",
    "demo-app/src/http.mjs",
    "demo-app/server.mjs",
    "package.json"
  ],
  "instructions": "All paths are relative to the repo root. Node 26, built-in node:sqlite and node:test only; add no dependencies.\n\nSTEP 1, demo-app/src/db.mjs: keep the existing CREATE TABLE IF NOT EXISTS statement but add the column `expires_at TEXT` (nullable, no default) to it. After that statement, run `db.prepare('PRAGMA table_info(links)').all()`; if no row has name === 'expires_at', run `db.exec('ALTER TABLE links ADD COLUMN expires_at TEXT')`. This makes a file created by the old version (3 columns) open correctly; existing rows get NULL and never expire. Keep `openDb(file = ':memory:')` signature and return value.\n\nSTEP 2, demo-app/src/app.mjs: change the signature to `export async function createApp(db, options = {})`. Compute `const now = options.now ?? Date.now;` and pass `now` in the context object given to every route handler: `{ req, res, db, params, query, now }`. No route or other code may call Date.now or new Date() without arguments; time comes only from ctx.now().\n\nSTEP 3, demo-app/src/routes/create.mjs: handler receives `now`. After the existing isValidUrl check (invalid url still answers 400 invalid_url first), check expires_in only if the body has the key `expires_in` (use `body.expires_in !== undefined`). Valid means `typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 31536000`. Anything else, including null, a string like \"60\", 0, -5, 1.5, 31536001, answers `json(res, 400, { error: 'invalid_expires_in' })` and inserts nothing. When valid, expiresAt = `new Date(now() + v * 1000).toISOString()`; when absent, expiresAt = null. Change the SQL to `INSERT INTO links (code, url, expires_at) VALUES (?, ?, ?) RETURNING code, url, created_at, expires_at` and pass expiresAt as third parameter. The 201 body is `{ code, url, created_at, expires_at, short_url }` where expires_at is the ISO string or null.\n\nSTEP 4, demo-app/src/routes/get-link.mjs: select `code, url, created_at, expires_at`. Keep 404 `{error:'not_found'}` for a missing code. If row.expires_at is not null and `now() >= Date.parse(row.expires_at)`, answer `json(res, 410, { error: 'expired' })`. Otherwise 200 with the row (includes expires_at, null when none).\n\nSTEP 5, demo-app/src/routes/redirect.mjs: select `url, expires_at`; handler receives `now` and `json` must be imported from '../http.mjs'. If row.expires_at is not null and now() >= Date.parse(row.expires_at), answer `json(res, 410, { error: 'expired' })` with no location header. Otherwise keep the existing 302 with location. Do not add handling for an unknown code in this task (that is a separate spec); leave that line behavior as it is.\n\nSTEP 6, demo-app/test/helpers.mjs: change `start(db = openDb())` to `start(db = openDb(), options)` and call `createApp(db, options)`. Existing callers with one argument must still work.\n\nSTEP 7, create demo-app/test/expiry.test.mjs using node:test and node:assert/strict, using start() from helpers.mjs and a controllable clock `let t = 1_700_000_000_000; const now = () => t;` passed as `{ now }`. Cover every acceptance item and edge case below. For the legacy-file test create a temp file path with fs.mkdtempSync(path.join(os.tmpdir(), 'exp-')), open it with `new DatabaseSync(file)`, create the OLD table (code TEXT PRIMARY KEY, url TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))), insert one row, close it, then call openDb(file) and check the old row is returned by GET /api/links/:code with expires_at null, and that openDb(file) can be called a second time without error. Do not edit demo-app/test/links.test.mjs. Run `node --test demo-app/test/` at the end; all tests must pass.",
  "acceptance": [
    {
      "id": "AC1",
      "text": "createApp(db, { now }) reads time only through options.now; with no second argument it uses Date.now and existing tests in demo-app/test/links.test.mjs still pass.",
      "how": "test"
    },
    {
      "id": "AC2",
      "text": "POST /api/links with a valid url and expires_in 60 returns 201 and expires_at equal to new Date(now() + 60000).toISOString().",
      "how": "test"
    },
    {
      "id": "AC3",
      "text": "POST /api/links without expires_in returns 201 with expires_at null.",
      "how": "test"
    },
    {
      "id": "AC4",
      "text": "POST /api/links with expires_in 0, -1, 1.5, \"60\", null or 31536001 returns 400 with body {\"error\":\"invalid_expires_in\"}.",
      "how": "test"
    },
    {
      "id": "AC5",
      "text": "POST /api/links with expires_in 1 and with expires_in 31536000 each return 201.",
      "how": "test"
    },
    {
      "id": "AC6",
      "text": "GET /r/:code for a link with expires_in 60 returns 302 with the url in location while now() is before expiry, and 410 with body {\"error\":\"expired\"} and no location header when now() equals expires_at exactly and after it.",
      "how": "test"
    },
    {
      "id": "AC7",
      "text": "GET /api/links/:code returns 200 including expires_at before expiry, and 410 {\"error\":\"expired\"} when now() >= expires_at; a link without expiry never returns 410.",
      "how": "test"
    },
    {
      "id": "AC8",
      "text": "openDb(file) on a database file whose links table has no expires_at column succeeds, adds the column, keeps old rows (they never expire), and a second openDb on the same file also succeeds.",
      "how": "test"
    },
    {
      "id": "AC9",
      "text": "No file under demo-app/src other than app.mjs, db.mjs, routes/create.mjs, routes/get-link.mjs, routes/redirect.mjs changes, no dependency is added, and no source file calls Date.now directly except the default in app.mjs.",
      "how": "scope"
    }
  ],
  "edge_cases": [
    {
      "input": "POST /api/links {url:'https://a.com', expires_in:0}",
      "expected": "400 {\"error\":\"invalid_expires_in\"}"
    },
    {
      "input": "POST /api/links {url:'https://a.com', expires_in:-5}",
      "expected": "400 {\"error\":\"invalid_expires_in\"}"
    },
    {
      "input": "POST /api/links {url:'https://a.com', expires_in:1.5}",
      "expected": "400 {\"error\":\"invalid_expires_in\"}"
    },
    {
      "input": "POST /api/links {url:'https://a.com', expires_in:'60'}",
      "expected": "400 {\"error\":\"invalid_expires_in\"}"
    },
    {
      "input": "POST /api/links {url:'https://a.com', expires_in:31536001}",
      "expected": "400 {\"error\":\"invalid_expires_in\"}"
    },
    {
      "input": "POST /api/links {url:'https://a.com', expires_in:31536000}",
      "expected": "201 with expires_at = now + 31536000 seconds as ISO string"
    },
    {
      "input": "POST /api/links {url:'https://a.com', expires_in:1}, clock advanced exactly 1000 ms, GET /r/:code",
      "expected": "410 {\"error\":\"expired\"}"
    },
    {
      "input": "same link, clock advanced 999 ms, GET /r/:code",
      "expected": "302 with location https://a.com"
    },
    {
      "input": "POST /api/links {url:'not a url', expires_in:0}",
      "expected": "400 {\"error\":\"invalid_url\"}"
    },
    {
      "input": "GET /api/links/zzzzzz for a code that does not exist",
      "expected": "404 {\"error\":\"not_found\"}"
    },
    {
      "input": "openDb on an old-format file containing one row, then GET /api/links/:code",
      "expected": "200 with expires_at null"
    }
  ],
  "test_command": "node --test demo-app/test/expiry.test.mjs"
}
```
