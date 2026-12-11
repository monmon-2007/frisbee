// GET /api/image?id=...  serves photos uploaded from the admin page.
import { store } from '../lib/store.js';

export default async function handler(req, res) {
  const id = String(req.query?.id || '');
  const data = /^[a-zA-Z0-9_-]{6,40}$/.test(id) ? await store.get(`img:${id}`) : null;
  const m = data && /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(data);
  if (!m) { res.status(404).send('Not found'); return; }
  res.setHeader('Content-Type', m[1]);
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.status(200).send(Buffer.from(m[2], 'base64'));
}
