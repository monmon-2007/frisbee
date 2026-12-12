// POST /api/comment  { token, text }   A live comment for the TV's commentary booth.
import { store } from '../lib/store.js';
import { session, send, method, getSettings } from '../lib/util.js';

// Keep it family friendly: the TV is in a room full of people.
const BLOCKED = /\b(f+u+c+k+\w*|sh[i1]t(s|ty|head)?|b[i1]tch(es|y)?|a+ss+h[o0]les?|bastards?|d[i1]ck(s|head)?|c[o0]cks?|puss(y|ies)|c+u+n+t+s?|wh[o0]res?|sluts?|f[a4]gg?(ot|s)?|n[i1]gg\w*|retard(ed|s)?|tw[a4]ts?|wank(er|ers)?)\b/i;

export default async function handler(req, res) {
  if (!method(req, res, 'POST')) return;
  const s = await session(req.body?.token);
  if (!s) return send(res, 401, { error: 'Log in first.' });

  const settings = await getSettings();
  if (!settings.comments) return send(res, 403, { error: 'The commentary booth is closed right now. 🎙️' });
  if (await store.sismember('commentMuted', s.u)) return send(res, 403, { error: "🕶️ Thomas has taken your microphone for the night." });

  const text = String(req.body?.text || '').replace(/\s+/g, ' ').trim().slice(0, 100);
  if (text.length < 2) return send(res, 400, { error: 'Say a little more than that. 🎙️' });
  if (BLOCKED.test(text)) return send(res, 400, { error: '🕶️ Thomas read that and said no. Keep it Christmas-friendly.' });

  const last = Number(await store.hget('commentAt', s.u)) || 0;
  const wait = Math.ceil((20000 - (Date.now() - last)) / 1000);
  if (wait > 0) return send(res, 429, { error: `The mic is cooling down. Try again in ${wait}s. 🎙️` });
  await store.hset('commentAt', { [s.u]: Date.now() });

  const name = await store.hget('names', s.u);
  await store.lpush('comments', JSON.stringify({ t: Date.now(), u: s.u, n: name, x: text }));
  await store.ltrim('comments', 0, 59);
  send(res, 200, { ok: true });
}
