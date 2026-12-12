// /api/admin  (header x-admin-key: ADMIN_PASSWORD)
// GET  → fouls, incognito log, hints, roster additions, ballots, superlatives preview
// POST → { action, ... }  see ACTIONS below
import crypto from 'node:crypto';
import { store } from '../lib/store.js';
import { WILDCARD_COLORS } from '../lib/config.js';
import { DEFAULT_ITEMS } from '../lib/defaultItems.js';
import { computeAwards, ceremonySnapshot } from '../lib/awards.js';
import {
  isAdmin, adminPassword, getItems, saveItems, getCategories, saveCategories, getSettings,
  normName, voterMap, send, method,
} from '../lib/util.js';

export default async function handler(req, res) {
  if (!method(req, res, 'GET', 'POST')) return;
  if (!adminPassword()) return send(res, 503, { error: 'Set ADMIN_PASSWORD in the Vercel project settings first.' });
  if (!isAdmin(req)) return send(res, 401, { error: 'Wrong password, Commissioner.' });

  if (req.method === 'GET') {
    const cats = await getCategories();
    const [fouls, sneaky, suspects, extra, names, flags, items] = await Promise.all([
      store.lrange('fouls', 0, 99), store.lrange('sneaky', 0, 99), store.lrange('suspects', 0, 49),
      store.smembers('voters:extra'), store.hgetall('names'), store.hgetall('flags'), getItems(),
    ]);
    const seen = new Set();
    for (const c of Object.keys(cats)) (await store.smembers(`voted:${c}`)).forEach((u) => seen.add(u));
    const ballots = [];
    for (const u of seen) {
      const v = await store.hgetall(`votes:${u}`);
      ballots.push({
        uid: u,
        name: names[u] || u,
        devices: await store.scard(`user:${u}:devices`),
        flag: flags[u] || null,
        votes: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, JSON.parse(x)])),
      });
    }
    ballots.sort((a, b) => a.name.localeCompare(b.name));
    const [comments, muted] = await Promise.all([store.lrange('comments', 0, 29), store.smembers('commentMuted')]);
    return send(res, 200, {
      storage: store.kind,
      comments: comments.map((c) => JSON.parse(c)).map((c) => ({ ...c, muted: muted.includes(c.u) })),
      fouls: fouls.map((f) => JSON.parse(f)),
      sneaky: sneaky.map((s) => JSON.parse(s)),
      suspects: suspects.map((s) => JSON.parse(s)),
      extraVoters: extra.sort(),
      predictors: await store.scard('predictors'),
      ballots,
      awards: await computeAwards(cats, items),
    });
  }

  const body = req.body || {};
  const fn = ACTIONS[body.action];
  if (!fn) return send(res, 400, { error: 'Unknown action' });
  try {
    const out = await fn(body);
    send(res, 200, { ok: true, ...(out || {}) });
  } catch (e) {
    send(res, 400, { error: e.message });
  }
}

const need = (cond, msg) => { if (!cond) throw new Error(msg); };
const needCat = async (c) => { const cats = await getCategories(); need(cats[c], 'Unknown category'); return cats; };

async function removeBallot(uid) {
  const v = await store.hgetall(`votes:${uid}`);
  for (const [cat, raw] of Object.entries(v)) {
    for (const id of JSON.parse(raw)) await store.hincrby(`tally:${cat}`, id, -1);
    await store.srem(`voted:${cat}`, uid);
  }
  await store.del(`votes:${uid}`, `pred:${uid}`);
  await store.srem('predictors', uid);
}

const ACTIONS = {
  // ---- game flow ----
  async setOpen({ category, open }) {
    await needCat(category);
    await store.hset('settings', { [`open:${category}`]: open ? '1' : '0' });
  },
  async setSealed({ sealed }) { await store.hset('settings', { sealed: sealed ? '1' : '0' }); },
  async setNameFouls({ on }) { await store.hset('settings', { nameFouls: on ? '1' : '0' }); },
  async setComments({ on }) { await store.hset('settings', { comments: on ? '1' : '0' }); },
  // Take someone's microphone away (or give it back). Their comments also stop showing on the TV.
  async muteCommenter({ uid, on }) { if (on) await store.sadd('commentMuted', String(uid)); else await store.srem('commentMuted', String(uid)); },

  // ---- reveal ceremony ----
  async ceremonyStart({ category }) {
    const cats = await getCategories();
    need(category === '__awards' || cats[category], 'Unknown category');
    const snap = await ceremonySnapshot(category, cats, await getItems());
    need(snap.maxStep > 0, category === '__awards' ? 'No superlatives yet: nobody has voted.' : 'Nobody has voted in this category yet.');
    if (category !== '__awards') await store.hset('settings', { [`open:${category}`]: '0' }); // final whistle
    await store.set('ceremony:snap', JSON.stringify(snap));
    await store.hset('settings', { ceremony: JSON.stringify({ cat: category, step: 0, t: Date.now() }) });
  },
  async ceremonyStep({ delta }) {
    const c = (await getSettings()).ceremony;
    need(c, 'No ceremony running');
    const snap = JSON.parse((await store.get('ceremony:snap')) || '{"maxStep":0}');
    const step = Math.max(0, Math.min(snap.maxStep, c.step + (delta < 0 ? -1 : 1)));
    await store.hset('settings', { ceremony: JSON.stringify({ ...c, step, t: Date.now() }) });
    return { step, maxStep: snap.maxStep };
  },
  async ceremonyEnd() {
    await store.hset('settings', { ceremony: '' });
    await store.del('ceremony:snap');
  },

  // ---- categories ----
  async addCategory({ emoji, title, sub }) {
    need(String(title || '').trim(), 'Give the category a name');
    const cats = await getCategories();
    const key = 'w' + crypto.randomBytes(3).toString('hex');
    cats[key] = {
      emoji: String(emoji || '').trim().slice(0, 8) || '⭐',
      title: String(title).trim().slice(0, 40),
      sub: String(sub || '').trim().slice(0, 50) || 'Wildcard award',
      color: WILDCARD_COLORS[Object.keys(cats).length % WILDCARD_COLORS.length],
      wildcard: true,
    };
    await saveCategories(cats);
    return { key };
  },
  async deleteCategory({ category }) {
    const cats = await needCat(category);
    delete cats[category];
    await saveCategories(cats);
    const items = await getItems();
    await store.del(...items.filter((i) => i.category === category).map((i) => `img:${i.id}`));
    await saveItems(items.filter((i) => i.category !== category));
    await store.del(`tally:${category}`, `voted:${category}`);
  },

  // ---- entries ----
  async addItem({ category, name, by, imageData }) {
    await needCat(category);
    need(String(name || '').trim(), 'Give the entry a name');
    const id = crypto.randomBytes(6).toString('base64url');
    let img = '';
    if (imageData) {
      need(/^data:image\/(jpeg|png|webp);base64,/.test(imageData) && imageData.length < 900_000, 'Photo too large or not an image');
      await store.set(`img:${id}`, imageData);
      img = `/api/image?id=${id}`;
    }
    const items = await getItems();
    items.push({ id, name: String(name).trim().slice(0, 80), by: category === 'sweater' ? '' : String(by || '').trim().slice(0, 60), image: img, category });
    await saveItems(items);
    return { id };
  },
  async updateItem({ id, name, by }) {
    const items = await getItems();
    const it = items.find((i) => i.id === id);
    need(it, 'No such entry');
    if (name !== undefined) it.name = String(name).trim().slice(0, 80);
    if (by !== undefined) it.by = String(by).trim().slice(0, 60);
    await saveItems(items);
  },
  async deleteItem({ id }) {
    await saveItems((await getItems()).filter((i) => i.id !== id));
    await store.del(`img:${id}`);
  },
  async clearCategoryItems({ category }) {
    await needCat(category);
    const items = await getItems();
    await store.del(...items.filter((i) => i.category === category).map((i) => `img:${i.id}`));
    await saveItems(items.filter((i) => i.category !== category));
  },
  async resetItems() {
    await saveItems(DEFAULT_ITEMS);
  },

  // ---- people ----
  // Let a device that was flagged also vote as the person it tried to be (shared phone).
  async pardon({ ids, fakeUid }) {
    need(Array.isArray(ids) && ids.length && fakeUid, 'Missing foul details');
    for (const id of ids) await store.sadd(`dev:${id}`, String(fakeUid));
  },
  async removeBallot({ uid }) {
    need(uid, 'Missing voter');
    await removeBallot(String(uid));
  },
  async addVoter({ name }) {
    const n = String(name || '').trim().replace(/\s+/g, ' ');
    need(n.split(' ').length >= 2, 'Use "First Last"');
    need(!(await voterMap()).has(normName(n)), 'Already on the roster');
    await store.sadd('voters:extra', n);
  },
  async removeVoter({ name }) {
    await store.srem('voters:extra', name);
  },

  // ---- danger zone ----
  async clearVotes() {
    const cats = Object.keys(await getCategories());
    const uids = new Set();
    for (const c of cats) (await store.smembers(`voted:${c}`)).forEach((u) => uids.add(u));
    for (const u of await store.smembers('predictors')) uids.add(u);
    await store.del(...[...uids].flatMap((u) => [`votes:${u}`, `pred:${u}`]));
    await store.del(...cats.flatMap((c) => [`tally:${c}`, `voted:${c}`]), 'activity', 'predictors', 'firstVoteAt', 'reactions', 'reactAt', 'ceremony:snap',
      'selfPassBy', 'bribesBy', 'bribeAt', 'gags', 'comments', 'commentAt', 'commentMuted');
    await store.hset('settings', { ceremony: '' });
    return { cleared: uids.size };
  },
  async resetDevices() {
    const ids = await store.smembers('devices:all');
    const names = await store.hgetall('names');
    await store.del(...ids.flatMap((id) => [`dev:${id}`, `dev:${id}:first`]));
    await store.del(...Object.keys(names).map((u) => `user:${u}:devices`));
    await store.del(...(await store.smembers('fpkeys')));
    await store.del('devices:all', 'fpkeys', 'fouls', 'foulCount', 'foulsBy', 'suspects', 'sneaky', 'flags');
    return { reset: ids.length };
  },
};
