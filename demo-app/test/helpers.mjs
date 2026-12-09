import http from 'node:http';
import { openDb } from '../src/db.mjs';
import { createApp } from '../src/app.mjs';

// Starts the app on a random port with an in-memory database.
export async function start(db = openDb()) {
  const server = http.createServer(await createApp(db));
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const api = (path, opts = {}) => fetch(base + path, { redirect: 'manual', ...opts,
    headers: { 'content-type': 'application/json', ...opts.headers }, body: opts.json !== undefined ? JSON.stringify(opts.json) : opts.body });
  return { base, db, api, close: () => new Promise(r => server.close(r)) };
}
