// Local stand-in for Vercel: serves public/ and runs api/*.js with the same req/res helpers.
// Usage: npm run dev   (in-memory storage unless KV_REST_API_URL/TOKEN are set; admin password "admin")
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = Number(process.env.PORT || 3000);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, 'public');
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.jpeg': 'image/jpeg', '.jpg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (o) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); };
  res.send = (b) => res.end(b);

  const api = /^\/api\/([a-z]+)$/.exec(url.pathname);
  if (api) {
    const file = path.join(here, 'api', `${api[1]}.js`);
    if (!fs.existsSync(file)) return res.status(404).json({ error: 'no route' });
    req.query = Object.fromEntries(url.searchParams);
    req.cookies = Object.fromEntries((req.headers.cookie || '').split(';').filter(Boolean).map((c) => c.trim().split('=')));
    const chunks = [];
    for await (const c of req) chunks.push(c);
    try { req.body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}; } catch { req.body = {}; }
    try { (await import(file)).default(req, res); } catch (e) { console.error(e); res.status(500).json({ error: e.message }); }
    return;
  }

  let p = decodeURIComponent(url.pathname);
  if (p.endsWith('/')) p += 'index.html';
  let f = path.join(root, p);
  if (!f.startsWith(root)) return res.status(403).end();
  if (!fs.existsSync(f) && fs.existsSync(f + '.html')) f += '.html';
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return res.status(404).end('Not found');
  res.setHeader('Content-Type', types[path.extname(f)] || 'application/octet-stream');
  fs.createReadStream(f).pipe(res);
}).listen(PORT, () => console.log(`Golden Disc Awards → http://localhost:${PORT}`));
