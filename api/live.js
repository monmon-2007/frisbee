// GET /api/live?since=<ms>
// Everything the phones and the TV need: entries, settings, turnout, tallies (hidden while sealed),
// the latest foul, new hype reactions, and the current reveal-ceremony step.
import { store } from '../lib/store.js';
import { MAX_PICKS, REACTIONS } from '../lib/config.js';
import { ceremonyView, talliesFor } from '../lib/awards.js';
import { getItems, getCategories, getSettings, voterMap, isAdmin, send, method } from '../lib/util.js';

export default async function handler(req, res) {
  if (!method(req, res, 'GET')) return;
  const categories = await getCategories();
  const [items, settings, voters, foulCount, activity, reactions, lastFoul, lastSneak, gags, comments, muted] = await Promise.all([
    getItems(), getSettings(categories), voterMap(), store.get('foulCount'), store.lrange('activity', 0, 7),
    store.lrange('reactions', 0, 39), store.lrange('fouls', 0, 0), store.lrange('sneaky', 0, 0), store.lrange('gags', 0, 19),
    store.lrange('comments', 0, 19), store.smembers('commentMuted'),
  ]);
  const showTallies = !settings.sealed || isAdmin(req);

  const turnout = {};
  const tallies = {};
  for (const c of Object.keys(categories)) {
    turnout[c] = await store.scard(`voted:${c}`);
    if (showTallies) tallies[c] = await talliesFor(c);
  }

  // Latest referee call, for the TV. Names are only included if the Commissioner allows it.
  const calls = [
    ...lastFoul.map((f) => JSON.parse(f)).map((f) => ({ t: f.t, call: f.call, real: f.real, fake: f.fake, kind: 'device' })),
    ...lastSneak.map((s) => JSON.parse(s)).filter((s) => s.kind === 'challenged').map((s) => ({ t: s.t, call: 'INCOGNITO!', real: s.lookalike, fake: s.name, kind: 'incognito' })),
  ].sort((a, b) => b.t - a.t);
  let call = calls[0] || null;
  if (call && !settings.nameFouls) call = { t: call.t, call: call.call, kind: call.kind };

  const since = Number(req.query?.since) || 0;
  send(res, 200, {
    categories,
    maxPicks: MAX_PICKS,
    reactionSet: REACTIONS,
    items,
    settings,
    registered: voters.size,
    turnout,
    tallies: showTallies ? tallies : null,
    fouls: Number(foulCount || 0),
    lastCall: call,
    activity: activity.map((a) => JSON.parse(a)).filter((a) => categories[a.c]),
    reactions: reactions.map((r) => JSON.parse(r)).filter((r) => r.t > since).reverse(),
    // Self-passes and bribe attempts, for TV banners. Anonymous when Name & shame is off.
    gags: gags.map((g) => JSON.parse(g)).filter((g) => g.t > since).reverse()
      .map((g) => (settings.nameFouls ? g : { ...g, n: null })),
    // Player comments for the commentary booth (never who sent what to whom beyond their own name).
    comments: settings.comments
      ? comments.map((c) => JSON.parse(c)).filter((c) => c.t > since && !muted.includes(c.u)).reverse().map(({ t, n, x }) => ({ t, n, x }))
      : [],
    ceremony: await ceremonyView(settings.ceremony),
    now: Date.now(),
  });
}
