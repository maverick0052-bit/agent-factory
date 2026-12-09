// Held-out acceptance tests for S2. Not visible to agents during runs.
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

test("S2 list returns links oldest first with total", async () => {
  const a = await start();
  const made = [];
  for (const u of ["https://a.example/1", "https://a.example/2", "https://a.example/3"]) made.push(await a.create(u));
  const r = await a.api("/api/links");
  assert.equal(r.status, 200);
  const b = await r.json();
  assert.equal(b.total, 3);
  assert.deepEqual(b.links.map(l => l.code), made.map(m => m.code));
  for (const l of b.links) for (const k of ["code", "url", "created_at"]) assert.ok(k in l, k);
  await a.close();
});

test("S2 list limit, offset, default 20, offset past end", async () => {
  const a = await start();
  const made = [];
  for (let i = 0; i < 25; i++) made.push(await a.create("https://b.example/" + i));
  let b = await (await a.api("/api/links")).json();
  assert.equal(b.links.length, 20); assert.equal(b.total, 25);
  b = await (await a.api("/api/links?limit=2&offset=3")).json();
  assert.deepEqual(b.links.map(l => l.code), [made[3].code, made[4].code]);
  b = await (await a.api("/api/links?offset=100")).json();
  assert.deepEqual(b, { links: [], total: 25 });
  b = await (await a.api("/api/links?limit=100")).json();
  assert.equal(b.links.length, 25);
  await a.close();
});

test("S2 list rejects bad limit and offset", async () => {
  const a = await start();
  for (const v of ["0", "101", "abc", "1.5"]) {
    const r = await a.api("/api/links?limit=" + v);
    assert.equal(r.status, 400, "limit=" + v);
    assert.deepEqual(await r.json(), { error: "invalid_limit" });
  }
  for (const v of ["-1", "x"]) {
    const r = await a.api("/api/links?offset=" + v);
    assert.equal(r.status, 400, "offset=" + v);
    assert.deepEqual(await r.json(), { error: "invalid_offset" });
  }
  await a.close();
});

test("S2 delete existing -> 204 then 404; unknown -> 404", async () => {
  const a = await start();
  const { code } = await a.create("https://c.example");
  const r = await a.api("/api/links/" + code, { method: "DELETE" });
  assert.equal(r.status, 204);
  assert.equal(await r.text(), "");
  const g = await a.api("/api/links/" + code);
  assert.equal(g.status, 404);
  assert.deepEqual(await g.json(), { error: "not_found" });
  const u = await a.api("/api/links/nope99", { method: "DELETE" });
  assert.equal(u.status, 404);
  assert.deepEqual(await u.json(), { error: "not_found" });
  await a.close();
});

test("S2 patch changes url only", async () => {
  const a = await start();
  const made = await a.create("https://d.example/old");
  const r = await a.api("/api/links/" + made.code, { method: "PATCH", json: { url: "https://d.example/new" } });
  assert.equal(r.status, 200);
  const b = await r.json();
  assert.equal(b.code, made.code); assert.equal(b.url, "https://d.example/new"); assert.equal(b.created_at, made.created_at);
  assert.equal((await (await a.api("/api/links/" + made.code)).json()).url, "https://d.example/new");
  await a.close();
});

test("S2 patch errors: invalid url, invalid json, unknown code", async () => {
  const a = await start();
  const { code } = await a.create("https://e.example");
  let r = await a.api("/api/links/" + code, { method: "PATCH", json: { url: "ftp://nope" } });
  assert.equal(r.status, 400); assert.deepEqual(await r.json(), { error: "invalid_url" });
  r = await a.api("/api/links/" + code, { method: "PATCH", body: "{bad" });
  assert.equal(r.status, 400); assert.deepEqual(await r.json(), { error: "invalid_json" });
  r = await a.api("/api/links/nope99", { method: "PATCH", json: { url: "https://ok.example" } });
  assert.equal(r.status, 404); assert.deepEqual(await r.json(), { error: "not_found" });
  assert.equal((await (await a.api("/api/links/" + code)).json()).url, "https://e.example");
  await a.close();
});
