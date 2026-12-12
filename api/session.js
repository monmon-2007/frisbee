// POST /api/session  { first, last, deviceId, fp, fpc, incognito, plead }
// Logs a voter in, and catches one device trying to act as several people.
//
// 1. Hard check: the browser keeps a random id in localStorage and the server mirrors it in an
//    HttpOnly cookie. If either survives, we know the device. The first name used on a device
//    "owns" it; a different name afterwards is a FOUL and is blocked.
// 2. Incognito check: a private tab starts with no id, so it slips past (1). The browser reports
//    whether it looks private; if it is, and its fingerprint matches a phone that logged in under
//    another name in the last 30 minutes, we show a teasing challenge. Identical phones can share a
//    fingerprint, so the player can "plead innocent" and carry on; the plea is flagged for the admin.
import crypto from 'node:crypto';
import { store } from '../lib/store.js';
import { FOUL_CALLS, INCOGNITO_CALLS } from '../lib/config.js';
import { normName, userIdOf, cleanDeviceId, voterMap, signToken, getSettings, getCategories, send, method } from '../lib/util.js';

const YEAR = 60 * 60 * 24 * 365;
const LOOKALIKE_WINDOW = 30 * 60 * 1000;
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const okFp = (s) => typeof s === 'string' && /^[a-f0-9]{8,64}$/.test(s);

export default async function handler(req, res) {
  if (!method(req, res, 'POST')) return;
  const { first, last, deviceId, fp, fpc, incognito, plead } = req.body || {};
  const typed = `${String(first || '').trim()} ${String(last || '').trim()}`.trim();
  if (!String(first || '').trim() || !String(last || '').trim()) {
    return send(res, 400, { error: 'First and last name, please. Even Santa needs both.' });
  }

  const voters = await voterMap();
  const name = voters.get(normName(typed));
  if (!name) {
    return send(res, 404, { error: "That name isn't on the roster. Check the spelling (use your full first name), or ask the organizer to add you." });
  }
  const uid = userIdOf(name);
  await store.hset('names', { [uid]: name });
  const ua = String(req.headers['user-agent'] || '').slice(0, 160);

  // ---- 1. Hard device check ----
  const ids = [...new Set([cleanDeviceId(req.cookies?.gd_dev), cleanDeviceId(deviceId)].filter(Boolean))];
  if (!ids.length) ids.push(crypto.randomBytes(12).toString('base64url'));
  const primary = ids[0];
  setDeviceCookie(res, primary);

  const owners = new Set();
  for (const id of ids) (await store.smembers(`dev:${id}`)).forEach((u) => owners.add(u));

  if (owners.size && !owners.has(uid)) {
    let realUid = null;
    for (const id of ids) realUid = realUid || (await store.get(`dev:${id}:first`));
    realUid = realUid || [...owners][0];
    const real = (await store.hget('names', realUid)) || 'someone else';
    const foul = pick(FOUL_CALLS);
    await logFoul({ ids, real, realUid, fake: name, fakeUid: uid, call: foul.call, ua });
    return send(res, 409, {
      busted: true,
      call: foul.call,
      text: fill(foul.text, real, name),
      real,
      fake: name,
      code: primary.slice(0, 6).toUpperCase(),
    });
  }

  // ---- 2. Incognito / lookalike check (only for devices we have never seen) ----
  const fps = [okFp(fp) && `fpf:${fp}`, okFp(fpc) && `fpc:${fpc}`].filter(Boolean);
  const isNewDevice = !owners.size;
  let lookalike = null;
  for (const key of fps) {
    for (const [u, raw] of Object.entries(await store.hgetall(key))) {
      const p = JSON.parse(raw);
      if (u !== uid && Date.now() - p.t < LOOKALIKE_WINDOW && (!lookalike || p.t > lookalike.t)) lookalike = { uid: u, ...p };
    }
  }

  if (incognito === true && isNewDevice && lookalike && !plead) {
    const c = pick(INCOGNITO_CALLS);
    const mins = Math.max(1, Math.round((Date.now() - lookalike.t) / 60000));
    await logSneaky({ kind: 'challenged', name, uid, lookalike: lookalike.name, ua });
    await store.incr('foulCount');
    return send(res, 409, {
      sneaky: true,
      call: c.call,
      text: fill(c.text, lookalike.name, name).replaceAll('{mins}', `${mins} min`),
      real: lookalike.name,
    });
  }
  if (incognito === true && isNewDevice) {
    await logSneaky({ kind: plead ? 'pleaded' : 'incognito', name, uid, lookalike: lookalike?.name || null, ua });
    await store.hset('flags', { [uid]: plead ? 'pleaded' : 'incognito' });
  } else if (isNewDevice && lookalike) {
    // Not private, but looks like a phone someone else just used: probably an identical phone.
    await store.lpush('suspects', JSON.stringify({ t: Date.now(), a: lookalike.name, b: name }));
    await store.ltrim('suspects', 0, 199);
  }

  // ---- Logged in ----
  for (const id of ids) {
    await store.sadd(`dev:${id}`, uid);
    await store.set(`dev:${id}:first`, uid, { nx: true });
    await store.sadd('devices:all', id);
  }
  await store.sadd(`user:${uid}:devices`, primary);
  for (const key of fps) {
    await store.hset(key, { [uid]: JSON.stringify({ name, t: Date.now() }) });
    await store.sadd('fpkeys', key);
  }

  const cats = await getCategories();
  const [rawVotes, preds] = await Promise.all([store.hgetall(`votes:${uid}`), store.hgetall(`pred:${uid}`)]);
  const votes = {};
  for (const c of Object.keys(cats)) votes[c] = rawVotes[c] ? JSON.parse(rawVotes[c]) : null;

  send(res, 200, {
    token: signToken(uid, primary),
    name,
    deviceId: primary,
    votes,
    predictions: preds,
    incognito: incognito === true && isNewDevice,
    settings: await getSettings(cats),
  });
}

// Full names on purpose: the whole point is to get called out properly.
const fill = (text, real, fake) => text.replaceAll('{real}', real).replaceAll('{fake}', fake);

async function logFoul(f) {
  await store.lpush('fouls', JSON.stringify({ t: Date.now(), ...f }));
  await store.ltrim('fouls', 0, 199);
  await store.incr('foulCount');
  await store.hincrby('foulsBy', f.realUid, 1);
}

async function logSneaky(s) {
  await store.lpush('sneaky', JSON.stringify({ t: Date.now(), ...s }));
  await store.ltrim('sneaky', 0, 199);
}

function setDeviceCookie(res, id) {
  const secure = process.env.VERCEL ? '; Secure' : '';
  res.setHeader('Set-Cookie', `gd_dev=${id}; Path=/; Max-Age=${YEAR}; HttpOnly; SameSite=Lax${secure}`);
}
