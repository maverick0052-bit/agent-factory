import crypto from 'node:crypto';
import { json, readJson } from '../http.mjs';
import { isValidUrl } from '../validate.mjs';

const ALPHABET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const newCode = () => Array.from(crypto.randomBytes(6), b => ALPHABET[b % ALPHABET.length]).join('');

export default {
  method: 'POST',
  path: '/api/links',
  async handler({ req, res, db }) {
    const body = await readJson(req);
    if (!isValidUrl(body?.url)) return json(res, 400, { error: 'invalid_url' });
    const insert = db.prepare('INSERT INTO links (code, url) VALUES (?, ?) RETURNING code, url, created_at');
    for (let i = 0; i < 5; i++) {
      try {
        const row = insert.get(newCode(), body.url);
        return json(res, 201, { ...row, short_url: `/r/${row.code}` });
      } catch (e) {
        if (!String(e.message).includes('UNIQUE')) throw e; // code collision: try another code
      }
    }
    throw new Error('could not allocate a unique code');
  },
};
