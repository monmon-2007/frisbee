import { $, esc, api, toast } from '/shared.js';

let key = sessionStorage.getItem('gd_admin') || '';
let live = null, admin = null, cat = null;

const call = (path, opts = {}) => api(path, { ...opts, headers: { 'x-admin-key': key } });
const act = async (action, extra = {}) => {
  const r = await call('admin', { body: { action, ...extra } });
  if (!r.ok) toast(r.data.error || 'Failed');
  await refresh();
  return r;
};
const show = (id) => document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
const time = (t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

$('#loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  key = $('#pw').value;
  const r = await call('admin');
  if (!r.ok) { $('#loginErr').textContent = r.data.error; return; }
  sessionStorage.setItem('gd_admin', key);
  show('s-main'); refresh();
});
$('#logout').onclick = () => { sessionStorage.removeItem('gd_admin'); key = ''; show('s-login'); };

async function refresh() {
  const [l, a] = await Promise.all([call('live'), call('admin')]);
  if (a.status === 401) return show('s-login');
  live = l.data; admin = a.data;
  if (!live.categories[cat]) cat = Object.keys(live.categories)[0];
  render();
}

function render() {
  const C = live.categories;
  $('#storageWarn').innerHTML = admin.storage === 'memory'
    ? `<div class="warn">⚠️ No database connected: votes are only kept in memory. That's fine for local testing, but on Vercel add <b>Upstash Redis</b> under Storage before the party.</div>` : '';

  // ---- Ceremony ----
  const sel = $('#cerCat');
  const keep = sel.value;
  sel.innerHTML = Object.entries(C).map(([k, c]) => `<option value="${esc(k)}">${esc(c.emoji)} ${esc(c.title)} (${live.turnout[k]} ballots)</option>`).join('')
    + '<option value="__awards">🏅 Superlatives (end of night)</option>';
  if (keep && [...sel.options].some((o) => o.value === keep)) sel.value = keep;
  const cer = live.ceremony;
  if (cer) {
    const what = cer.kind === 'awards' ? '🏅 Superlatives' : `${cer.category.emoji} ${cer.category.title}`;
    const next = cer.kind === 'awards' ? 'next superlative' : ({ 3: '3rd place', 2: '2nd place', 1: 'the WINNER' })[cer.maxStep - cer.step];
    $('#cerStatus').innerHTML = `On the TV: <b>${esc(what)}</b> · ${cer.step} of ${cer.maxStep} revealed${cer.step < cer.maxStep ? ` · Next reveals <b>${esc(next || '')}</b>` : ' · all revealed 🎉'}`;
  } else {
    $('#cerStatus').textContent = 'No ceremony running. The TV shows the live scoreboard.';
  }
  $('#cerNext').disabled = !cer || cer.step >= cer.maxStep;
  $('#cerPrev').disabled = !cer || cer.step === 0;
  $('#cerEnd').disabled = !cer;

  // ---- Toggles ----
  $('#toggles').innerHTML = Object.entries(C).map(([k, c]) => `
    <label class="tg"><span>${esc(c.emoji)} <b>${esc(c.sub)}</b><br><small>${live.settings.open[k] ? 'Voting open' : 'Closed'} · ${live.turnout[k]} ballots</small></span>
    <span class="sw"><input type="checkbox" data-open="${esc(k)}" ${live.settings.open[k] ? 'checked' : ''}><span></span></span></label>`).join('') + `
    <label class="tg"><span>📺 <b>Show results on scoreboard</b><br><small>${live.settings.sealed ? 'Sealed: turn on to reveal (confetti!)' : 'Live results visible'}</small></span>
    <span class="sw"><input type="checkbox" id="reveal" ${live.settings.sealed ? '' : 'checked'}><span></span></span></label>
    <label class="tg"><span>🚩 <b>Name & shame fouls on TV</b><br><small>${live.settings.nameFouls ? '"Mina tried to vote as Mark!"' : 'TV just says "FOUL!"'}</small></span>
    <span class="sw"><input type="checkbox" id="nameFouls" ${live.settings.nameFouls ? 'checked' : ''}><span></span></span></label>
    <label class="tg"><span>🎙️ <b>Live comments on TV</b><br><small>${live.settings.comments ? 'Players can post to the commentary booth' : 'Comment box is closed'}</small></span>
    <span class="sw"><input type="checkbox" id="commentsOn" ${live.settings.comments ? 'checked' : ''}><span></span></span></label>`;
  document.querySelectorAll('[data-open]').forEach((el) => { el.onchange = () => act('setOpen', { category: el.dataset.open, open: el.checked }); });
  $('#reveal').onchange = (e) => act('setSealed', { sealed: !e.target.checked });
  $('#nameFouls').onchange = (e) => act('setNameFouls', { on: e.target.checked });
  $('#commentsOn').onchange = (e) => act('setComments', { on: e.target.checked });

  // ---- Live comments ----
  const cm = admin.comments || [];
  $('#commentN').textContent = cm.length;
  $('#comments').innerHTML = cm.length ? cm.map((c) => `
    <div class="li ${c.muted ? 'muted' : ''}"><div class="grow"><b>${esc(c.n)}</b> ${time(c.t)}<br>${esc(c.x)}</div>
    <button class="btn small ghost" data-mute="${esc(c.u)}" data-on="${c.muted ? '' : '1'}">${c.muted ? 'Unmute' : '🔇 Mute'}</button></div>`).join('')
    : '<p class="empty">No comments yet. 🎙️</p>';
  document.querySelectorAll('[data-mute]').forEach((b) => { b.onclick = () => act('muteCommenter', { uid: b.dataset.mute, on: !!b.dataset.on }); });

  // ---- Categories ----
  $('#catList').innerHTML = Object.entries(C).map(([k, c]) => `
    <div class="li"><div class="th">${esc(c.emoji)}</div><div class="grow"><b>${esc(c.title)}</b><br><small>${esc(c.sub)}${c.wildcard ? ' · wildcard' : ''} · ${live.items.filter((i) => i.category === k).length} entries</small></div>
    <button class="btn small ghost" data-delcat="${esc(k)}">Delete</button></div>`).join('');
  document.querySelectorAll('[data-delcat]').forEach((b) => {
    b.onclick = () => confirm(`Delete "${C[b.dataset.delcat].title}" with all its entries and votes?`) && act('deleteCategory', { category: b.dataset.delcat });
  });

  // ---- Entries ----
  $('#catbar').innerHTML = Object.entries(C).map(([k, c]) => {
    const n = live.items.filter((i) => i.category === k).length;
    return `<button class="btn small ghost ${k === cat ? 'on' : ''}" data-cat="${esc(k)}">${esc(c.emoji)} ${esc(c.sub)} (${n})</button>`;
  }).join('');
  document.querySelectorAll('[data-cat]').forEach((b) => { b.onclick = () => { cat = b.dataset.cat; render(); }; });
  // Sweater entries are just a name and a photo: no "By" field.
  $('#aByField').hidden = cat === 'sweater';
  $('#aName').placeholder = cat === 'sweater' ? 'Mark Awad' : 'Reindeer Monstrosity';
  const t = live.tallies?.[cat] || {};
  const items = live.items.filter((i) => i.category === cat);
  $('#items').innerHTML = items.length ? items.map((i) => `
    <div class="li"><div class="th" style="${i.image ? `background-image:url('${esc(i.image)}')` : ''}">${i.image ? '' : esc(C[cat].emoji)}</div>
    <div class="grow"><input value="${esc(i.name)}" data-edit="name" data-id="${esc(i.id)}" aria-label="Entry name"><input value="${esc(i.by)}" data-edit="by" data-id="${esc(i.id)}" aria-label="By" placeholder="by…"></div>
    <b>${t[i.id] || 0} 🗳️</b><button class="btn small ghost" data-del="${esc(i.id)}">Delete</button></div>`).join('') : '<p class="empty">No entries in this category yet.</p>';
  document.querySelectorAll('[data-edit]').forEach((inp) => { inp.onchange = () => act('updateItem', { id: inp.dataset.id, [inp.dataset.edit]: inp.value }).then(() => toast('Saved')); });
  document.querySelectorAll('[data-del]').forEach((b) => { b.onclick = () => confirm('Delete this entry? Its votes will stop counting.') && act('deleteItem', { id: b.dataset.del }); });

  // ---- Referee's desk ----
  $('#foulN').textContent = admin.fouls.length;
  $('#fouls').innerHTML = admin.fouls.length ? admin.fouls.map((f, i) => `
    <div class="li foulrow"><div class="grow"><b>${esc(f.call)}</b> ${time(f.t)} · phone of <b>${esc(f.real)}</b> tried to vote as <b>${esc(f.fake)}</b><br>
    <small>code ${esc(f.ids[0].slice(0, 6).toUpperCase())} · ${esc(f.ua.slice(0, 90))}</small></div>
    <button class="btn small ghost" data-pardon="${i}">Pardon</button></div>`).join('') : '<p class="empty">Clean game so far. 😇</p>';
  document.querySelectorAll('[data-pardon]').forEach((b) => {
    b.onclick = async () => {
      const f = admin.fouls[b.dataset.pardon];
      const r = await act('pardon', { ids: f.ids, fakeUid: f.fakeUid });
      if (r.ok) toast(`${f.fake} can now vote from ${f.real.split(' ')[0]}'s phone`);
    };
  });
  const KIND = { challenged: '🕶️ Challenged', pleaded: '🙏 Pleaded innocent', incognito: '🕶️ Incognito' };
  $('#sneakN').textContent = admin.sneaky.length;
  $('#sneaky').innerHTML = admin.sneaky.length ? admin.sneaky.map((s) => `
    <div class="li"><div class="grow"><span class="flag ${s.kind}">${KIND[s.kind] || s.kind}</span> ${time(s.t)} · <b>${esc(s.name)}</b>${s.lookalike ? ` · looked like <b>${esc(s.lookalike)}</b>'s phone` : ''}<br><small>${esc((s.ua || '').slice(0, 90))}</small></div></div>`).join('') : '<p class="empty">No secret agents yet.</p>';
  $('#suspN').textContent = admin.suspects.length;
  $('#suspects').innerHTML = admin.suspects.length ? admin.suspects.map((s) => `<div class="li"><div class="grow">${time(s.t)} · <b>${esc(s.a)}</b> then <b>${esc(s.b)}</b></div></div>`).join('') : '<p class="empty">Nothing to see.</p>';

  // ---- Superlatives preview ----
  $('#predN').textContent = `${admin.predictors} ${admin.predictors === 1 ? 'person has' : 'people have'} made predictions.`;
  $('#awards').innerHTML = admin.awards.length ? admin.awards.map((a) => `<div>${esc(a.emoji)} <b>${esc(a.title)}</b><br>${a.winners.map(esc).join(', ')}<br><small style="color:var(--muted)">${esc(a.detail || '')}</small></div>`).join('') : '<p class="empty">Nothing yet. Superlatives appear once votes come in.</p>';

  // ---- Roster ----
  $('#extraVoters').innerHTML = admin.extraVoters.map((n) => `<div class="li"><div class="grow">${esc(n)}</div><button class="btn small ghost" data-rmv="${esc(n)}">Remove</button></div>`).join('');
  document.querySelectorAll('[data-rmv]').forEach((b) => { b.onclick = () => act('removeVoter', { name: b.dataset.rmv }); });

  // ---- Ballots ----
  const byId = Object.fromEntries(live.items.map((i) => [i.id, i]));
  const label = (ids) => (ids || []).map((id) => esc(byId[id] ? `${byId[id].name}${byId[id].by ? ' (' + byId[id].by + ')' : ''}` : '(deleted)')).join('<br>') || '<small>–</small>';
  const FLAG = { incognito: '<span class="flag">🕶️ incognito</span>', pleaded: '<span class="flag pleaded">🙏 pleaded</span>' };
  $('#ballotN').textContent = admin.ballots.length;
  $('#ballots').innerHTML = `<tr><th>Voter</th>${Object.values(C).map((c) => `<th>${esc(c.emoji)} ${esc(c.sub)}</th>`).join('')}<th>Devices</th><th></th></tr>` +
    admin.ballots.map((b) => `<tr><td>${esc(b.name)} ${FLAG[b.flag] || ''}</td>${Object.keys(C).map((k) => `<td>${label(b.votes[k])}</td>`).join('')}
      <td>${b.devices > 1 ? `<b style="color:var(--gold)">${b.devices}</b>` : b.devices}</td>
      <td><button class="btn small ghost" data-rmb="${esc(b.uid)}" data-name="${esc(b.name)}">Remove</button></td></tr>`).join('');
  document.querySelectorAll('[data-rmb]').forEach((b) => {
    b.onclick = () => confirm(`Throw out ALL of ${b.dataset.name}'s votes? They'll be able to vote again.`) && act('removeBallot', { uid: b.dataset.rmb }).then(() => toast('Ballot removed'));
  });
}

// ---- Ceremony buttons ----
$('#cerStart').onclick = async () => {
  const c = $('#cerCat').value;
  const name = c === '__awards' ? 'the Superlatives' : live.categories[c].title;
  if (c !== '__awards' && live.settings.open[c] && !confirm(`Start the reveal for ${name}? This closes its voting.`)) return;
  const r = await act('ceremonyStart', { category: c });
  if (r.ok) toast('🎬 The TV is in ceremony mode');
};
$('#cerNext').onclick = () => act('ceremonyStep', { delta: 1 });
$('#cerPrev').onclick = () => act('ceremonyStep', { delta: -1 });
$('#cerEnd').onclick = () => act('ceremonyEnd');

// ---- Forms ----
// Resize photos in the browser so uploads stay small (~100 KB).
async function shrink(file, max = 800) {
  const img = await createImageBitmap(file);
  const s = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.72);
}

$('#addForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('#addBtn'); btn.disabled = true;
  try {
    const f = $('#aFile').files[0];
    const r = await act('addItem', { category: cat, name: $('#aName').value, by: cat === 'sweater' ? '' : $('#aBy').value, imageData: f ? await shrink(f) : undefined });
    if (r.ok) { e.target.reset(); toast('Entry added 🎉'); }
  } finally { btn.disabled = false; }
});

$('#catForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const r = await act('addCategory', { emoji: $('#cEmoji').value, title: $('#cTitle').value, sub: $('#cSub').value });
  if (r.ok) { e.target.reset(); cat = r.data.key; render(); toast('Wildcard added. Now add its entries below 👇'); }
});

$('#voterForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const r = await act('addVoter', { name: $('#vName').value });
  if (r.ok) { e.target.reset(); toast('Added to the roster'); }
});

const DANGER = {
  clearVotes: 'Delete EVERY vote and prediction? This cannot be undone.',
  resetDevices: 'Forget which phone belongs to whom, and clear the foul and incognito logs? Everyone can still vote; phones get re-claimed at their next login.',
  clearCategoryItems: () => `Delete ALL entries in "${live.categories[cat].sub}"?`,
  resetItems: "Replace the current entries with last year's list? Votes for removed entries stop counting.",
};
document.querySelectorAll('[data-danger]').forEach((b) => {
  b.onclick = async () => {
    const a = b.dataset.danger;
    const msg = typeof DANGER[a] === 'function' ? DANGER[a]() : DANGER[a];
    if (!confirm(msg)) return;
    const r = await act(a, { category: cat });
    if (r.ok) toast('Done');
  };
});

$('#exportBtn').onclick = () => {
  const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
  const lines = [];
  for (const [k, c] of Object.entries(live.categories)) {
    const t = live.tallies?.[k] || {};
    lines.push(q(c.title + ' · ' + c.sub), ['Rank', 'Entry', 'By', 'Votes'].join(','));
    live.items.filter((i) => i.category === k).map((i) => ({ ...i, v: t[i.id] || 0 })).sort((a, b) => b.v - a.v)
      .forEach((i, n) => lines.push([n + 1, q(i.name), q(i.by), i.v].join(',')));
    lines.push('');
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
  a.download = 'golden-disc-results.csv'; a.click();
};

if (key) { show('s-main'); refresh(); } else show('s-login');
setInterval(() => key && !document.hidden && !document.activeElement?.matches('input, select') && refresh(), 4000);
