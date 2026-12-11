// POST /api/vote  { token, category, picks: [itemId, ...] }
// Each ballot is written once with HSETNX and every pick is an atomic HINCRBY,
// so any number of people can vote at the same moment without overwriting each other.
import { store } from '../lib/store.js';
import { MAX_PICKS } from '../lib/config.js';
import { session, getItems, getCategories, getSettings, send, method } from '../lib/util.js';

export default async function handler(req, res) {
  if (!method(req, res, 'POST')) return;
  const { token, category, picks } = req.body || {};
  const s = await session(token);
  if (!s) return send(res, 401, { error: 'Your session expired. Log in again.' });
  const cats = await getCategories();
  if (!cats[category]) return send(res, 400, { error: 'Unknown category.' });
  if ((await getSettings(cats)).open[category] === false) {
    return send(res, 423, { error: 'Voting for this category is closed. Final whistle! 🥏' });
  }

  const valid = new Set((await getItems()).filter((i) => i.category === category).map((i) => i.id));
  const list = Array.isArray(picks) ? [...new Set(picks.map(String))] : [];
  if (!list.length || list.length > MAX_PICKS || !list.every((id) => valid.has(id))) {
    return send(res, 400, { error: `Pick between 1 and ${MAX_PICKS} entries.` });
  }

  const first = await store.hsetnx(`votes:${s.u}`, category, JSON.stringify(list));
  if (!first) return send(res, 409, { error: "You've already voted in this category. One throw per category!" });

  for (const id of list) await store.hincrby(`tally:${category}`, id, 1);
  await store.sadd(`voted:${category}`, s.u);
  const now = String(Date.now());
  await store.hsetnx('firstVoteAt', s.u, now);
  await store.lpush('activity', JSON.stringify({ t: Date.now(), c: category }));
  await store.ltrim('activity', 0, 19);

  send(res, 200, { ok: true, picks: list });
}
