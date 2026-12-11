import { $, esc, api, snow, toast } from '/shared.js';

snow();

const LS = { device: 'gd_device', session: 'gd_session' };
const state = { live: null, session: null, category: null, picks: [], screen: 's-login', prevScreen: 's-cats' };

// ---------- Device identity ----------
function deviceId() {
  let id = localStorage.getItem(LS.device);
  if (!id) {
    const b = crypto.getRandomValues(new Uint8Array(12));
    id = btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    localStorage.setItem(LS.device, id);
  }
  return id;
}

const sha = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))]
  .slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');

// Two fingerprints: a detailed one (includes a canvas drawing) and a coarse one without it,
// because Safari's private mode adds noise to canvas reads. Identical phones can share either,
// so the server only uses them as hints.
async function fingerprints() {
  try {
    const coarse = [
      navigator.userAgent, navigator.language, (navigator.languages || []).join(','), Intl.DateTimeFormat().resolvedOptions().timeZone,
      screen.width, screen.height, screen.colorDepth, devicePixelRatio, navigator.hardwareConcurrency, navigator.maxTouchPoints,
    ].join('|');
    const c = document.createElement('canvas');
    const g = c.getContext('2d');
    g.textBaseline = 'top'; g.font = '16px Arial'; g.fillStyle = '#f60'; g.fillRect(0, 0, 80, 20);
    g.fillStyle = '#069'; g.fillText('Golden Disc 🥏', 2, 2);
    return { fpc: await sha(coarse), fp: await sha(coarse + '|' + navigator.deviceMemory + '|' + c.toDataURL()) };
  } catch { return {}; }
}

// Best-effort private-browsing detection. Returns true, false, or null (can't tell).
async function detectIncognito() {
  try {
    const ua = navigator.userAgent;
    const isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isFirefox = /Firefox|FxiOS/.test(ua) && !isIOS;
    const isSafari = isIOS || (/Safari/.test(ua) && !/Chrome|Chromium|Edg|OPR|Android/.test(ua));
    if (navigator.brave) return null; // Brave fakes storage quotas even in normal windows

    if (isSafari || isFirefox) {
      if (!navigator.storage?.getDirectory) return null;
      try { await navigator.storage.getDirectory(); return false; } catch (e) {
        const msg = String(e?.message || e);
        return isSafari ? msg.includes('unknown transient reason') : msg.includes('Security error');
      }
    }
    // Chromium: private windows get an in-memory storage quota far below the normal disk-based one.
    const quota = await new Promise((resolve) => {
      if (navigator.webkitTemporaryStorage?.queryUsageAndQuota) navigator.webkitTemporaryStorage.queryUsageAndQuota((_, q) => resolve(q), () => resolve(null));
      else if (navigator.storage?.estimate) navigator.storage.estimate().then((e) => resolve(e.quota), () => resolve(null));
      else resolve(null);
    });
    if (!quota) return null;
    const heap = performance?.memory?.jsHeapSizeLimit || 1073741824;
    return quota < heap * 2;
  } catch { return null; }
}

// ---------- Navigation ----------
function show(id) {
  if (id !== state.screen && ['s-cats', 's-done'].includes(state.screen)) state.prevScreen = state.screen;
  state.screen = id;
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
  $('#tray').classList.toggle('show', id === 's-vote');
  $('#hype').classList.toggle('show', ['s-cats', 's-done', 's-predict'].includes(id));
  window.scrollTo({ top: 0, behavior: 'instant' });
}
document.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', () => goCategories(false)));

async function loadLive() {
  const r = await api('live');
  if (r.ok) state.live = r.data;
  return r.ok;
}

// ---------- Login ----------
async function login(first, last, extra = {}) {
  const btn = $('#loginBtn');
  btn.disabled = true; btn.textContent = 'Checking the roster…';
  $('#loginErr').textContent = '';
  try {
    const [fps, incognito] = await Promise.all([fingerprints(), detectIncognito()]);
    const r = await api('session', { body: { first, last, deviceId: deviceId(), ...fps, incognito, ...extra } });
    if (r.data.busted) return showFoul(r.data);
    if (r.data.sneaky) return showSneaky(r.data, first, last);
    if (!r.ok) { $('#loginErr').textContent = r.data.error || 'Something went wrong. Try again.'; return; }
    state.session = r.data;
    localStorage.setItem(LS.session, JSON.stringify({ name: r.data.name }));
    if (r.data.incognito && !extra.silent) setTimeout(() => toast('🕶️ Incognito spotted. Bold move. The refs have noted it.', 4000), 600);
    await goCategories(true);
  } catch {
    $('#loginErr').textContent = "Can't reach the field. Check your connection and try again.";
  } finally {
    btn.disabled = false; btn.textContent = 'Step onto the field 🥏';
  }
}

$('#loginForm').addEventListener('submit', (e) => {
  e.preventDefault();
  login($('#first').value, $('#last').value);
});

// Switching player keeps this phone's id, so trying another name gets the referee treatment.
document.querySelectorAll('.switch').forEach((b) => b.addEventListener('click', () => {
  localStorage.removeItem(LS.session);
  state.session = null;
  $('#first').value = ''; $('#last').value = '';
  show('s-login');
  $('#first').focus();
}));

// ---------- Referee calls ----------
function loginAs(fullName, extra) {
  const [f, ...rest] = fullName.split(' ');
  $('#first').value = f; $('#last').value = rest.join(' ');
  login(f, rest.join(' '), extra);
}

function showFoul(d) {
  $('#foulCall').textContent = d.call;
  $('#foulText').textContent = d.text;
  $('#foulReal').textContent = d.real;
  $('#foulCode').textContent = d.code;
  $('#foulBack').textContent = `My bad, I'm ${d.real.split(' ')[0]} 🙈`;
  $('#foulBack').onclick = () => { $('#foul').classList.remove('show'); loginAs(d.real); };
  $('#foulShareMsg').hidden = true;
  $('#foul').classList.add('show');
  navigator.vibrate?.([120, 60, 120, 60, 300]);
}
$('#foulShare').addEventListener('click', () => { $('#foulShareMsg').hidden = false; });

function showSneaky(d, first, last) {
  $('#sneakyCall').textContent = d.call;
  $('#sneakyText').textContent = d.text;
  $('#sneakyBack').textContent = `Fine, I'm ${d.real.split(' ')[0]} 😅`;
  $('#sneakyBack').onclick = () => { $('#sneaky').classList.remove('show'); loginAs(d.real); };
  $('#sneakyPlead').textContent = `I'm really ${first.trim()}! Review the tape 🎥`;
  $('#sneakyPlead').onclick = () => { $('#sneaky').classList.remove('show'); login(first, last, { plead: true, silent: true }); };
  $('#sneaky').classList.add('show');
  navigator.vibrate?.([80, 40, 80]);
}
['#foul', '#sneaky'].forEach((s) => $(s).addEventListener('click', (e) => { if (e.target === $(s)) $(s).classList.remove('show'); }));

// ---------- Categories ----------
const cats = () => state.live.categories;
const allVoted = () => Object.keys(cats()).every((c) => state.session.votes[c]);

async function goCategories(fresh) {
  await loadLive();
  const { live, session } = state;
  const first = session.name.split(' ')[0];
  document.querySelectorAll('.whoami').forEach((el) => { el.textContent = session.name; });
  renderHype();
  if (fresh && allVoted()) return goJersey(true);
  const left = Object.keys(live.categories).filter((c) => !session.votes[c]);
  $('#catsTitle').textContent = left.length ? `${first}, which award are we voting on?` : `All done, ${first}! 🏆`;
  $('#cats').innerHTML = Object.entries(live.categories).map(([key, c]) => {
    const voted = session.votes[key];
    const open = live.settings.open[key];
    const cls = voted ? 'done' : open ? '' : 'closed';
    const label = voted ? '✓ Thrown' : open ? `Pick up to ${live.maxPicks} →` : '🔒 Voting closed';
    return `<button class="cat ${cls}" data-cat="${esc(key)}" style="--c:${esc(c.color)}" ${voted || !open ? 'aria-disabled="true"' : ''}>
      <div><div class="emoji">${esc(c.emoji)}</div><h3>${esc(c.title)}</h3><div class="sub">${esc(c.sub)}${c.wildcard ? ' · <b>WILDCARD</b>' : ''}</div></div>
      <span class="state">${label}</span></button>`;
  }).join('');
  show('s-cats');
}

$('#cats').addEventListener('click', (e) => {
  const b = e.target.closest('.cat');
  if (!b) return;
  const key = b.dataset.cat;
  if (state.session.votes[key]) return toast('Already thrown! One vote per category. 🥏');
  if (!state.live.settings.open[key]) return toast('The Commissioner closed this one. 🔒');
  openCategory(key);
});

const photo = (item, cat) => item.image
  ? `<div class="ph" style="background-image:url('${esc(item.image)}')"></div>`
  : `<div class="ph noimg" style="--c:${esc(cat.color)}">${esc(cat.emoji)}</div>`;

// ---------- Voting ----------
function openCategory(key) {
  state.category = key;
  state.picks = [];
  const c = cats()[key];
  $('#voteSub').textContent = `${c.emoji} ${c.sub}`;
  $('#voteTitle').textContent = c.title;
  const items = state.live.items.filter((i) => i.category === key);
  $('#voteHint').textContent = `Tap up to ${Math.min(state.live.maxPicks, items.length)} favourites. All picks count the same, so the order doesn't matter.`;
  $('#grid').innerHTML = items.length ? items.map((i) => `
    <button class="entry" data-id="${esc(i.id)}" aria-pressed="false">
      ${photo(i, c)}
      ${i.image ? `<span class="zoom" role="button" aria-label="Enlarge photo" data-zoom="${esc(i.image)}">🔍</span>` : ''}
      <span class="badge"></span>
      <div class="meta"><div class="nm">${esc(i.name)}</div>${i.by ? `<div class="by">${esc(i.by)}</div>` : ''}</div>
    </button>`).join('') : '<p class="lede">No entries yet. The Commissioner is still setting up the field.</p>';
  renderPicks();
  show('s-vote');
}

$('#grid').addEventListener('click', (e) => {
  const z = e.target.closest('[data-zoom]');
  if (z) { e.stopPropagation(); $('#lightbox img').src = z.dataset.zoom; $('#lightbox').classList.add('show'); return; }
  const card = e.target.closest('.entry');
  if (!card) return;
  const id = card.dataset.id;
  const i = state.picks.indexOf(id);
  if (i >= 0) state.picks.splice(i, 1);
  else if (state.picks.length >= state.live.maxPicks) return toast(`Max ${state.live.maxPicks} picks. Tap one to drop it.`);
  else { state.picks.push(id); navigator.vibrate?.(15); }
  renderPicks();
});
$('#lightbox').addEventListener('click', () => $('#lightbox').classList.remove('show'));

function renderPicks() {
  const max = state.live.maxPicks;
  document.querySelectorAll('.entry').forEach((el) => {
    const n = state.picks.indexOf(el.dataset.id);
    el.classList.toggle('on', n >= 0);
    el.classList.toggle('full', state.picks.length >= max);
    el.setAttribute('aria-pressed', n >= 0);
    el.querySelector('.badge').textContent = n >= 0 ? n + 1 : '';
  });
  const byId = Object.fromEntries(state.live.items.map((i) => [i.id, i]));
  $('#slots').innerHTML = Array.from({ length: max }, (_, k) => {
    const it = byId[state.picks[k]];
    if (!it) return '<span class="slot"></span>';
    return it.image ? `<span class="slot filled" style="background-image:url('${esc(it.image)}')"></span>` : `<span class="slot filled emo">${esc(cats()[it.category].emoji)}</span>`;
  }).join('');
  const n = state.picks.length;
  $('#trayCount').textContent = n ? `${n} of ${max} picked` : `Tap up to ${max}`;
  $('#submitBtn').disabled = !n;
}

function expired(r) {
  if (r.status !== 401) return false;
  toast(r.data.error || 'Session expired. Check in again.');
  localStorage.removeItem(LS.session);
  show('s-login');
  return true;
}

$('#submitBtn').addEventListener('click', async () => {
  const btn = $('#submitBtn');
  btn.disabled = true; btn.textContent = 'Throwing…';
  const r = await api('vote', { body: { token: state.session.token, category: state.category, picks: state.picks } });
  btn.textContent = 'Throw it 🥏';
  if (expired(r)) return;
  if (!r.ok) {
    toast(r.data.error || 'That throw went out of bounds. Try again.');
    if (r.status === 409) state.session.votes[state.category] = true;
    return goCategories(false);
  }
  state.session.votes[state.category] = r.data.picks;
  const box = document.createElement('div');
  box.className = 'throwbox';
  box.innerHTML = '<div class="throw"></div>';
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 1200);
  toast(['Caught in the end zone! 🙌', 'Huge throw! 🥏', 'Point scored! 🎄', 'Callahan! 🔥'][Math.floor(Math.random() * 4)]);
  setTimeout(() => goCategories(true), 700);
});

// ---------- Predictions ----------
async function goPredict() {
  await loadLive();
  const preds = state.session.predictions || {};
  $('#predictList').innerHTML = Object.entries(cats()).map(([key, c]) => {
    const items = state.live.items.filter((i) => i.category === key);
    if (!items.length) return '';
    const open = state.live.settings.open[key] && state.live.settings.ceremony?.cat !== key;
    const mine = items.find((i) => i.id === preds[key]);
    return `<div class="pcat" style="--c:${esc(c.color)}">
      <div class="phead"><span>${esc(c.emoji)} <b>${esc(c.title)}</b></span>
        <small>${open ? (mine ? `Your pick: ${esc(mine.name)}${mine.by ? ` (${esc(mine.by)})` : ''}` : 'Tap your winner') : `🔒 Locked${mine ? `: ${esc(mine.name)}` : ''}`}</small></div>
      <div class="pstrip">${items.map((i) => `
        <button class="pitem ${i.id === preds[key] ? 'on' : ''}" data-cat="${esc(key)}" data-id="${esc(i.id)}" ${open ? '' : 'disabled'}>
          ${photo(i, c)}<span class="pn"><b>${esc(i.name)}</b>${i.by ? `<small>${esc(i.by)}</small>` : ''}</span></button>`).join('')}
      </div></div>`;
  }).join('');
  show('s-predict');
}
$('#goPredict').addEventListener('click', goPredict);
$('#donePredict').addEventListener('click', goPredict);

$('#predictList').addEventListener('click', async (e) => {
  const b = e.target.closest('.pitem');
  if (!b || b.disabled) return;
  const r = await api('predict', { body: { token: state.session.token, category: b.dataset.cat, itemId: b.dataset.id } });
  if (expired(r)) return;
  if (!r.ok) { toast(r.data.error); return goPredict(); }
  state.session.predictions = { ...(state.session.predictions || {}), [b.dataset.cat]: b.dataset.id };
  toast('🔮 Locked in. The Oracle has spoken.');
  goPredict();
});

// ---------- Jersey ----------
const NICKNAMES = ['Huck Norris', 'The Flick of Bel-Air', 'Sir Lay-Out', 'Captain Stall Count', 'The Disc Jockey', 'Rudolph the Red-Zone Reindeer',
  'Frosty the Throwman', 'Mistletoe Marker', 'Feliz Navi-Disc', 'The Hot Cocoa Handler', 'Sugar Plum Cutter', 'Kris Kringle Callahan',
  'Jolly Old Saint Hucklas', 'The Gingerbread Deep Threat', 'The Grinch Who Stole the Disc', 'Eggnog in the End Zone', 'Silent Night Defender', 'Jingle Bell Hammer'];
const POSITIONS = ['Sweater Critic', 'Head Food Taster', 'Dessert Sommelier', 'Sideline Heckler', 'Spirit Captain', 'Chief Snack Handler',
  'Professional Cake Cutter', 'Eggnog Cup Defender', 'Deep Deep Deep', 'Hammer Specialist', 'Bench Warmer Supreme', 'Ornament Handler'];
const JERSEY_COLORS = [['#e63946', '#fff'], ['#1f7a4d', '#ffc94a'], ['#ffc94a', '#10172e'], ['#2a6fdb', '#fff'], ['#7b2cbf', '#ffc94a']];

function hashOf(s) { let h = 2166136261; for (const ch of s) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

function goJersey(finished) {
  const name = state.session.name;
  const h = hashOf(name.toLowerCase());
  const [bg, fg] = JERSEY_COLORS[h % JERSEY_COLORS.length];
  const num = h % 100;
  const last = name.split(' ').slice(1).join(' ') || name;
  const voted = Object.keys(cats()).filter((c) => state.session.votes[c]).length;
  $('#jersey').innerHTML = `
    <div class="jersey" style="--jb:${bg};--jf:${fg}">
      <div class="j-shape"><div class="j-last">${esc(last.toUpperCase())}</div><div class="j-num">${num < 10 && h % 7 === 0 ? '0' + num : num}</div><div class="j-badge">🥏</div></div>
      <div class="j-card">
        <div class="j-nick">“${esc(NICKNAMES[h % NICKNAMES.length])}”</div>
        <div class="j-name">${esc(name)}</div>
        <div class="j-stats"><span><b>${esc(POSITIONS[(h >>> 5) % POSITIONS.length])}</b>Position</span><span><b>${voted}/${Object.keys(cats()).length}</b>Ballots</span><span><b>${new Date().getFullYear()}</b>Season</span></div>
        <div class="j-foot">North Pole Ultimate Club · Golden Disc Awards</div>
      </div>
    </div>`;
  const done = allVoted();
  $('#doneKicker').textContent = done ? 'Full field sweep' : 'Official player card';
  $('#doneTitle').innerHTML = done ? 'That\'s game! <span class="gold">🏆</span>' : 'Your <span class="gold">jersey</span>';
  $('#doneLede').textContent = done ? "All your votes are in. Here's your official player card: screenshot it, flex it." : 'Screenshot it, flex it, then go finish your ballots.';
  $('#doneGif').hidden = !done;
  show('s-done');
  if (finished && done) setTimeout(() => toast('🎽 Jersey issued. Wear it with pride.'), 400);
}
$('#goJersey').addEventListener('click', () => goJersey(false));

// ---------- Hype reactions ----------
function renderHype() {
  const set = state.live?.reactionSet || [];
  if ($('#hypeBtns').childElementCount === set.length) return;
  $('#hypeBtns').innerHTML = set.map((e) => `<button class="hype-btn" data-e="${esc(e)}" aria-label="Send ${esc(e)}">${esc(e)}</button>`).join('');
}
$('#hypeBtns').addEventListener('click', async (e) => {
  const b = e.target.closest('.hype-btn');
  if (!b || !state.session) return;
  const rect = b.getBoundingClientRect();
  const f = document.createElement('div');
  f.className = 'floaty'; f.textContent = b.dataset.e;
  f.style.left = rect.left + rect.width / 2 + 'px'; f.style.top = rect.top + 'px';
  document.body.appendChild(f);
  setTimeout(() => f.remove(), 1300);
  navigator.vibrate?.(10);
  const r = await api('react', { body: { token: state.session.token, e: b.dataset.e } });
  if (expired(r)) return;
  if (r.status === 429) toast(r.data.error, 1200);
});

// ---------- Boot ----------
(async function boot() {
  show('s-login');
  const saved = JSON.parse(localStorage.getItem(LS.session) || 'null');
  if (saved?.name) loginAs(saved.name, { silent: true });
})();
