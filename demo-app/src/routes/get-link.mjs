import { json } from '../http.mjs';

export default {
  method: 'GET',
  path: '/api/links/:code',
  handler({ res, db, params }) {
    const row = db.prepare('SELECT code, url, created_at FROM links WHERE code = ?').get(params.code);
    if (!row) return json(res, 404, { error: 'not_found' });
    json(res, 200, row);
  },
};
