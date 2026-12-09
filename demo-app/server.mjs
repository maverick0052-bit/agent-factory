import http from 'node:http';
import { openDb } from './src/db.mjs';
import { createApp } from './src/app.mjs';

const port = Number(process.env.PORT) || 3000;
http.createServer(await createApp(openDb(process.env.DB_FILE || 'links.db'))).listen(port, () => console.log(`listening on http://localhost:${port}`));
