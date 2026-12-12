// The party's organizers, as recurring characters. Used by the phone page and the TV.
// To show someone's real name, fill in `name`; jokes use `title` either way.
import { esc } from '/shared.js';

export const CAST = {
  pres: {
    name: 'Kero Nashed', title: 'President Kero', head: '/img/cast/president-head.jpg', photo: '/img/cast/president.jpg',
    hype: '🫡 MR. PRESIDENT', color: '#3a86ff',
  },
  checkin: {
    name: 'Marina', title: 'Marina · Check-in Queen', head: '/img/cast/checkin-head.jpg', photo: '/img/cast/checkin.jpg',
    hype: '📋 MARINA CHECKED YOU IN', color: '#ff4d8d',
  },
  rudolph: {
    name: 'Mark', title: 'Mark the Reindeer', head: '/img/cast/rudolph-head.jpg', photo: '/img/cast/rudolph.jpg',
    hype: '🦌 MARK APPROVES', color: '#e63946',
  },
  security: {
    name: 'Thomas', title: 'Thomas · Head of Security', head: '/img/cast/security-head.jpg', photo: '/img/cast/security.jpg',
    hype: '🕶️ THOMAS IS WATCHING', color: '#16213e',
  },
};

// Hype reactions use "c:<key>" for a cast member's face.
export const castKey = (e) => (typeof e === 'string' && e.startsWith('c:') && CAST[e.slice(2)] ? e.slice(2) : null);

// A round, bobbing head. `extra` can add things like the sunglasses.
export const head = (k, cls = '', extra = '') =>
  `<span class="chead ${cls}" style="--c:${CAST[k].color};background-image:url('${CAST[k].head}')" aria-hidden="true">${extra}</span>`;
export const shades = '<span class="shades">🕶️</span>';

// A character pops in at the bottom-left corner, "talks" for a moment, then leaves.
let cameoTimer = null;
export function cameo(k, html, ms = 4200) {
  let el = document.querySelector('.cameo');
  if (!el) {
    el = document.createElement('div');
    el.className = 'cameo';
    el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  el.innerHTML = `${head(k, 'talk', k === 'security' ? shades : '')}<div class="bubble"><span class="who">${esc(CAST[k].title)}</span>${html}</div>`;
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  clearTimeout(cameoTimer);
  cameoTimer = setTimeout(() => el.classList.remove('show'), ms);
}
