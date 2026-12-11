// POST /api/react  { token, e }   hype reactions that float up the TV screen
import { store } from '../lib/store.js';
import { REACTIONS } from '../lib/config.js';
import { session, firstName, send, method } from '../lib/util.js';

export default async function handler(req, res) {
  if (!method(req, res, 'POST')) return;
  const { token, e } = req.body || {};
  const s = await session(token);
  if (!s) return send(res, 401, { error: 'Log in first.' });
  if (!REACTIONS.includes(e)) return send(res, 400, { error: 'Unknown reaction' });

  // Gentle rate limit: about 3 per second per person.
  const last = Number(await store.hget('reactAt', s.u)) || 0;
  if (Date.now() - last < 300) return send(res, 429, { error: 'Easy there, hype machine 🔥' });
  await store.hset('reactAt', { [s.u]: Date.now() });

  const name = await store.hget('names', s.u);
  await store.lpush('reactions', JSON.stringify({ t: Date.now(), e, n: firstName(name) }));
  await store.ltrim('reactions', 0, 79);
  send(res, 200, { ok: true });
}
