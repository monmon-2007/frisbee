import crypto from 'node:crypto';
import { store } from './store.js';
import { VOTERS } from './voters.js';
import { DEFAULT_ITEMS } from './defaultItems.js';
import { DEFAULT_CATEGORIES } from './config.js';

const isProd = !!process.env.VERCEL;

export const normName = (s) => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
export const userIdOf = (full) => normName(full).replace(/[^a-z0-9]+/g, '_');
export const cleanDeviceId = (s) => (typeof s === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(s) ? s : null);
export const firstName = (full) => String(full || '').split(' ')[0];

// Is this entry's "By" the voter? Needs the full name or "First L." so that one of
// five Minas doesn't get blamed for another Mina's dish. Several names like
// "Mina & Mark Awad" also count if one part matches.
export function isOwnEntry(by, voterName) {
  const v = normName(voterName).split(' ');
  if (v.length < 2) return false;
  const [first, ...rest] = v, last = rest.join(' ');
  return normName(by).split(/\s*(?:&|\+|,|\band\b)\s*/).some((part) => {
    const p = part.replace(/\./g, '').trim().split(' ').filter(Boolean);
    if (p.length < 2 || p[0] !== first) return false;
    const pl = p.slice(1).join(' ');
    return pl === last || (pl.length === 1 && pl === last[0]);
  });
}

export function adminPassword() {
  return process.env.ADMIN_PASSWORD || (isProd ? null : 'admin');
}
export function isAdmin(req) {
  const pw = adminPassword();
  const given = req.headers['x-admin-key'];
  if (!pw || typeof given !== 'string') return false;
  const a = Buffer.from(given), b = Buffer.from(pw);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function secret() {
  return process.env.SESSION_SECRET || adminPassword() || 'dev-only-secret';
}
export function signToken(userId, deviceId) {
  const payload = Buffer.from(JSON.stringify({ u: userId, d: deviceId })).toString('base64url');
  const sig = crypto.createHmac('sha256', secret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}
export function readToken(tok) {
  if (typeof tok !== 'string' || !tok.includes('.')) return null;
  const [payload, sig] = tok.split('.');
  const want = crypto.createHmac('sha256', secret()).update(payload).digest('base64url');
  if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  try { return JSON.parse(Buffer.from(payload, 'base64url').toString()); } catch { return null; }
}
// A token is only good while its device still belongs to that voter (admin resets revoke it).
export async function session(tok) {
  const s = readToken(tok);
  if (!s || !(await store.sismember(`dev:${s.d}`, s.u))) return null;
  return s;
}

// Registered voters: the built-in list plus any added from the admin page.
export async function voterMap() {
  const extra = await store.smembers('voters:extra');
  const map = new Map();
  for (const n of [...VOTERS, ...extra]) map.set(normName(n), n);
  return map;
}

export async function getCategories() {
  const raw = await store.get('categories');
  return raw ? JSON.parse(raw) : DEFAULT_CATEGORIES;
}
export const saveCategories = (c) => store.set('categories', JSON.stringify(c));

export async function getItems() {
  const raw = await store.get('items');
  if (raw) return JSON.parse(raw);
  await store.set('items', JSON.stringify(DEFAULT_ITEMS), { nx: true });
  return JSON.parse(await store.get('items'));
}
export const saveItems = (items) => store.set('items', JSON.stringify(items));

export async function getSettings(categories) {
  const cats = categories || (await getCategories());
  const s = await store.hgetall('settings');
  const open = {};
  for (const c of Object.keys(cats)) open[c] = s[`open:${c}`] !== '0';
  return {
    open,
    sealed: s.sealed === '1',
    nameFouls: s.nameFouls !== '0',
    comments: s.comments !== '0',
    ceremony: s.ceremony ? JSON.parse(s.ceremony) : null,
  };
}

export function send(res, status, body) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).json(body);
}

export function method(req, res, ...allowed) {
  if (allowed.includes(req.method)) return true;
  send(res, 405, { error: 'Method not allowed' });
  return false;
}
