# Task delete-link: Add DELETE /api/links/:code endpoint

Worktree: C:/Users/user/AppData/Local/Temp/claude/s/435406163587/scratchpad/bench/20261209-103231-s2-factory-1/.worktrees/20261209-103231-s2-factory-1/delete-link
Every path in this task is relative to that worktree. Read, Edit and Write only under C:/Users/user/AppData/Local/Temp/claude/s/435406163587/scratchpad/bench/20261209-103231-s2-factory-1/.worktrees/20261209-103231-s2-factory-1/delete-link/ using absolute paths.
Run tests from the worktree, for example: cd "C:/Users/user/AppData/Local/Temp/claude/s/435406163587/scratchpad/bench/20261209-103231-s2-factory-1/.worktrees/20261209-103231-s2-factory-1/delete-link" && node --test demo-app/test/delete-link.test.mjs

```json
{
  "id": "delete-link",
  "title": "Add DELETE /api/links/:code endpoint",
  "depends_on": [],
  "files_write": [
    "demo-app/src/routes/delete-link.mjs",
    "demo-app/test/delete-link.test.mjs"
  ],
  "files_read": [
    "demo-app/src/app.mjs",
    "demo-app/src/http.mjs",
    "demo-app/src/routes/get-link.mjs",
    "demo-app/test/helpers.mjs",
    "demo-app/test/links.test.mjs"
  ],
  "test_files": [
    "demo-app/test/delete-link.test.mjs"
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
    "demo-app/src/routes/update-link.mjs",
    "demo-app/test/links.test.mjs",
    "demo-app/test/helpers.mjs"
  ],
  "instructions": "Create the new file demo-app/src/routes/delete-link.mjs. app.mjs loads every .mjs file in src/routes automatically, so do not edit app.mjs. The file default-exports { method: 'DELETE', path: '/api/links/:code', handler({ res, db, params }) } in the style of src/routes/get-link.mjs and imports json from '../http.mjs'. Steps: (1) run db.prepare('DELETE FROM links WHERE code = ?').run(params.code); (2) if the returned changes value is 0 respond json(res, 404, { error: 'not_found' }) and return; (3) otherwise send an empty-body 204 with res.writeHead(204); res.end(); do not call json() for the 204 because it would write a body and a content-type header. Write demo-app/test/delete-link.test.mjs using node:test and start() from ./helpers.mjs: create a link with POST /api/links, delete it, check the status and the empty body, then check GET /api/links/:code now returns 404. Close the server in an after hook. Do not change any existing file. Do not add dependencies.",
  "acceptance": [
    {
      "id": "AC1",
      "text": "DELETE /api/links/:code for an existing code returns status 204 and the response body text is the empty string.",
      "how": "test"
    },
    {
      "id": "AC2",
      "text": "After a successful delete, GET /api/links/:code returns 404 with body {\"error\":\"not_found\"}.",
      "how": "test"
    },
    {
      "id": "AC3",
      "text": "DELETE /api/links/unknown returns 404 with body {\"error\":\"not_found\"}.",
      "how": "test"
    },
    {
      "id": "AC4",
      "text": "Deleting one link does not remove another link; GET of the other code still returns 200.",
      "how": "test"
    },
    {
      "id": "AC5",
      "text": "Only demo-app/src/routes/delete-link.mjs and demo-app/test/delete-link.test.mjs are created or changed.",
      "how": "scope"
    }
  ],
  "edge_cases": [
    {
      "input": "DELETE the same code twice",
      "expected": "first call 204, second call 404 {\"error\":\"not_found\"}"
    },
    {
      "input": "DELETE /api/links/zzzzzz on an empty database",
      "expected": "404 {\"error\":\"not_found\"}"
    },
    {
      "input": "Two links exist, DELETE one",
      "expected": "204, the other still returns 200 on GET"
    }
  ],
  "test_command": "node --test demo-app/test/delete-link.test.mjs"
}
```
