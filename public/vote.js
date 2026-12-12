import { $, esc, api, snow, toast, jerseyOf, miniJersey } from '/shared.js';
import { CAST, castKey, head, shades, cameo } from '/cast.js';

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
// Marina, the Check-in Queen, runs the login desk.
const GREETINGS = ["Hi, I'm Marina! 🎄 Welcome to the party. Name, please. I've got the list. 📋", "Next! 📋 Full name, please. Yes, the real one.", 'Checking everyone in! 📋 No name, no baklava.'];
function greet(html, mood = 'talk') {
  $('#greeter').innerHTML = `${head('checkin', mood)}<div class="say">${html}</div>`;
}
greet(GREETINGS[Math.floor(Math.random() * GREETINGS.length)], 'boing');
let greetedFirst = '';
$('#first').addEventListener('change', () => {
  const f = $('#first').value.trim().split(' ')[0];
  if (f && f !== greetedFirst && !$('#last').value.trim()) { greetedFirst = f; greet(`Hi <b>${esc(f)}</b>! 👋 Last name too, please. There's more than one of everybody here.`); }
});
async function login(first, last, extra = {}) {
  const btn = $('#loginBtn');
  btn.disabled = true; btn.textContent = 'Checking the roster…';
  $('#loginErr').textContent = '';
  try {
    const [fps, incognito] = await Promise.all([fingerprints(), detectIncognito()]);
    const r = await api('session', { body: { first, last, deviceId: deviceId(), ...fps, incognito, ...extra } });
    if (r.data.busted) return showFoul(r.data);
    if (r.data.sneaky) return showSneaky(r.data, first, last);
    if (!r.ok) {
      if (r.status === 404) {
        greet(`Hmm… <b>${esc(`${first} ${last}`.trim())}</b> isn't on my list. 📋 Full first name, check the spelling… or come find me at the desk.`, 'shake');
      } else $('#loginErr').textContent = r.data.error || 'Something went wrong. Try again.';
      return;
    }
    state.session = r.data;
    if (!extra.silent) setTimeout(() => cameo('checkin', `✅ You're checked in, <b>${esc(r.data.name.split(' ')[0])}</b>! Grab a plate and go vote. 🎄`), 500);
    localStorage.setItem(LS.session, JSON.stringify({ name: r.data.name }));
    if (r.data.incognito && !extra.silent) setTimeout(() => cameo('security', '🕵️ Incognito mode? Bold. I have noted it. I note <i>everything</i>.', 4500), 4800);
    await goCategories(true);
  } catch {
    $('#loginErr').textContent = "Can't reach the field. Check your connection and try again.";
  } finally {
    btn.disabled = false; btn.textContent = 'Step onto the field 🥏';
  }
}

$('#loginForm').addEventListener('submit', (e) => {
  e.preventDefault();
  unlockAudio();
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
  $('#foulDesk').innerHTML = head('checkin', 'shake');
  $('#foulCode').textContent = d.code;
  $('#foulBack').textContent = `My bad, I'm ${d.real} 🙈`;
  $('#foulBack').onclick = () => { $('#foul').classList.remove('show'); loginAs(d.real); };
  $('#foulShareMsg').hidden = true;
  playCaught(d);
}

// ---------- "You've been caught" cutscene ----------
// Points are in the cropped photo: x/1024 and (y-282)/993 of the guard GIF.
const SHOTS = {
  wide:  { x: '50%',   y: '50%',   s: 1 },
  torso: { x: '48.8%', y: '62%',   s: 1.9 },
  face:  { x: '47%',   y: '38%',   s: 2.8 },
  eyes:  { x: '47.4%', y: '34.5%', s: 5.2 },
  sword: { x: '50.5%', y: '80.5%', s: 2.6 }, // y + 50/s must stay <= 100 or the baked-in text shows
};
let caughtTimers = [];
function playCaught(d) {
  const foul = $('#foul'), stage = $('#caught'), frame = $('#caughtFrame'), cam = $('#cam'), cap = $('#caughtCap');
  caughtTimers.forEach(clearTimeout); caughtTimers = [];
  const shot = (k) => { const s = SHOTS[k]; cam.style.setProperty('--x', s.x); cam.style.setProperty('--y', s.y); cam.style.setProperty('--s', s.s); };
  const say = (html) => { cap.innerHTML = html; cap.classList.remove('pop'); void cap.offsetWidth; cap.classList.add('pop'); };
  const finish = () => {
    caughtTimers.forEach(clearTimeout); caughtTimers = [];
    foul.classList.remove('playing');
    stage.className = 'caught'; frame.className = 'caught-frame'; cam.classList.remove('tremble');
  };
  shot('wide'); cap.textContent = ''; stage.className = 'caught'; frame.className = 'caught-frame';
  foul.classList.add('show', 'playing');
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { finish(); navigator.vibrate?.([120, 60, 300]); return; }
  stage.onclick = finish;
  const real = `<span class="who">${esc(d.real)}</span>`, fake = `<span class="who">${esc(d.fake || 'someone else')}</span>`;
  const at = (ms, fn) => caughtTimers.push(setTimeout(fn, ms));
  at(0,    () => { stage.classList.add('siren-on'); say('🚨 HOLD UP 🚨'); sfx.siren(); navigator.vibrate?.([80, 60, 80]); });
  at(800,  () => { frame.classList.add('in'); sfx.thud(); say('The Commissioner<br>saw that.'); navigator.vibrate?.(200); });
  at(2000, () => { stage.classList.remove('siren-on'); shot('torso'); sfx.dun(220, .28); say(`${real}…`); });
  at(2600, () => { shot('face'); sfx.dun(207.7, .28); say(`…voting as<br>${fake}?!`); });
  at(3200, () => { shot('eyes'); cam.classList.add('tremble'); sfx.dun(174.6, 1.1, true); navigator.vibrate?.([300]); });
  at(4500, () => { cam.classList.remove('tremble'); shot('sword'); stage.classList.add('shing'); sfx.shing(); say('⚔️ SHIIING ⚔️'); navigator.vibrate?.([40, 30, 40]); });
  at(5700, () => { shot('wide'); say('You have been<br>CAUGHT.'); });
  at(6900, finish);
}

// Tiny synth for the cutscene. Phones only allow audio after a tap, so unlockAudio()
// runs on the login button and the cutscene reuses that context.
let ac = null;
function unlockAudio() {
  try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch { ac = null; }
}
const tone = (type, f0, f1, dur, vol, delay = 0) => {
  if (!ac) return;
  const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur + 0.05);
  return o;
};
const noise = (dur, vol, hp, delay = 0) => {
  if (!ac) return;
  const t = ac.currentTime + delay, b = ac.createBuffer(1, ac.sampleRate * dur, ac.sampleRate), ch = b.getChannelData(0);
  for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / ch.length);
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = b; f.type = 'highpass'; f.frequency.value = hp; g.gain.value = vol;
  s.connect(f).connect(g).connect(ac.destination); s.start(t);
};
const sfx = {
  siren() { for (let i = 0; i < 4; i++) tone('square', i % 2 ? 960 : 720, i % 2 ? 960 : 720, 0.19, 0.05, i * 0.2); },
  thud() { tone('sine', 140, 38, 0.35, 0.6); noise(0.12, 0.25, 200); },
  dun(f, dur, vib) {
    [1, 1.5, 2].forEach((m, i) => {
      const o = tone('sawtooth', f * m, f * m * (vib ? 0.97 : 1), dur, [0.12, 0.05, 0.04][i]);
      if (vib && o && ac) { const l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = 6; lg.gain.value = 4; l.connect(lg).connect(o.frequency); l.start(); l.stop(ac.currentTime + dur); }
    });
  },
  shing() { noise(0.18, 0.35, 3000); tone('sine', 2200, 6200, 0.25, 0.08); [3150, 4720, 6930].forEach((f, i) => tone('sine', f, f, 1.2 - i * 0.2, 0.05, 0.05)); },
};
$('#foulShare').addEventListener('click', () => { $('#foulShareMsg').hidden = false; });

function showSneaky(d, first, last) {
  $('#sneakyCall').textContent = d.call;
  $('#sneakyText').textContent = d.text;
  $('#sneakyBack').textContent = `Fine, I'm ${d.real} 😅`;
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
  if (state.session.votes[key]) return cameo('security', 'You already voted here. 🕶️ Nice try. I saw that.', 3200);
  if (!state.live.settings.open[key]) return cameo('pres', 'Voting on this one is closed. 🔒 Executive decision. Take it up with Congress.', 3500);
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
  else if (state.picks.length >= state.live.maxPicks) return cameo('rudolph', `Whoa, max ${state.live.maxPicks} picks! 🦌 Even Santa only has one sleigh. Tap one to drop it.`, 3500);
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

$('#submitBtn').addEventListener('click', () => {
  const avail = state.live.items.filter((i) => i.category === state.category).length;
  const max = Math.min(state.live.maxPicks || 3, avail);
  if (state.picks.length === 1 && max > 1) return openSure(max);
  submitVote();
});

async function submitVote() {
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
  if (!r.data.selfPass?.length && Math.random() < 0.5) setTimeout(() => cameo('pres', [
    'Thank you for your service. 🫡 Democracy is alive at this party.',
    'A vote well thrown. 🫡 The President is proud of you.',
    'Every vote counts. Especially yours. Now go grab dessert. 🫡',
    "Noted for the record. 🫡 You're a model citizen of this frisbee nation.",
  ][Math.floor(Math.random() * 4)]), 1800);
  setTimeout(() => goCategories(true), 700);
  if (r.data.selfPass?.length) setTimeout(() => showSelfPass(r.data.selfPass), 900);
}

// ---------- Gags ----------
function showSelfPass(names) {
  const list = names.map((n) => `<b>${esc(n)}</b>`).join(' and ');
  $('#selfWho').innerHTML = head('security', 'boing', shades);
  $('#selfText').innerHTML = `You just voted for your own ${list}. 🥏 Illegal in ultimate, legal at Christmas… but the TV will know.`;
  $('#selfpass').classList.add('show');
  navigator.vibrate?.([60, 40, 60]);
}
$('#selfOk').addEventListener('click', () => $('#selfpass').classList.remove('show'));

$('#goBribe').addEventListener('click', async () => {
  const b = $('#goBribe');
  if (b.disabled) return;
  b.disabled = true;
  try {
    const r = await api('bribe', { body: { token: state.session.token } });
    if (expired(r)) return;
    if (!r.ok) { toast(r.data.error || 'The Commissioner is busy. Try again.'); return; }
    $('#bribeGift').textContent = r.data.gift + '.';
    $('#bribeWhy').textContent = r.data.refusal;
    const veto = !!r.data.veto;
    $('#bribeWho').innerHTML = veto ? head('pres', 'talk') : '🍪';
    $('#bribeWho').classList.toggle('gag-emoji', !veto);
    $('#bribeTitle').textContent = veto ? 'This one went all the way to the President. You offered…' : 'You slid the Commissioner…';
    const stamp = $('#bribe .stamp');
    stamp.textContent = veto ? 'VETOED' : 'DENIED';
    stamp.classList.toggle('veto', veto); stamp.style.animation = 'none'; void stamp.offsetWidth; stamp.style.animation = '';
    $('#bribe').classList.add('show');
    navigator.vibrate?.([30, 40, 200]);
  } finally { setTimeout(() => { b.disabled = false; }, 1500); }
});
$('#bribeOk').addEventListener('click', () => $('#bribe').classList.remove('show'));

// One pick only? "Are you SURE?" The No button runs away a few times, then gives up.
const DODGE_LINES = ['nope', 'too slow', 'missed 😏', 'almost!', 'not today'];
let dodges = 0;
function openSure(max) {
  dodges = 0;
  const no = $('#sureNo');
  no.textContent = 'No'; no.classList.remove('tired'); no.style.transform = '';
  $('#sureWho').innerHTML = head('rudolph', 'boing');
  $('#sureText').textContent = `🦌 Mark here (yes, the antlers are real). Just ONE pick? You get ${max} throws in this category. Even I pull a whole sleigh.`;
  $('#sure').classList.add('show');
}
function dodge() {
  const no = $('#sureNo'), card = $('#sure .gag-card');
  if (dodges >= DODGE_LINES.length) return false;
  const cw = card.clientWidth, bw = no.offsetWidth;
  const x = (Math.random() - 0.5) * Math.max(60, cw - bw - 20) - no.offsetLeft / 2;
  const y = -(40 + Math.random() * 150);
  no.style.transform = `translate(${x}px, ${y}px) rotate(${(Math.random() - 0.5) * 30}deg)`;
  no.textContent = DODGE_LINES[dodges++];
  const r = $('#sureWho .chead');
  r.className = 'chead shake'; clearTimeout(r._t); r._t = setTimeout(() => { r.className = 'chead'; }, 600);
  navigator.vibrate?.(20);
  if (dodges === DODGE_LINES.length) setTimeout(() => {
    no.classList.add('tired'); no.style.transform = ''; no.textContent = 'ugh, fine 😮‍💨';
    $('#sureText').textContent = "🦌 Mark is tired of chasing that button. Fine, go pick some more.";
    $('#sureWho .chead').className = 'chead nod';
  }, 700);
  return true;
}
$('#sureNo').addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') dodge(); });
$('#sureNo').addEventListener('pointerdown', (e) => { if (dodges < DODGE_LINES.length) { e.preventDefault(); dodge(); } });
$('#sureNo').addEventListener('click', (e) => {
  if (dodges < DODGE_LINES.length) { e.preventDefault(); return; }
  $('#sure').classList.remove('show');
  cameo('rudolph', 'Good call. 🦌 More picks, more points. Go on.', 3200);
});
$('#sureYes').addEventListener('click', () => { $('#sure').classList.remove('show'); submitVote(); });

// ---------- Live comments (the TV's commentary booth) ----------
const SPAM_LINES = [
  ['Sir/Madam, this is a Christmas party.', 'Thomas has confiscated your microphone. You may have it back when you calm down. 🕶️'],
  ['Easy, Shakespeare.', "One comment every 20 seconds. Thomas is holding your mic until then. 🕶️"],
  ['Breaking news: you talk a lot.', 'The commentary booth has a waiting list. Thomas put you at the bottom. 🕶️'],
  ['Spam detected.', "Thomas doesn't even like spam on his plate. Your mic is in his pocket now. 🕶️"],
];
const RUDE_LINES = [
  ['Whoa there.', 'Thomas read that and said absolutely not. Keep it Christmas-friendly. 🎄'],
  ["Not on Marina's list.", "That word isn't checked in at this party. Try again, nicely. 📋"],
];
let spamN = 0;
function micConfiscated(rude) {
  const [title, why] = (rude ? RUDE_LINES : SPAM_LINES)[spamN++ % (rude ? RUDE_LINES : SPAM_LINES).length];
  $('#spamTitle').textContent = title;
  $('#spamWhy').textContent = why;
  const card = $('#spam .spam-card');
  card.classList.remove('go'); void card.offsetWidth; card.classList.add('go');
  $('#spam').classList.add('show');
  navigator.vibrate?.([60, 40, 60]);
}
$('#spamOk').addEventListener('click', () => $('#spam').classList.remove('show'));
$('#micForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = $('#micText').value.trim();
  if (!text) return;
  const btn = $('#micBtn');
  btn.disabled = true;
  try {
    const r = await api('comment', { body: { token: state.session.token, text } });
    if (r.status === 429) return micConfiscated(false);
    if (r.status === 400 && /Thomas/.test(r.data.error || '')) return micConfiscated(true);
    if (!r.ok) return toast(r.data.error || 'The mic cut out. Try again.');
    $('#micText').value = '';
    cameo(pick2(['checkin', 'rudolph', 'pres']), pick2([
      "🎙️ You're on the TV! Look up.",
      "🎙️ Comment's live. The whole room can see it. No pressure.",
      '🎙️ On air! Mark is already reading it out loud.',
    ]), 3200);
  } finally { btn.disabled = false; }
});
const pick2 = (a) => a[Math.floor(Math.random() * a.length)];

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
  const [pk, pline] = [
    ['rudolph', '🔮 Prediction locked. My antlers say… maybe. 🦌'],
    ['checkin', "🔮 Prediction noted. I'm writing it on my list. In pen. 📋"],
    ['security', "🔮 Prediction logged. If you're right, I'll pretend I knew. 🕶️"],
  ][Math.floor(Math.random() * 3)];
  cameo(pk, pline, 3200);
  goPredict();
});

// ---------- Jersey ----------
const NICKNAMES = ['Huck Norris', 'The Flick of Bel-Air', 'Sir Lay-Out', 'Captain Stall Count', 'The Disc Jockey', 'Rudolph the Red-Zone Reindeer',
  'Frosty the Throwman', 'Mistletoe Marker', 'Feliz Navi-Disc', 'The Hot Cocoa Handler', 'Sugar Plum Cutter', 'Kris Kringle Callahan',
  'Jolly Old Saint Hucklas', 'The Gingerbread Deep Threat', 'The Grinch Who Stole the Disc', 'Eggnog in the End Zone', 'Silent Night Defender', 'Jingle Bell Hammer'];
const POSITIONS = ['Sweater Critic', 'Head Food Taster', 'Dessert Sommelier', 'Sideline Heckler', 'Spirit Captain', 'Chief Snack Handler',
  'Professional Cake Cutter', 'Eggnog Cup Defender', 'Deep Deep Deep', 'Hammer Specialist', 'Bench Warmer Supreme', 'Ornament Handler'];

function goJersey(finished) {
  const name = state.session.name;
  const { h, bg, fg, num, last } = jerseyOf(name);
  const voted = Object.keys(cats()).filter((c) => state.session.votes[c]).length;
  $('#jersey').innerHTML = `
    <div class="jersey" style="--jb:${bg};--jf:${fg}">
      <div class="j-shape"><div class="j-last">${esc(last.toUpperCase())}</div><div class="j-num">${num}</div><div class="j-badge">🥏</div></div>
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
  if (finished && done) setTimeout(() => cameo('checkin', '🎽 All voted! You are officially checked OUT. Go eat dessert. 📋', 4500), 400);
}
$('#goJersey').addEventListener('click', () => goJersey(false));

// ---------- Hype reactions ----------
function renderHype() {
  const set = state.live?.reactionSet || [];
  if ($('#hypeBtns').childElementCount === set.length) return;
  $('#hypeBtns').innerHTML = set.map((e) => {
    const k = castKey(e);
    return k
      ? `<button class="hype-btn face" data-e="${esc(e)}" style="background-image:url('${CAST[k].head}')" aria-label="Send ${esc(CAST[k].hype)}"></button>`
      : `<button class="hype-btn" data-e="${esc(e)}" aria-label="Send ${esc(e)}">${esc(e)}</button>`;
  }).join('');
}
$('#hypeBtns').addEventListener('click', async (e) => {
  const b = e.target.closest('.hype-btn');
  if (!b || !state.session) return;
  const rect = b.getBoundingClientRect();
  const f = document.createElement('div');
  f.className = 'floaty';
  const k = castKey(b.dataset.e);
  if (k) f.innerHTML = head(k, '', k === 'security' ? shades : ''); else f.textContent = b.dataset.e;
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
