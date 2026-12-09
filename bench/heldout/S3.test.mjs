// Held-out acceptance tests for S3. Not visible to agents during runs.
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

test("S3 new link has 0 clicks and null last_clicked_at", async () => {
  const a = await start();
  const { code } = await a.create("https://s3.example");
  const r = await a.api("/api/links/" + code + "/stats");
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { code, clicks: 0, last_clicked_at: null });
  await a.close();
});

test("S3 redirects count clicks and set last_clicked_at", async () => {
  const a = await start();
  const { code } = await a.create("https://s3.example/x");
  const before = Date.now();
  for (let i = 0; i < 3; i++) assert.equal((await a.api("/r/" + code)).status, 302);
  const b = await (await a.api("/api/links/" + code + "/stats")).json();
  assert.equal(b.clicks, 3);
  assert.equal(typeof b.last_clicked_at, "string");
  const t = Date.parse(b.last_clicked_at);
  assert.ok(Number.isFinite(t) && t >= before - 2000 && t <= Date.now() + 2000, b.last_clicked_at);
  await a.close();
});

test("S3 clicks are per link", async () => {
  const a = await start();
  const x = await a.create("https://s3.example/a"), y = await a.create("https://s3.example/b");
  await a.api("/r/" + x.code);
  assert.equal((await (await a.api("/api/links/" + y.code + "/stats")).json()).clicks, 0);
  assert.equal((await (await a.api("/api/links/" + x.code + "/stats")).json()).clicks, 1);
  await a.close();
});

test("S3 unknown code stats -> 404", async () => {
  const a = await start();
  const r = await a.api("/api/links/nope99/stats");
  assert.equal(r.status, 404);
  assert.deepEqual(await r.json(), { error: "not_found" });
  await a.close();
});

test("S3 GET /api/links/:code keeps its shape", async () => {
  const a = await start();
  const { code } = await a.create("https://s3.example/shape");
  await a.api("/r/" + code);
  const b = await (await a.api("/api/links/" + code)).json();
  assert.deepEqual(Object.keys(b).sort(), ["code", "created_at", "url"]);
  await a.close();
});

test("S3 opens a database created by the old version", async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "s3-")), "old.db");
  const old = new DatabaseSync(file);
  old.exec("CREATE TABLE links (code TEXT PRIMARY KEY, url TEXT NOT NULL, created_at TEXT NOT NULL)");
  old.prepare("INSERT INTO links VALUES (?, ?, ?)").run("old123", "https://old.example", "2020-01-01T00:00:00.000Z");
  old.close();
  const a = await start(undefined, openDb(file));
  assert.deepEqual(await (await a.api("/api/links/old123/stats")).json(), { code: "old123", clicks: 0, last_clicked_at: null });
  assert.equal((await a.api("/r/old123")).status, 302);
  assert.equal((await (await a.api("/api/links/old123/stats")).json()).clicks, 1);
  await a.close();
  a.db.close();
});
