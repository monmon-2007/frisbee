// POST /api/bribe  { token }   Offer the Commissioner a bribe. It is always refused,
// and the TV announces the attempt to the whole room.
import { store } from '../lib/store.js';
import { BRIBE_GIFTS, BRIBE_REFUSALS, PRES_VETOES } from '../lib/config.js';
import { session, send, method } from '../lib/util.js';

export default async function handler(req, res) {
  if (!method(req, res, 'POST')) return;
  const s = await session(req.body?.token);
  if (!s) return send(res, 401, { error: 'Log in first.' });

  // One bribe every few seconds, so the TV isn't flooded.
  const last = Number(await store.hget('bribeAt', s.u)) || 0;
  if (Date.now() - last < 4000) return send(res, 429, { error: 'The Commissioner is still counting your last bribe. 🍪' });
  await store.hset('bribeAt', { [s.u]: Date.now() });

  const n = await store.hincrby('bribesBy', s.u, 1);
  // Walk through every refusal before repeating; start somewhere different per person.
  const offset = [...s.u].reduce((a, ch) => a + ch.charCodeAt(0), 0);
  const veto = n % 3 === 0;
  const refusal = veto
    ? PRES_VETOES[(offset + n / 3 - 1) % PRES_VETOES.length]
    : BRIBE_REFUSALS[(offset + n - 1) % BRIBE_REFUSALS.length];
  const gift = BRIBE_GIFTS[Math.floor(Math.random() * BRIBE_GIFTS.length)];

  const name = await store.hget('names', s.u);
  await store.lpush('gags', JSON.stringify({ t: Date.now(), k: 'bribe', n: name, x: gift, v: veto }));
  await store.ltrim('gags', 0, 39);
  send(res, 200, { ok: true, gift, refusal, veto, count: Number(n) });
}
