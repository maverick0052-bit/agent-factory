import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { json, HttpError } from './http.mjs';

const routesDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'routes');

// Every file in src/routes default-exports { method, path, handler }. ':name' path segments become ctx.params.name.
export async function createApp(db) {
  const routes = [];
  for (const f of fs.readdirSync(routesDir).filter(f => f.endsWith('.mjs')).sort()) {
    routes.push((await import(pathToFileURL(path.join(routesDir, f)))).default);
  }
  return async function handle(req, res) {
    try {
      const url = new URL(req.url, 'http://localhost');
      const parts = url.pathname.split('/');
      for (const r of routes) {
        const rp = r.path.split('/');
        if (r.method !== req.method || rp.length !== parts.length) continue;
        const params = {};
        if (!rp.every((s, i) => s.startsWith(':') ? (params[s.slice(1)] = decodeURIComponent(parts[i]), true) : s === parts[i])) continue;
        return await r.handler({ req, res, db, params, query: url.searchParams });
      }
      json(res, 404, { error: 'not_found' });
    } catch (e) {
      if (e instanceof HttpError) return json(res, e.status, { error: e.code });
      console.error(e);
      json(res, 500, { error: 'internal' });
    }
  };
}
