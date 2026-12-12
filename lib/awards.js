// Podiums for the reveal ceremony, and the end-of-night superlatives.
import { store } from './store.js';
import { AWARD_TITLES, placesFor } from './config.js';

export async function talliesFor(cat) {
  const t = await store.hgetall(`tally:${cat}`);
  return Object.fromEntries(Object.entries(t).map(([k, v]) => [k, Number(v)]));
}

// Up to `limit` places; tied entries share a place. Returned 1st → last.
export function podium(items, tally, limit = 3) {
  const scored = items.map((i) => ({ ...i, v: tally[i.id] || 0 })).filter((i) => i.v > 0);
  const counts = [...new Set(scored.map((i) => i.v))].sort((a, b) => b - a).slice(0, limit);
  return counts.map((v, n) => ({ place: n + 1, votes: v, items: scored.filter((i) => i.v === v) }));
}

const fmtTime = (t) => new Date(Number(t)).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: process.env.PARTY_TZ || 'America/New_York' });

export async function computeAwards(categories, items) {
  const names = await store.hgetall('names');
  const nm = (u) => names[u] || u;
  const out = [];

  const first = await store.hgetall('firstVoteAt');
  const firsts = Object.entries(first).sort((a, b) => a[1] - b[1]);
  if (firsts.length) out.push({ key: 'fastest', winners: [nm(firsts[0][0])], detail: `Voted at ${fmtTime(firsts[0][1])}` });
  if (firsts.length > 1) {
    const [u, t] = firsts[firsts.length - 1];
    out.push({ key: 'stalled', winners: [nm(u)], detail: `Finally voted at ${fmtTime(t)}` });
  }

  const fouls = Object.entries(await store.hgetall('foulsBy')).map(([u, n]) => [u, Number(n)]);
  const maxF = Math.max(0, ...fouls.map((f) => f[1]));
  if (maxF > 0) out.push({ key: 'spirit', winners: fouls.filter((f) => f[1] === maxF).map((f) => nm(f[0])), detail: `${maxF} foul${maxF > 1 ? 's' : ''} called` });

  // Winners per category (ties count), only for categories that got votes.
  const winners = {};
  for (const c of Object.keys(categories)) {
    const p = podium(items.filter((i) => i.category === c), await talliesFor(c));
    if (p.length) winners[c] = new Set(p[0].items.map((i) => i.id));
  }
  const cats = Object.keys(winners);
  const voters = new Set();
  for (const c of cats) (await store.smembers(`voted:${c}`)).forEach((u) => voters.add(u));

  if (cats.length) {
    const kings = [];
    const oracleScore = [];
    for (const u of voters) {
      const v = await store.hgetall(`votes:${u}`);
      if (cats.every((c) => v[c] && JSON.parse(v[c]).some((id) => winners[c].has(id)))) kings.push(nm(u));
    }
    for (const u of await store.smembers('predictors')) {
      const p = await store.hgetall(`pred:${u}`);
      const n = cats.filter((c) => p[c] && winners[c].has(p[c])).length;
      if (n) oracleScore.push([u, n]);
    }
    out.push(kings.length
      ? { key: 'kingmaker', winners: kings.slice(0, 4), detail: kings.length > 4 ? `+${kings.length - 4} more` : `${cats.length} for ${cats.length}` }
      : { key: 'kingmaker', winners: ['Nobody!'], detail: 'Total chaos. Not one person picked every winner.' });
    const best = Math.max(0, ...oracleScore.map((o) => o[1]));
    if (best) {
      const os = oracleScore.filter((o) => o[1] === best).map((o) => nm(o[0]));
      out.push({ key: 'oracle', winners: os.slice(0, 4), detail: `${best} of ${cats.length} predicted right${os.length > 4 ? ` · +${os.length - 4} more` : ''}` });
    }
  }

  const byCount = async (key) => Object.entries(await store.hgetall(key)).map(([u, n]) => [u, Number(n)]);
  const self = await byCount('selfPassBy');
  const maxS = Math.max(0, ...self.map((f) => f[1]));
  if (maxS > 0) {
    const w = self.filter((f) => f[1] === maxS).map((f) => nm(f[0]));
    out.push({ key: 'selfpass', winners: w.slice(0, 4), detail: `${maxS} vote${maxS > 1 ? 's' : ''} for their own entry${w.length > 4 ? ` · +${w.length - 4} more` : ''}` });
  }
  const bribes = await byCount('bribesBy');
  const maxB = Math.max(0, ...bribes.map((f) => f[1]));
  if (maxB > 0) {
    const w = bribes.filter((f) => f[1] === maxB).map((f) => nm(f[0]));
    out.push({ key: 'corrupt', winners: w.slice(0, 4), detail: `${maxB} bribe${maxB > 1 ? 's' : ''} attempted, 0 accepted` });
  }

  const sneaky = (await store.lrange('sneaky', 0, -1)).map((s) => JSON.parse(s));
  if (sneaky.length) {
    const ppl = [...new Set(sneaky.map((s) => s.name))];
    out.push({ key: 'sneaky', winners: ppl.slice(0, 4), detail: `${ppl.length} incognito player${ppl.length > 1 ? 's' : ''} spotted` });
  }

  return out.map((a) => ({ ...AWARD_TITLES[a.key], ...a }));
}

// Frozen when a ceremony starts, so the TV reveals a stable result and polling stays cheap.
export async function ceremonySnapshot(cat, categories, items) {
  if (cat === '__awards') {
    const awards = await computeAwards(categories, items);
    return { kind: 'awards', maxStep: awards.length, awards };
  }
  const limit = placesFor(cat, categories[cat]);
  const places = podium(items.filter((i) => i.category === cat), await talliesFor(cat), limit);
  return { kind: 'podium', category: { key: cat, ...categories[cat] }, maxStep: places.length, places, limit };
}

// What the TV needs for the current step (never more than has been revealed).
export async function ceremonyView(ceremony) {
  if (!ceremony) return null;
  const raw = await store.get('ceremony:snap');
  if (!raw) return null;
  const snap = JSON.parse(raw);
  const step = Math.min(ceremony.step, snap.maxStep);
  if (snap.kind === 'awards') return { ...ceremony, step, kind: 'awards', maxStep: snap.maxStep, awards: snap.awards.slice(0, step) };
  // Reveal from the lowest place up: step 1 shows the last place on the podium, the final step shows 1st.
  return { ...ceremony, step, kind: 'podium', category: snap.category, maxStep: snap.maxStep, limit: snap.limit || 3, places: snap.places.slice(Math.max(0, snap.places.length - step)) };
}
