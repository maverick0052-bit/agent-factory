// Held-out acceptance tests for S5. Not visible to agents during runs.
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

const isErr = (b, code) => {
  assert.equal(typeof b.error, "object", JSON.stringify(b));
  assert.equal(b.error.code, code);
  assert.equal(typeof b.error.message, "string");
  assert.ok(b.error.message.length > 0);
};

test("S5 api key required on /api when configured", async () => {
  const a = await start({ apiKey: "k1" });
  let r = await a.api("/api/links", { method: "POST", json: { url: "https://s5.example" } });
  assert.equal(r.status, 401); isErr(await r.json(), "unauthorized");
  r = await a.api("/api/links", { method: "POST", json: { url: "https://s5.example" }, headers: { "x-api-key": "wrong" } });
  assert.equal(r.status, 401); isErr(await r.json(), "unauthorized");
  r = await a.api("/api/links/abc", { headers: {} });
  assert.equal(r.status, 401);
  r = await a.api("/api/links", { method: "POST", json: { url: "https://s5.example" }, headers: { "x-api-key": "k1" } });
  assert.equal(r.status, 201);
  const { code } = await r.json();
  const p = await a.api("/r/" + code);
  assert.equal(p.status, 302);
  await a.close();
});

test("S5 no apiKey option means no auth", async () => {
  const a = await start({});
  assert.equal((await a.api("/api/links", { method: "POST", json: { url: "https://s5.example" } })).status, 201);
  const b = await start();
  assert.equal((await b.api("/api/links", { method: "POST", json: { url: "https://s5.example" } })).status, 201);
  await a.close(); await b.close();
});

test("S5 every error uses the new format", async () => {
  const a = await start({ apiKey: "k1" });
  const h = { "x-api-key": "k1" };
  let r = await a.api("/api/links", { method: "POST", json: { url: "ftp://x" }, headers: h });
  assert.equal(r.status, 400); isErr(await r.json(), "invalid_url");
  r = await a.api("/api/links", { method: "POST", body: "{bad", headers: h });
  assert.equal(r.status, 400); isErr(await r.json(), "invalid_json");
  r = await a.api("/api/links/nope99", { headers: h });
  assert.equal(r.status, 404); isErr(await r.json(), "not_found");
  r = await a.api("/nope");
  assert.equal(r.status, 404); isErr(await r.json(), "not_found");
  await a.close();
});

test("S5 x-request-id on every response, unique, echoed when valid", async () => {
  const a = await start({ apiKey: "k1" });
  const h = { "x-api-key": "k1" };
  const r1 = await a.api("/api/links", { method: "POST", json: { url: "https://s5.example/id" }, headers: h });
  const r2 = await a.api("/api/links/nope99", { headers: h });
  const r3 = await a.api("/api/links");
  const { code } = await r1.json();
  const r4 = await a.api("/r/" + code);
  const ids = [r1, r2, r3, r4].map(r => r.headers.get("x-request-id"));
  for (const id of ids) assert.ok(id && id.length > 0, "missing x-request-id");
  assert.equal(new Set(ids).size, 4);
  const e = await a.api("/api/links/nope99", { headers: { ...h, "x-request-id": "abc-123" } });
  assert.equal(e.headers.get("x-request-id"), "abc-123");
  const bad = await a.api("/api/links/nope99", { headers: { ...h, "x-request-id": "bad id!" } });
  const got = bad.headers.get("x-request-id");
  assert.ok(got && got !== "bad id!");
  await a.close();
});
