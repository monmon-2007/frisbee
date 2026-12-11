// Storage: Upstash Redis in production (Vercel Marketplace), in-memory locally.
// All values are plain strings; callers JSON-encode where needed.
import { Redis } from '@upstash/redis';

const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

function redisStore() {
  const r = new Redis({ url, token, automaticDeserialization: false });
  return {
    kind: 'redis',
    get: (k) => r.get(k),
    set: async (k, v, opts = {}) => (await r.set(k, v, opts.nx ? { nx: true } : undefined)) === 'OK',
    del: (...k) => (k.length ? r.del(...k) : 0),
    incr: (k) => r.incr(k),
    // With automaticDeserialization off, Upstash returns HGETALL as a flat
    // [field, value, field, value, ...] array, so pair it up into an object.
    hgetall: async (k) => {
      const raw = await r.hgetall(k);
      if (!raw) return {};
      if (!Array.isArray(raw)) return raw;
      const out = {};
      for (let i = 0; i < raw.length; i += 2) out[raw[i]] = raw[i + 1];
      return out;
    },
    hget: (k, f) => r.hget(k, f),
    hset: (k, obj) => r.hset(k, obj),
    hsetnx: async (k, f, v) => (await r.hsetnx(k, f, v)) === 1,
    hincrby: (k, f, n) => r.hincrby(k, f, n),
    sadd: (k, ...m) => r.sadd(k, ...m),
    srem: (k, ...m) => r.srem(k, ...m),
    smembers: (k) => r.smembers(k),
    scard: (k) => r.scard(k),
    sismember: async (k, m) => (await r.sismember(k, m)) === 1,
    lpush: (k, v) => r.lpush(k, v),
    ltrim: (k, a, b) => r.ltrim(k, a, b),
    lrange: (k, a, b) => r.lrange(k, a, b),
  };
}

function memoryStore() {
  const g = globalThis.__frisbeeMem || (globalThis.__frisbeeMem = new Map());
  const H = (k) => { if (!g.has(k)) g.set(k, new Map()); return g.get(k); };
  const S = (k) => { if (!g.has(k)) g.set(k, new Set()); return g.get(k); };
  const L = (k) => { if (!g.has(k)) g.set(k, []); return g.get(k); };
  return {
    kind: 'memory',
    get: async (k) => (g.has(k) ? g.get(k) : null),
    set: async (k, v, opts = {}) => { if (opts.nx && g.has(k)) return false; g.set(k, String(v)); return true; },
    del: async (...k) => { k.forEach((x) => g.delete(x)); return k.length; },
    incr: async (k) => { const n = Number(g.get(k) || 0) + 1; g.set(k, String(n)); return n; },
    hgetall: async (k) => Object.fromEntries(H(k)),
    hget: async (k, f) => H(k).get(f) ?? null,
    hset: async (k, obj) => { Object.entries(obj).forEach(([f, v]) => H(k).set(f, String(v))); },
    hsetnx: async (k, f, v) => { const h = H(k); if (h.has(f)) return false; h.set(f, String(v)); return true; },
    hincrby: async (k, f, n) => { const h = H(k); const v = Number(h.get(f) || 0) + n; h.set(f, String(v)); return v; },
    sadd: async (k, ...m) => { m.forEach((x) => S(k).add(String(x))); },
    srem: async (k, ...m) => { m.forEach((x) => S(k).delete(String(x))); },
    smembers: async (k) => [...S(k)],
    scard: async (k) => S(k).size,
    sismember: async (k, m) => S(k).has(String(m)),
    lpush: async (k, v) => { L(k).unshift(String(v)); },
    ltrim: async (k, a, b) => { g.set(k, L(k).slice(a, b + 1)); },
    lrange: async (k, a, b) => L(k).slice(a, b === -1 ? undefined : b + 1),
  };
}

export const store = url && token ? redisStore() : memoryStore();

if (store.kind === 'memory' && process.env.VERCEL) {
  console.warn('No Redis configured: votes are kept in memory and WILL be lost. Add Upstash Redis in Vercel → Storage.');
}
