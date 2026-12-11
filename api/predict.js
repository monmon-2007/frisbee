// POST /api/predict  { token, category, itemId }
// Guess the winner of a category. You can change your guess until that category's voting closes
// (or its reveal ceremony starts).
import { store } from '../lib/store.js';
import { session, getItems, getCategories, getSettings, send, method } from '../lib/util.js';

export default async function handler(req, res) {
  if (!method(req, res, 'POST')) return;
  const { token, category, itemId } = req.body || {};
  const s = await session(token);
  if (!s) return send(res, 401, { error: 'Log in first.' });
  const cats = await getCategories();
  if (!cats[category]) return send(res, 400, { error: 'Unknown category.' });
  const settings = await getSettings(cats);
  if (!settings.open[category] || settings.ceremony?.cat === category) {
    return send(res, 423, { error: 'Predictions for this one are locked. 🔒' });
  }
  const item = (await getItems()).find((i) => i.id === String(itemId) && i.category === category);
  if (!item) return send(res, 400, { error: 'Unknown entry.' });

  await store.hset(`pred:${s.u}`, { [category]: item.id });
  await store.sadd('predictors', s.u);
  send(res, 200, { ok: true });
}
