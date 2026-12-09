// Only absolute http(s) URLs up to 2048 chars are accepted.
export function isValidUrl(u) {
  if (typeof u !== 'string' || u.length > 2048) return false;
  try { const p = new URL(u); return p.protocol === 'http:' || p.protocol === 'https:'; } catch { return false; }
}
