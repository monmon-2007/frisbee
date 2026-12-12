// POST /api/vote  { token, category, picks: [itemId, ...] }
// Each ballot is written once with HSETNX and every pick is an atomic HINCRBY,
// so any number of people can vote at the same moment without overwriting each other.
import { store } from '../lib/store.js';
import { MAX_PICKS } from '../lib/config.js';
import { session, getItems, getCategories, getSettings, isOwnEntry, send, method } from '../lib/util.js';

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

  const entries = (await getItems()).filter((i) => i.category === category);
  const valid = new Set(entries.map((i) => i.id));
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

  // Self-pass: voting for your own dish or sweater. Allowed, but the TV will know.
  const name = await store.hget('names', s.u);
  const own = entries.filter((i) => list.includes(i.id) && i.by && isOwnEntry(i.by, name));
  if (own.length) {
    await store.hincrby('selfPassBy', s.u, own.length);
    await store.lpush('gags', JSON.stringify({ t: Date.now(), k: 'selfpass', n: name, x: own[0].name, c: category }));
    await store.ltrim('gags', 0, 39);
  }

  send(res, 200, { ok: true, picks: list, selfPass: own.map((i) => i.name) });
}
