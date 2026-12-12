// Small helpers shared by all pages.
export const $ = (s, el = document) => el.querySelector(s);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export async function api(path, { body, headers = {}, method } = {}) {
  const r = await fetch(`/api/${path}`, {
    method: method || (body ? 'POST' : 'GET'),
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  let data = {};
  try { data = await r.json(); } catch {}
  return { ok: r.ok, status: r.status, data };
}

export function snow(count = 36) {
  const box = document.createElement('div');
  box.className = 'snow';
  box.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < count; i++) {
    const f = document.createElement('i');
    const disc = i % 6 === 0;
    const size = disc ? 14 + Math.random() * 10 : 3 + Math.random() * 6;
    if (disc) f.className = 'disc';
    Object.assign(f.style, {
      left: `${Math.random() * 100}%`, width: `${size}px`, height: `${size}px`,
      animationDuration: `${8 + Math.random() * 12}s`, animationDelay: `${-Math.random() * 20}s`,
      opacity: String(0.35 + Math.random() * 0.6),
    });
    f.style.setProperty('--drift', `${(Math.random() - 0.5) * 160}px`);
    box.appendChild(f);
  }
  document.body.prepend(box);
}

export function toast(msg, ms = 2600) {
  let t = $('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.remove('show'), ms);
}

export function confetti(n = 120) {
  const colors = ['#ffc94a', '#e63946', '#2a9d8f', '#f4f6ff', '#8ecae6'];
  for (let i = 0; i < n; i++) {
    const c = document.createElement('div');
    const s = 6 + Math.random() * 8;
    Object.assign(c.style, {
      position: 'fixed', zIndex: 80, left: `${Math.random() * 100}vw`, top: '-20px', width: `${s}px`, height: `${s * 0.45}px`,
      background: colors[i % colors.length], borderRadius: '2px', pointerEvents: 'none',
    });
    document.body.appendChild(c);
    const x = (Math.random() - 0.5) * 300;
    c.animate(
      [{ transform: 'translate(0,0) rotate(0)' }, { transform: `translate(${x}px, ${100 + Math.random() * 10}vh) rotate(${720 + Math.random() * 720}deg)` }],
      { duration: 2200 + Math.random() * 1800, easing: 'cubic-bezier(.2,.6,.4,1)', delay: Math.random() * 400 },
    ).onfinish = () => c.remove();
  }
}

// Every player's jersey colours and number come from their name, so the phone
// and the TV draw the same jersey without storing anything.
const JERSEY_COLORS = [['#e63946', '#fff'], ['#1f7a4d', '#ffc94a'], ['#ffc94a', '#10172e'], ['#2a6fdb', '#fff'], ['#7b2cbf', '#ffc94a']];
export function hashOf(s) { let h = 2166136261; for (const ch of s) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
export function jerseyOf(name) {
  const h = hashOf(name.toLowerCase());
  const [bg, fg] = JERSEY_COLORS[h % JERSEY_COLORS.length];
  const n = h % 100;
  return { h, bg, fg, num: n < 10 && h % 7 === 0 ? '0' + n : String(n), last: name.split(' ').slice(1).join(' ') || name };
}
// A small jersey to use as a player's avatar.
export const miniJersey = (name) => {
  const j = jerseyOf(name);
  return `<span class="mini-jersey" style="--jb:${j.bg};--jf:${j.fg}" aria-hidden="true"><i>${esc(j.num)}</i></span>`;
};
