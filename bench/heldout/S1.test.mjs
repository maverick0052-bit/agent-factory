// Held-out acceptance tests for S1. Not visible to agents during runs.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { openDb } from "../../src/db.mjs";
import { createApp } from "../../src/app.mjs";

// Every server is closed after all tests, even when an assertion fails first.
const servers = [];
after(() => Promise.all(servers.map(s => new Promise(r => s.close(() => r())))));

async function start(options, db = openDb()) {
  const server = http.createServer(options === undefined ? await createApp(db) : await createApp(db, options));
  servers.push(server);
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const api = (p, o = {}) => fetch(base + p, { redirect: "manual", ...o, headers: { "content-type": "application/json", ...o.headers },
    body: o.json !== undefined ? JSON.stringify(o.json) : o.body });
  const create = async (url, extra = {}, headers = {}) => (await api("/api/links", { method: "POST", json: { url, ...extra }, headers })).json();
  return { api, create, db, close: () => new Promise(r => server.close(() => r())) };
}

test("S1 unknown code -> 404 JSON not_found", async () => {
  const a = await start();
  const r = await a.api("/r/nope12");
  assert.equal(r.status, 404);
  assert.match(r.headers.get("content-type") || "", /application\/json/);
  assert.deepEqual(await r.json(), { error: "not_found" });
  await a.close();
});

test("S1 known code still redirects 302", async () => {
  const a = await start();
  const { code } = await a.create("https://example.com/s1");
  const r = await a.api("/r/" + code);
  assert.equal(r.status, 302);
  assert.equal(r.headers.get("location"), "https://example.com/s1");
  await a.close();
});

test("S1 server keeps working after unknown codes", async () => {
  const a = await start();
  for (const c of ["x", "zzzzzz", "abc-def"]) assert.equal((await a.api("/r/" + c)).status, 404);
  const { code } = await a.create("https://example.com/after");
  assert.equal((await a.api("/r/" + code)).status, 302);
  await a.close();
});
