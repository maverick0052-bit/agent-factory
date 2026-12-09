// Held-out acceptance tests for S4. Not visible to agents during runs.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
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

const T0 = Date.parse("2030-01-01T00:00:00.000Z");
const clock = () => { const c = { t: T0 }; c.now = () => c.t; return c; };

test("S4 expires_in sets expires_at; no expiry gives null", async () => {
  const c = clock(); const a = await start({ now: c.now });
  const r = await a.api("/api/links", { method: "POST", json: { url: "https://s4.example", expires_in: 60 } });
  assert.equal(r.status, 201);
  const b = await r.json();
  assert.equal(Date.parse(b.expires_at), T0 + 60000);
  assert.equal((await a.create("https://s4.example/forever")).expires_at, null);
  await a.close();
});

test("S4 invalid expires_in -> 400", async () => {
  const c = clock(); const a = await start({ now: c.now });
  for (const v of [0, -5, 1.5, "60", 31536001]) {
    const r = await a.api("/api/links", { method: "POST", json: { url: "https://s4.example", expires_in: v } });
    assert.equal(r.status, 400, JSON.stringify(v));
    assert.deepEqual(await r.json(), { error: "invalid_expires_in" });
  }
  assert.equal((await a.api("/api/links", { method: "POST", json: { url: "https://s4.example", expires_in: 31536000 } })).status, 201);
  await a.close();
});

test("S4 before expiry works, at expiry 410 on both routes", async () => {
  const c = clock(); const a = await start({ now: c.now });
  const { code } = await a.create("https://s4.example/t", { expires_in: 60 });
  c.t = T0 + 59999;
  assert.equal((await a.api("/r/" + code)).status, 302);
  const g = await a.api("/api/links/" + code);
  assert.equal(g.status, 200);
  assert.equal(Date.parse((await g.json()).expires_at), T0 + 60000);
  c.t = T0 + 60000;
  const r = await a.api("/r/" + code);
  assert.equal(r.status, 410);
  assert.deepEqual(await r.json(), { error: "expired" });
  const g2 = await a.api("/api/links/" + code);
  assert.equal(g2.status, 410);
  assert.deepEqual(await g2.json(), { error: "expired" });
  await a.close();
});

test("S4 links without expiry never expire", async () => {
  const c = clock(); const a = await start({ now: c.now });
  const { code } = await a.create("https://s4.example/n");
  c.t = T0 + 10 * 365 * 86400000;
  assert.equal((await a.api("/r/" + code)).status, 302);
  await a.close();
});

test("S4 createApp(db) without options still works", async () => {
  const a = await start();
  const { code } = await a.create("https://s4.example/plain");
  assert.equal((await a.api("/r/" + code)).status, 302);
  await a.close();
});

test("S4 opens a database created by the old version", async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "s4-")), "old.db");
  const old = new DatabaseSync(file);
  old.exec("CREATE TABLE links (code TEXT PRIMARY KEY, url TEXT NOT NULL, created_at TEXT NOT NULL)");
  old.prepare("INSERT INTO links VALUES (?, ?, ?)").run("old123", "https://old.example", "2020-01-01T00:00:00.000Z");
  old.close();
  const c = clock(); c.t = T0 + 365 * 86400000;
  const a = await start({ now: c.now }, openDb(file));
  const g = await a.api("/api/links/old123");
  assert.equal(g.status, 200);
  assert.equal((await g.json()).expires_at, null);
  assert.equal((await a.api("/r/old123")).status, 302);
  await a.close();
  a.db.close();
});
