// The TV: live scoreboard, lead-change banners, referee calls, floating hype, and the reveal ceremony.
import { $, esc, api, snow, confetti, miniJersey } from '/shared.js';
import { CAST, castKey, head, shades } from '/cast.js';

snow(28);

const ROWS = 8, ROW_H = 72;
const POLL = 1500;
$('#host').textContent = location.host;
$('#qr').src = 'https://api.qrserver.com/v1/create-qr-code/?margin=0&size=200x200&data=' + encodeURIComponent(location.origin + '/');

let prev = null;
let since = 0;
const leaders = {};

// ---------- Sound (browsers need one click before audio can play) ----------
let audio = null;
$('#sound').addEventListener('click', () => {
  if (audio) { audio.close(); audio = null; $('#sound').textContent = '🔇 Sound off'; return; }
  audio = new AudioContext();
  $('#sound').textContent = '🔊 Sound on';
  whistle();
});
function noise(dur) {
  const b = audio.createBuffer(1, audio.sampleRate * dur, audio.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = audio.createBufferSource(); s.buffer = b; return s;
}
function hit(at, vol, dur = 0.09, freq = 900) {
  const s = noise(dur), f = audio.createBiquadFilter(), g = audio.createGain();
  f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8;
  g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.001, at + dur);
  s.connect(f).connect(g).connect(audio.destination); s.start(at);
}
function drumroll(seconds = 2.2) {
  if (!audio) return;
  const t = audio.currentTime;
  for (let x = 0; x < seconds; x += 0.045) hit(t + x, 0.15 + 0.5 * (x / seconds));
}
function crash(at = 0) {
  if (!audio) return;
  const t = audio.currentTime + at;
  hit(t, 1, 0.25, 150);
  const s = noise(2), f = audio.createBiquadFilter(), g = audio.createGain();
  f.type = 'highpass'; f.frequency.value = 5000;
  g.gain.setValueAtTime(0.6, t); g.gain.exponentialRampToValueAtTime(0.001, t + 2);
  s.connect(f).connect(g).connect(audio.destination); s.start(t);
}
function whistle() {
  if (!audio) return;
  const t = audio.currentTime, o = audio.createOscillator(), lfo = audio.createOscillator(), lg = audio.createGain(), g = audio.createGain();
  o.frequency.value = 2800; lfo.frequency.value = 38; lg.gain.value = 180;
  lfo.connect(lg).connect(o.frequency);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.18, t + 0.03);
  g.gain.setValueAtTime(0.18, t + 0.5); g.gain.linearRampToValueAtTime(0, t + 0.6);
  o.connect(g).connect(audio.destination);
  o.start(t); lfo.start(t); o.stop(t + 0.62); lfo.stop(t + 0.62);
}

// ---------- Polling ----------
async function tick() {
  if (document.hidden) return;
  const r = await api('live' + (since ? `?since=${since}` : ''));
  if (!r.ok) return;
  const d = r.data;
  renderBoard(d);
  if (prev) {
    if (prev.settings.sealed && !d.settings.sealed) { confetti(220); crash(); }
    if (d.fouls > prev.fouls) { flashFoul(d.lastCall); setTimeout(() => say(pick(FOUL_LINES), true), 11500); }
    floatReactions(d.reactions);
    boothReact(d.reactions);
    (d.comments || []).forEach(boothComment);
    boothBallots(d);
    (d.gags || []).forEach(showGag);
  }
  since = Math.max(since, d.now - 1, ...d.reactions.map((x) => x.t), ...(d.gags || []).map((x) => x.t), ...(d.comments || []).map((x) => x.t));
  renderCeremony(d);
  prev = d;
}

// ---------- Scoreboard ----------
const label = (i) => (i.by ? `${i.name} (${i.by})` : i.name);
const thumb = (i, c, cls = 'thumb') => i.image
  ? `<div class="${cls}" style="background-image:url('${esc(i.image)}')"></div>`
  : `<div class="${cls} noimg" style="--c:${esc(c.color)}">${esc(c.emoji)}</div>`;

function renderBoard(d) {
  $('#ballots').textContent = Object.values(d.turnout).reduce((a, b) => a + b, 0);
  $('#fouls').textContent = d.fouls;
  const cols = $('#cols');
  cols.querySelectorAll('.col').forEach((el) => { if (!d.categories[el.dataset.cat]) el.remove(); });

  for (const [key, c] of Object.entries(d.categories)) {
    let col = cols.querySelector(`[data-cat="${CSS.escape(key)}"]`);
    if (!col) {
      col = document.createElement('article');
      col.className = 'col'; col.dataset.cat = key; col.style.setProperty('--c', c.color);
      col.innerHTML = `<div class="ctitle"><span class="e">${esc(c.emoji)}</span><div><h2>${esc(c.title)}</h2><div class="s">${esc(c.sub)}${c.wildcard ? ' · WILDCARD' : ''}</div></div><span class="closedtag" hidden>🔒 Closed</span></div>
        <div class="turn"><div class="bar"><i></i></div><div class="lbl"><span class="tl"></span><span class="tp"></span></div></div>
        <div class="rows"></div><div class="sealed" hidden><div class="lock">🔒</div><h2>Sealed</h2><p>The Commissioner reveals at the final whistle.</p></div>`;
      cols.appendChild(col);
    }
    const n = d.turnout[key], pct = d.registered ? Math.round((n / d.registered) * 100) : 0;
    col.querySelector('.turn i').style.width = pct + '%';
    col.querySelector('.tl').textContent = `${n} of ${d.registered} players voted`;
    col.querySelector('.tp').textContent = pct + '%';
    col.querySelector('.closedtag').hidden = d.settings.open[key];

    const rows = col.querySelector('.rows');
    const sealed = !d.tallies;
    col.querySelector('.sealed').hidden = !sealed;
    rows.hidden = sealed;
    if (sealed) continue;

    const t = d.tallies[key] || {};
    const items = d.items.filter((i) => i.category === key)
      .map((i) => ({ ...i, v: t[i.id] || 0 }))
      .sort((a, b) => b.v - a.v || a.name.localeCompare(b.name));
    checkLead(key, c, items);
    const top = items.slice(0, ROWS);
    const max = Math.max(1, ...top.map((i) => i.v));
    rows.style.height = top.length * ROW_H + 'px';
    const keep = new Set(top.map((i) => i.id));
    rows.querySelectorAll('.row').forEach((el) => { if (!keep.has(el.dataset.id)) el.remove(); });
    top.forEach((it, idx) => {
      let el = rows.querySelector(`.row[data-id="${CSS.escape(it.id)}"]`);
      if (!el) {
        el = document.createElement('div');
        el.className = 'row'; el.dataset.id = it.id;
        el.innerHTML = `<div class="rank"></div>${thumb(it, c)}
          <div class="info"><div class="n">${esc(it.name)}</div><div class="b">${esc(it.by)}</div><div class="meter"><i></i></div></div><div class="votes">0</div>`;
        el.style.transform = `translateY(${top.length * ROW_H}px)`; el.style.opacity = '0';
        rows.appendChild(el);
        el.getBoundingClientRect();
      }
      el.className = 'row' + (it.v > 0 && it.v === top[0].v ? ' r0' : '');
      el.style.transform = `translateY(${idx * ROW_H}px)`; el.style.opacity = '1';
      const rank = 1 + items.filter((o) => o.v > it.v).length;
      el.querySelector('.rank').textContent = it.v > 0 ? ['🥇', '🥈', '🥉'][rank - 1] || rank : '–';
      el.querySelector('.meter i').style.width = (it.v / max) * 100 + '%';
      const vEl = el.querySelector('.votes');
      if (vEl.textContent !== String(it.v)) {
        if (prev) { vEl.classList.remove('bump'); void vEl.offsetWidth; vEl.classList.add('bump'); }
        vEl.textContent = it.v;
      }
    });
  }

  const ago = (ms) => { const s = Math.max(0, Math.round((d.now - ms) / 1000)); return s < 60 ? `${s}s ago` : `${Math.round(s / 60)}m ago`; };
  const quips = ['Someone just threw a ballot', 'A huck just landed', 'Another vote is in', 'Clean catch, vote counted'];
  $('#ticker').innerHTML = '<span class="lab">PLAY-BY-PLAY</span>' + (d.activity.length
    ? d.activity.slice(0, 6).map((a, i) => `<span>${esc(d.categories[a.c].emoji)} ${quips[(a.t + i) % quips.length]} in <b>${esc(d.categories[a.c].title)}</b> · ${ago(a.t)}</span>`).join('')
    : '<span>Waiting for the pull…</span>');
}

// ---------- Lead changes ----------
function checkLead(key, c, items) {
  const top = items[0]?.v || 0;
  const lead = top ? items.filter((i) => i.v === top) : [];
  const sig = lead.map((i) => i.id).sort().join(',');
  const before = leaders[key];
  leaders[key] = sig;
  if (before === undefined || !sig || sig === before) return;
  if (lead.length === 1) {
    const lines = ['🔥 HUCK!', '💥 LAYOUT!', '🚀 BREAK MARK!', '🎯 DIME!'];
    banner(`${lines[Math.floor(Math.random() * lines.length)]} <b>${esc(label(lead[0]))}</b> takes the lead in ${esc(c.emoji)} ${esc(c.title)}!`, c.color);
  } else {
    banner(`⚖️ DEAD HEAT in ${esc(c.emoji)} ${esc(c.title)}! ${lead.slice(0, 3).map((i) => `<b>${esc(label(i))}</b>`).join(' · ')}${lead.length > 3 ? ` +${lead.length - 3}` : ''} tied at the top`, c.color);
  }
}

// Self-passes and bribe attempts get a banner. Dropped if the queue is already long,
// so a bribe spree can't hold up lead changes for minutes.
function showGag(g) {
  if (bannerQueue.length > 3) return;
  const who = g.n ? `<b>${esc(g.n)}</b>` : 'Someone';
  if (g.k === 'selfpass') {
    const c = prev?.categories?.[g.c];
    banner(`🪞 SELF-PASS! ${who} just voted for their own <b>${esc(g.x)}</b>. Illegal in ultimate, legal at Christmas… but we all saw it.`, c?.color || '#9b5de5');
    const first = g.n ? g.n.split(' ')[0] : 'Someone';
    say(pick([
      [['security', `${first} voted for their own dish. 🕶️ I saw it.`], ['pres', "It's allowed."], ['security', "I know. I'm still writing it down."]],
      [['checkin', `${first} just voted for… ${first}. 📋`], ['rudolph', 'Bold. Respect. 🦌']],
    ]), true);
  } else if (g.k === 'bribe') {
    banner(g.v
      ? `${head('pres', 'talk')} 🫡 PRESIDENTIAL VETO! ${who} tried to bribe their way to the top with ${esc(g.x)}. <b>President Kero said no.</b>`
      : `🍪 BRIBERY ALERT! ${who} just tried to bribe the Commissioner with ${esc(g.x)}. <b>DENIED.</b>`, g.v ? '#3a86ff' : '#f4a261');
    whistle();
    const first = g.n ? g.n.split(' ')[0] : 'Someone';
    say(g.v
      ? [['pres', `I personally vetoed ${first}'s bribe. 🫡`], ['security', 'Should I escort them out?'], ['pres', 'No. Give them a plate. We include everyone here.']]
      : pick([
        [['rudolph', `Wait, ${first} offered ${g.x}?`], ['checkin', 'Denied, Mark.'], ['rudolph', '…I was going to say we should counter-offer. 🦌']],
        [['security', `${first} just tried to bribe the Commissioner. 🕶️`], ['checkin', 'Adding it to the list. 📋']],
      ]), true);
  }
}

const bannerQueue = [];

// ---------- The organizers drop in now and then ----------
// ---------- Crew commentary booth ----------
// Kero, Marina, Mark and Thomas sit in the corner of the board, react to what
// happens, and banter with each other when it's quiet.
const SEATS = ['pres', 'checkin', 'rudolph', 'security'];
const SHORT = { pres: 'Kero', checkin: 'Marina', rudolph: 'Mark', security: 'Thomas' };
$('#boothSeats').innerHTML = SEATS.map((k) => `<div class="seat" data-k="${k}">${head(k, '', k === 'security' ? shades : '')}<span>${SHORT[k]}</span></div>`).join('');

// Quiet-time chatter. Each entry is a little conversation.
const BANTER = [
  [['pres', 'Thomas, status report?'], ['security', 'All quiet. Too quiet. 🕶️'], ['rudolph', "That's because everyone's eating."]],
  [['rudolph', 'Does anyone else think MY sweater should be in the running?'], ['checkin', "Mark, you can't nominate yourself."], ['security', 'He tried. Twice. I have it on camera. 🕶️']],
  [['checkin', "I've checked in {n} ballots tonight. 📋"], ['pres', 'Outstanding work. 🫡 Executive medal incoming.'], ['checkin', 'Can the medal be baklava?']],
  [['pres', 'Reminder: nobody eats alone tonight. Executive order. 🫡'], ['rudolph', 'Does that include the dessert table?'], ['pres', 'ESPECIALLY the dessert table.']],
  [['security', 'Someone tried to vote from an incognito tab earlier.'], ['checkin', "Did they think we wouldn't notice?"], ['security', 'They always think that. 🕶️']],
  [['rudolph', 'My antlers are picking up something…'], ['checkin', 'Wi-Fi?'], ['rudolph', '…unvoted dessert. 🦌']],
  [['checkin', 'Mark, the antlers are blocking the TV.'], ['rudolph', 'Marina. The antlers ARE the TV. 🦌']],
  [['pres', 'Scan the QR code, people! Democracy needs you. 🫡'], ['checkin', 'And I need you to spell your name right. 📋']],
  [['security', "I've been watching the baklava for an hour."], ['pres', 'Has anyone touched it?'], ['security', 'Mark. Four times. 🕶️'], ['rudolph', "That's slander. It was three."]],
  [['rudolph', 'Kero, can I get a presidential pardon for my sweater?'], ['pres', 'Request denied. 🫡 The sweater must face the people.']],
  [['checkin', "Fun fact: I know everyone's full name tonight."], ['security', 'Fun fact: I know where everyone is standing. 🕶️'], ['rudolph', 'Fun fact: I know where the cookies are.'], ['pres', "…That's the most useful one."]],
  [['pres', '📜 Executive Order #12: the last slice of baklava belongs to the people.'], ['security', "I'll be enforcing that personally. 🕶️"]],
  [['pres', "📜 Executive Order #23: if someone's standing alone, go say hi."], ['checkin', "I'll be checking. I have a list. 📋"]],
  [['rudolph', 'Rate my sweater out of ten, Thomas.'], ['security', 'Classified.'], ['rudolph', "That's not a number."], ['security', "Neither is your sweater's score. 🕶️"]],
];
// Only when the results are sealed.
const SEALED_BANTER = [
  [['pres', "So… who's winning?"], ['security', 'Classified. 🕶️'], ['pres', "I'm the President."], ['security', 'Still classified.']],
  [['rudolph', 'Can I just peek at the sweater votes?'], ['security', 'The results are sealed, Mark.'], ['rudolph', 'With what?'], ['security', 'With me. 🕶️']],
];
// When ballots come in, the crew member who presents that category reacts.
const HOST_OF = { main: 'pres', dessert: 'checkin', sweater: 'rudolph' };
const BALLOT_LINES = {
  pres: ['Another vote for The Huddle Feast! 🫡 Democracy is delicious.', 'The people have spoken. With their mouths full. 🫡', 'A ballot for {cat}! Every vote counts. I counted it. 🫡'],
  checkin: ['New {cat} ballot, checked in! 📋', "Another dessert vote. I'm keeping a list. 📋", 'Ballot received. Name verified. Sugar levels: high. 📋'],
  rudolph: ['A sweater vote! 🦌 The tension is unbearable.', "Someone voted for a sweater that isn't mine. Interesting. 🦌", 'Another {cat} ballot. My antlers are tingling. 🦌'],
  security: ['Ballot in for {cat}. Verified. 🕶️', 'Another vote. Clean. I checked. 🕶️'],
};
const FOUL_LINES = [
  [['security', 'Told you. I see everything. 🕶️'], ['checkin', 'And I have the list to prove it. 📋']],
  [['pres', 'Thomas, was that…'], ['security', 'Yes. 🕶️'], ['pres', 'On my watch?!']],
  [['checkin', "That phone was already checked in! I KNEW it. 📋"], ['security', 'Good catch. 🕶️']],
  [['rudolph', 'Somebody call a foul!'], ['security', 'Already did. 🕶️']],
];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const fill = (t, extra = {}) => t
  .replace('{n}', Object.values(prev?.turnout || {}).reduce((a, b) => a + b, 0))
  .replace('{cat}', extra.cat || 'this one').replace('{who}', extra.who || 'Someone');

const boothQ = [];
let boothBusy = false, lastTalk = Date.now(), lastBallotTalk = 0;
const thanked = {};
function say(convo, urgent = false, room = 2) {
  if (urgent) boothQ.unshift(convo);
  else if (boothQ.length < room) boothQ.push(convo);
  if (!boothBusy) nextTalk();
}
function setSpeaker(k) {
  document.querySelectorAll('#boothSeats .seat').forEach((s, i) => {
    const on = s.dataset.k === k;
    s.classList.toggle('on', on);
    // Everyone else turns to look at whoever is talking.
    const me = SEATS.indexOf(k);
    // A comment from the crowd: everyone turns toward the speech bubble.
    s.style.setProperty('--look', k === 'fan' ? '10deg' : !k || on ? '0deg' : (i < me ? '12deg' : '-12deg'));
    s.querySelector('.chead').className = `chead ${on ? 'talk' : ''}`;
  });
}
function nextTalk() {
  const convo = boothQ.shift();
  if (!convo) {
    boothBusy = false;
    setSpeaker(null);
    $('#boothSay').innerHTML = '<span class="booth-lab">📺 Crew commentary booth</span>';
    return;
  }
  boothBusy = true;
  let i = 0;
  const step = () => {
    if (i >= convo.length) return setTimeout(nextTalk, 1800);
    const [k, text, fan] = convo[i++];
    setSpeaker(k);
    const el = $('#boothSay');
    el.innerHTML = k === 'fan'
      ? `<div class="line fan">${miniJersey(fan)}<div><b>${esc(fan)} · from the crowd</b>${esc(text)}</div></div>`
      : `<div class="line" style="--c:${CAST[k].color}"><b>${esc(SHORT[k])}</b>${esc(text)}</div>`;
    lastTalk = Date.now();
    setTimeout(step, Math.min(7500, 2800 + text.length * 50));
  };
  step();
}
// Comments players send from their phones, with a crew reply now and then.
function boothComment(c) {
  const first = c.n.split(' ')[0];
  const convo = [['fan', c.x, c.n]];
  if (Math.random() < 0.35) convo.push(pick([
    ['pres', `The President has read your comment, ${first}. 🫡 It is now law.`],
    ['checkin', `Noted, ${first}. Adding that to the list. 📋`],
    ['rudolph', `${first} gets it. 🦌`],
    ['security', `Comment verified. ${first} may continue. 🕶️`],
    ['rudolph', `Strong words, ${first}. My antlers agree.`],
    ['checkin', `Thank you, ${first}! 📋 Checked in AND heard.`],
  ]));
  say(convo, false, 8);
}
// Hooks called from the poll loop and the event handlers.
function boothBallots(d) {
  if (!prev || Date.now() - lastBallotTalk < 15000 || boothQ.length) return;
  const cat = Object.keys(d.turnout).find((c) => d.turnout[c] > (prev.turnout[c] || 0));
  if (!cat) return;
  lastBallotTalk = Date.now();
  const k = HOST_OF[cat] || 'security';
  say([[k, fill(pick(BALLOT_LINES[k]), { cat: d.categories[cat]?.title })]]);
}
function boothReact(list) {
  list.forEach((r) => {
    const k = castKey(r.e);
    if (!k || !r.n || Date.now() - (thanked[k] || 0) < 20000) return;
    thanked[k] = Date.now();
    const first = r.n.split(' ')[0];
    say([[k, pick({
      pres: [`Thank you, ${first}. 🫡 Your support has been noted in the presidential record.`, `${first} just saluted me. 🫡 Ambassador position available.`],
      checkin: [`Aww, ${first}! 📋 You're my favourite name on the list. Don't tell the others.`, `${first} sent love from the crowd! Checked in AND appreciated. 📋`],
      rudolph: [`${first} approves of the antlers! 🦌 Finally, someone with taste.`, `Shout-out to ${first}. 🦌 You may touch the antlers. Once.`],
      security: [`${first} is watching me watch them. 🕶️ Respect.`, `I see you, ${first}. 🕶️ I always see you.`],
    }[k])]]);
  });
}
setInterval(() => {
  if (boothBusy || prev?.ceremony || $('#flash').classList.contains('show')) return;
  if (Date.now() - lastTalk < 20000) return;
  const pool = prev?.settings?.sealed ? [...BANTER, ...SEALED_BANTER] : BANTER;
  say(pick(pool).map(([k, t]) => [k, fill(t)]));
}, 3000);
function banner(html, color) {
  bannerQueue.push({ html, color });
  if (bannerQueue.length === 1) nextBanner();
}
function nextBanner() {
  const b = bannerQueue[0];
  if (!b) return;
  const el = $('#banner');
  el.innerHTML = b.html; el.style.setProperty('--c', b.color);
  el.classList.add('show');
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => { bannerQueue.shift(); nextBanner(); }, 450); }, 3800);
}

// ---------- Referee calls ----------
// Full names, on purpose. {real} owns the phone, {fake} is who they tried to be.
const TV_FOULS = [
  '{real} just tried to vote as {fake}. The Commissioner has drawn his sword. ⚔️',
  'BREAKING: {real} attempts jersey swap with {fake}. Refs deeply unimpressed.',
  'Caught on camera: {real}, cosplaying as {fake}. Bold. Wrong, but bold.',
  '{real} tried to sneak a ballot in as {fake}. Spirit of the Game is filing a complaint.',
  'Et tu, {real}? Pretending to be {fake} at a Christmas party?! 🗡️',
  '{real} → {fake}? Nice fake, but the Centurion saw the whole thing.',
];
const TV_INCOG = [
  '{fake} went undercover in a private tab… on a phone that looks a LOT like {real}\'s. 🕶️',
  'Sunglasses at night? {fake} went incognito on what looks like {real}\'s phone.',
];
const fillCall = (t, c) => t.replaceAll('{real}', c.real).replaceAll('{fake}', c.fake);

// Room-sized "caught" cutscene. Points are in the cropped guard photo (see styles.css).
const TV_SHOTS = {
  wide:  ['50%', '50%', 1],
  torso: ['48.8%', '62%', 1.9],
  face:  ['47%', '38%', 2.8],
  eyes:  ['47.4%', '34.5%', 5.2],
  sword: ['50.5%', '80.5%', 2.6], // y + 50/s must stay <= 100 or the baked-in text shows
};
let flashTimers = [];
function flashFoul(c) {
  const f = $('#flash'), frame = $('#tvFrame'), cam = $('#tvCam'), cap = $('#tvCap');
  flashTimers.forEach(clearTimeout); flashTimers = [];
  const incog = c?.kind === 'incognito';
  const shot = (k) => { const [x, y, s] = TV_SHOTS[k]; cam.style.setProperty('--x', x); cam.style.setProperty('--y', y); cam.style.setProperty('--s', s); };
  const say = (html) => { cap.innerHTML = html; cap.classList.remove('pop'); void cap.offsetWidth; cap.classList.add('pop'); };
  const real = c?.real ? `<span class="who">${esc(c.real)}</span>` : 'Someone';
  const fake = c?.fake ? `<span class="who">${esc(c.fake)}</span>` : 'somebody else';

  $('#flashCall').textContent = `${incog ? '🕶️' : '🚩'} ${c?.call || 'FOUL!'}`;
  $('#flashText').textContent = c?.real
    ? fillCall((incog ? TV_INCOG : TV_FOULS)[(c.t || 0) % (incog ? TV_INCOG : TV_FOULS).length], c)
    : (incog ? 'Someone went incognito. The refs are reviewing the tape.' : 'Someone tried to vote as somebody else. The Commissioner is sharpening his sword.');
  cap.textContent = '';
  shot('wide'); cam.classList.remove('tremble');
  f.className = 'foulflash caught'; frame.className = 'caught-frame'; void f.offsetWidth;
  f.classList.add('show', 'siren-on');

  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const at = (ms, fn) => flashTimers.push(setTimeout(fn, reduced ? 0 : ms));
  at(0,    () => { whistle(); frame.classList.add('in'); });
  at(450,  () => { f.classList.add('called'); tvSfx.thud(); });
  at(1500, () => { f.classList.remove('siren-on'); shot('torso'); tvSfx.dun(220, .3); say(`${real}…`); });
  at(2150, () => { shot('face'); tvSfx.dun(207.7, .3); say(incog ? `…went undercover<br>as ${fake}?` : `…tried to vote as<br>${fake}?!`); });
  at(2800, () => { shot('eyes'); cam.classList.add('tremble'); tvSfx.dun(174.6, 1.2, true); });
  at(4100, () => { cam.classList.remove('tremble'); shot('sword'); f.classList.add('shing'); tvSfx.shing(); say('⚔️ SHIIING ⚔️'); });
  at(5200, () => { shot('wide'); f.classList.add('told'); say(''); });
  at(reduced ? 6000 : 10500, () => f.classList.add('leaving'));
  at(reduced ? 6500 : 11000, () => { f.className = 'foulflash caught'; frame.className = 'caught-frame'; });
}

// Cutscene sounds, only when the TV's sound is switched on.
function tvTone(type, f0, f1, dur, vol, delay = 0) {
  const t = audio.currentTime + delay, o = audio.createOscillator(), g = audio.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(audio.destination); o.start(t); o.stop(t + dur + 0.05);
  return o;
}
const tvSfx = {
  thud() { if (!audio) return; tvTone('sine', 140, 38, 0.4, 0.7); hit(audio.currentTime, 0.5, 0.15, 200); },
  dun(f, dur, vib) {
    if (!audio) return;
    [1, 1.5, 2].forEach((m, i) => {
      const o = tvTone('sawtooth', f * m, f * m * (vib ? 0.97 : 1), dur, [0.14, 0.06, 0.05][i]);
      if (vib) { const l = audio.createOscillator(), lg = audio.createGain(); l.frequency.value = 6; lg.gain.value = 4; l.connect(lg).connect(o.frequency); l.start(); l.stop(audio.currentTime + dur); }
    });
  },
  shing() {
    if (!audio) return;
    const t = audio.currentTime, s = noise(0.2), hp = audio.createBiquadFilter(), g = audio.createGain();
    hp.type = 'highpass'; hp.frequency.value = 3000; g.gain.setValueAtTime(0.4, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    s.connect(hp).connect(g).connect(audio.destination); s.start(t);
    tvTone('sine', 2200, 6200, 0.25, 0.09);
    [3150, 4720, 6930].forEach((fq, i) => tvTone('sine', fq, fq, 1.3 - i * 0.2, 0.06, 0.05));
  },
};

// ---------- Hype reactions ----------
function floatReactions(list) {
  list.slice(-30).forEach((r, i) => setTimeout(() => {
    const el = document.createElement('div');
    const k = castKey(r.e);
    el.className = k ? 'rx rx-face' : 'rx';
    el.innerHTML = k
      ? `${head(k, '', k === 'security' ? shades : '')}<span class="rx-tag" style="--c:${CAST[k].color}">${esc(CAST[k].hype)}</span><span class="rx-n">${esc(r.n || '')}</span>`
      : `<span class="rx-e">${esc(r.e)}</span><span class="rx-n">${esc(r.n || '')}</span>`;
    el.style.left = 4 + Math.random() * 88 + 'vw';
    el.style.setProperty('--sway', (Math.random() - 0.5) * 120 + 'px');
    el.style.animationDuration = 3.5 + Math.random() * 1.5 + 's';
    $('#reactions').appendChild(el);
    setTimeout(() => el.remove(), 5200);
  }, i * (POLL / Math.max(1, Math.min(list.length, 30)))));
}

// ---------- Reveal ceremony ----------
// Each category is presented by one of the crew, who reacts to every place revealed.
const PRESENTERS = {
  main: { k: 'pres', intro: 'By order of President Kero…', say: {
    3: 'A respectable bronze. 🫡 Everyone eats tonight.',
    2: 'So close! The President salutes you. 🫡',
    1: "By executive order, this is the people's champion! 🫡🏆" } },
  dessert: { k: 'checkin', intro: 'Marina checked in every dessert. Now she checks out the winners…', say: {
    3: 'Checked in at third! 📋',
    2: 'Second place: checked, confirmed, delicious. 📋',
    1: 'And the sweetest thing on my list tonight is… ✨📋' } },
  sweater: { k: 'rudolph', intro: 'Presented by Mark, in antlers. No conflict of interest. Probably…', say: {
    3: 'Bronze. My antlers approve. 🦌',
    2: 'Silver. Almost as good as mine. 🦌',
    1: "Fine. FINE. It's uglier than mine. Congratulations. 🦌👑" } },
  _: { k: 'security', intro: 'Thomas has secured these results. They were never in danger. Mostly…', say: {
    3: 'Third place. Verified. 🕶️',
    2: 'Second place. No tampering detected. 🕶️',
    1: 'The winner. I checked twice. 🕶️🏆' } },
};
// Who hands out each superlative.
const AWARD_HOST = { corrupt: 'pres', spirit: 'security', sneaky: 'security', selfpass: 'security', fastest: 'checkin', stalled: 'checkin' };
const castHead = (k, cls = 'talk') => head(k, cls, k === 'security' ? shades : '');

let cerKey = null, cerStep = -1;
function renderCeremony(d) {
  const c = d.ceremony;
  const box = $('#cer');
  if (!c) { box.hidden = true; cerKey = null; cerStep = -1; return; }
  const key = `${c.cat}:${c.kind}`;
  if (key === cerKey && c.step === cerStep) return;
  const advanced = key === cerKey && c.step > cerStep;
  cerKey = key; cerStep = c.step;
  box.hidden = false;
  if (c.kind === 'awards') renderAwards(c, advanced);
  else renderPodium(c, advanced);
}

function renderPodium(c, advanced) {
  const cat = c.category;
  const max = c.maxStep;
  const order = max === 3 ? [2, 1, 3] : max === 2 ? [2, 1] : [1];
  const byPlace = Object.fromEntries(c.places.map((p) => [p.place, p]));
  const newest = c.step > 0 ? max - c.step + 1 : null; // place revealed by this step
  const placeName = { 1: '1st', 2: '2nd', 3: '3rd' };
  const medal = { 1: '🥇', 2: '🥈', 3: '🥉' };

  const slots = order.map((place) => {
    const p = byPlace[place];
    const hidden = !p;
    const pending = advanced && place === newest;
    const content = p ? `
      <div class="pod-items">${p.items.map((i) => `<div class="pod-item">${thumb(i, cat, 'pod-ph')}<div class="pod-n">${esc(i.name)}</div>${i.by ? `<div class="pod-b">${esc(i.by)}</div>` : ''}</div>`).join('')}</div>
      <div class="pod-votes">${p.votes} vote${p.votes === 1 ? '' : 's'}${p.items.length > 1 ? ' · TIE!' : ''}</div>` : '';
    return `<div class="pod p${place} ${hidden ? 'hidden' : ''} ${pending ? 'pending' : ''}">
      <div class="pod-card">${hidden ? '<div class="pod-q">?</div>' : content}<div class="pod-drum">🥁</div></div>
      <div class="pod-block"><span>${medal[place]}</span>${placeName[place]}</div></div>`;
  }).join('');

  const intro = c.step === 0;
  const host = PRESENTERS[c.cat] || PRESENTERS._;
  const said = c.step > 0 ? host.say[newest] : '';
  $('#cerInner').innerHTML = `
    <div class="cer-kicker">${esc(cat.emoji)} The Golden Disc for</div>
    <h1 class="cer-title" style="--c:${esc(cat.color)}">${esc(cat.title)}</h1>
    <div class="cer-sub">${esc(cat.sub)}</div>
    ${intro ? `<div class="cer-intro"><div class="cer-disc"></div><p class="cer-pres">${castHead(host.k)}<span>${esc(host.intro)}</span></p><p>…the nominees have been tallied.<br>${({ 1: 'Only the champion', 2: 'The top 2', 3: 'The top 3' })[c.limit] || `The top ${c.limit || 3}`} take the podium.</p></div>` : `<div class="podium">${slots}</div>`}
    ${said ? `<div class="cer-host ${advanced ? 'wait' : ''}">${castHead(host.k, newest === 1 ? 'boing' : 'talk')}<div class="bubble">${esc(said)}</div></div>` : ''}`;

  // The presenter says their line, then gets out of the way of the podium.
  clearTimeout(renderPodium.hostT);
  renderPodium.hostT = setTimeout(() => $('#cerInner .cer-host')?.classList.add('wait'), advanced ? 8300 : 6000);
  if (advanced) {
    drumroll(2.2);
    setTimeout(() => {
      const el = $('#cerInner .pod.pending');
      if (el) el.classList.remove('pending');
      $('#cerInner .cer-host')?.classList.remove('wait');
      crash();
      if (newest === 1) { confetti(260); setTimeout(() => confetti(160), 700); }
    }, 2300);
  }
}

function renderAwards(c, advanced) {
  const cards = c.awards.map((a, i) => `
    <div class="aw ${advanced && i === c.awards.length - 1 ? 'pending' : ''}">
      <div class="aw-e">${esc(a.emoji)}</div><div class="aw-host">${castHead(AWARD_HOST[a.key] || 'rudolph', '')}</div><div class="aw-t">${esc(a.title)}</div>
      <div class="aw-w">${a.winners.map(esc).join(' · ')}</div>
      <div class="aw-b">${esc(a.blurb)}</div><div class="aw-d">${esc(a.detail || '')}</div>
      <div class="pod-drum">🥁</div></div>`).join('');
  $('#cerInner').innerHTML = `
    <div class="cer-kicker">🏅 End-of-night</div>
    <h1 class="cer-title" style="--c:#ffc94a">Superlatives</h1>
    <div class="cer-sub">${c.step === 0 ? 'Nobody voted for these. You earned them anyway.' : `${c.step} of ${c.maxStep}`}</div>
    ${c.step === 0 ? '<div class="cer-intro"><div class="cer-disc"></div></div>' : `<div class="awards">${cards}</div>`}`;
  if (advanced) {
    drumroll(1.6);
    setTimeout(() => {
      $('#cerInner .aw.pending')?.classList.remove('pending');
      crash();
      if (c.step === c.maxStep) confetti(200);
    }, 1700);
  }
}

tick();
setInterval(tick, POLL);
document.addEventListener('visibilitychange', tick);
