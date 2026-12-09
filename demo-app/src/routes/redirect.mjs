export default {
  method: 'GET',
  path: '/r/:code',
  handler({ res, db, params }) {
    const row = db.prepare('SELECT url FROM links WHERE code = ?').get(params.code);
    res.writeHead(302, { location: row.url });
    res.end();
  },
};
