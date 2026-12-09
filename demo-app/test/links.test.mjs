import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { start } from './helpers.mjs';
import { isValidUrl } from '../src/validate.mjs';

const app = await start();
after(app.close);

test('POST /api/links creates a short link', async () => {
  const r = await app.api('/api/links', { method: 'POST', json: { url: 'https://example.com/a' } });
  assert.equal(r.status, 201);
  const b = await r.json();
  assert.match(b.code, /^[A-Za-z0-9]{6}$/);
  assert.equal(b.url, 'https://example.com/a');
  assert.equal(b.short_url, `/r/${b.code}`);
  assert.ok(b.created_at);
});

test('POST /api/links rejects bad input', async () => {
  for (const json of [{ url: 'ftp://x.org' }, { url: 'not a url' }, {}, { url: 5 }]) {
    const r = await app.api('/api/links', { method: 'POST', json });
    assert.equal(r.status, 400, JSON.stringify(json));
    assert.deepEqual(await r.json(), { error: 'invalid_url' });
  }
  const r = await app.api('/api/links', { method: 'POST', body: '{nope' });
  assert.equal(r.status, 400);
  assert.deepEqual(await r.json(), { error: 'invalid_json' });
});

test('GET /api/links/:code returns the link or 404', async () => {
  const { code } = await (await app.api('/api/links', { method: 'POST', json: { url: 'http://example.org' } })).json();
  const r = await app.api(`/api/links/${code}`);
  assert.equal(r.status, 200);
  assert.equal((await r.json()).url, 'http://example.org');
  const m = await app.api('/api/links/zzzzzz');
  assert.equal(m.status, 404);
  assert.deepEqual(await m.json(), { error: 'not_found' });
});

test('GET /r/:code redirects to the long URL', async () => {
  const { code } = await (await app.api('/api/links', { method: 'POST', json: { url: 'https://example.com/long' } })).json();
  const r = await app.api(`/r/${code}`);
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), 'https://example.com/long');
});

test('unknown route is a JSON 404', async () => {
  const r = await app.api('/nope');
  assert.equal(r.status, 404);
  assert.deepEqual(await r.json(), { error: 'not_found' });
});

test('isValidUrl', () => {
  assert.ok(isValidUrl('https://a.b/c?d=1'));
  assert.ok(!isValidUrl('javascript:alert(1)'));
  assert.ok(!isValidUrl('https://a.b/' + 'x'.repeat(2048)));
});
