// Scoreboard app: state, rendering and voting flow
const KEY = 'mod-tools:scoreboard:v2';
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const f = n => String(Math.round(n * 100) / 100);
const pl = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Video settings (seconds, except top): defaults and allowed range [min, max]
const VDEF = { top: 3, intro: 1.5, step: 2, suspense: 0, hold: 5 };
const VLIM = { top: [1, 20], intro: [0.5, 10], step: [0.5, 15], suspense: [0, 15], hold: [1, 30] };
const clampV = (k, v) => {
  v = parseFloat(v);
  if (isNaN(v)) return VDEF[k];
  v = Math.min(VLIM[k][1], Math.max(VLIM[k][0], v));
  return k === 'top' ? Math.round(v) : Math.round(v * 10) / 10;
};

// judges: twitch ids | parts: {name, votes:{judgeId:score}} | cur: participant being voted | pend: unconfirmed votes
const DEFAULT = { event: '', channel: '', rankBy: 'avg', judges: [], parts: [], cur: null, pend: {}, video: { ...VDEF } };
let S = { ...DEFAULT };
try { Object.assign(S, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}
S.video = { ...VDEF, ...S.video }; // events saved before the timings existed get the defaults
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };
const chat = new TwitchChat();
let ranked = [];

function stats(p) {
  const v = Object.values(p.votes || {});
  const t = v.reduce((a, b) => a + b, 0);
  return { n: v.length, t, avg: v.length ? t / v.length : 0 };
}

// Sort by the chosen metric, tie-break with the other one; equal scores share the same place
function computeRanking() {
  const k = S.rankBy === 'avg' ? 'avg' : 't', k2 = k === 'avg' ? 't' : 'avg';
  const list = S.parts.map(p => ({ p, s: stats(p) })).filter(o => o.s.n);
  list.sort((a, b) => b.s[k] - a.s[k] || b.s[k2] - a.s[k2]);
  list.forEach(o => o.rank = 1 + list.filter(z => z.s[k] > o.s[k] || (z.s[k] === o.s[k] && z.s[k2] > o.s[k2])).length);
  return list;
}

function renderMeta() {
  $('#meta').textContent = `${pl(S.judges.length, 'juez', 'jueces')}, ${pl(S.parts.length, 'participante', 'participantes')}`;
  $('#jCount').textContent = S.judges.length;
  $('#printTitle').textContent = S.event || 'Clasificación';
}

function renderJudges() {
  $('#judges').innerHTML = S.judges.length
    ? S.judges.map(j => `<span class="chip">${esc(j)}<button class="x" data-act="rmj" data-j="${esc(j)}" aria-label="Quitar ${esc(j)}">×</button></span>`).join('')
    : '<p class="note">Aún no hay jueces. Agrega al menos uno.</p>';
}

function renderParts() {
  $('#parts').innerHTML = S.parts.length ? S.parts.map((p, i) => {
    const s = stats(p);
    return `<li class="${S.cur === i ? 'cur' : ''}"><span>${esc(p.name)}</span>
      <small>${s.n ? `${f(s.avg)} de promedio, ${pl(s.n, 'juez', 'jueces')}` : 'Sin calificar'}</small>
      <button class="b s" data-act="rate" data-i="${i}">${s.n ? 'Recalificar' : 'Calificar'}</button>
      <button class="x" data-act="rmp" data-i="${i}" aria-label="Quitar ${esc(p.name)}">×</button></li>`;
  }).join('') : '<li class="empty">Agrega participantes para empezar.</li>';
}

function renderVote() {
  const el = $('#vote');
  if (S.cur === null) { el.hidden = true; return; }
  el.hidden = false;
  el.innerHTML = `<h2>Votando: ${esc(S.parts[S.cur].name)}</h2>
    <p class="note">Los jueces escriben <b>!calif 1-10</b> en el chat. También puedes capturar o corregir a mano (por ejemplo, un juez suplente).</p>
    ${S.judges.map(j => `<div class="jr"><b>${esc(j)}</b>
      <input type="number" min="1" max="10" step="0.1" data-j="${esc(j)}" class="${j in S.pend ? 'got' : ''}" value="${S.pend[j] ?? ''}" placeholder="—" aria-label="Calificación de ${esc(j)}">
      <button class="b s" data-act="clrj" data-j="${esc(j)}">Repetir</button></div>`).join('') ||
      '<p class="empty">Primero registra jueces en <button class="b s" data-act="openset">Canal y jueces</button></p>'}
    <div class="bar"><button class="b p" data-act="confirm">Confirmar calificación</button><button class="b d" data-act="cancel">Cancelar</button></div>`;
}

function renderRank() {
  ranked = computeRanking();
  const medal = r => ['🥇', '🥈', '🥉'][r - 1] || r;
  $('#rank').innerHTML = ranked.length
    ? '<tr><th>Lugar</th><th>Participante</th><th class="num">Promedio</th><th class="num">Total</th><th class="num">Jueces</th></tr>' +
      ranked.map(o => `<tr class="${o.rank <= 3 ? 'r' + o.rank : ''}"><td class="pos rk">${medal(o.rank)}</td><td class="l">${esc(o.p.name)}</td><td class="num t">${f(o.s.avg)}</td><td class="num">${f(o.s.t)}</td><td class="num">${o.s.n}</td></tr>`).join('')
    : '<tr><td class="empty">La clasificación aparecerá al confirmar la primera calificación.</td></tr>';
}

// Estimated video length from the current timings and how many places will be shown
function renderTotal() {
  const v = S.video, n = Math.max(1, Math.min(v.top, ranked.length || v.top));
  const total = v.intro + (n - 1) * v.step + v.suspense + v.hold;
  $('#vTotal').innerHTML = `Duración total del video: <strong>${f(total)} s</strong> (${pl(n, 'puesto', 'puestos')})`;
}

function fillVideoInputs() {
  document.querySelectorAll('[data-v]').forEach(i => { i.value = S.video[i.dataset.v]; });
}

function renderAll() { renderMeta(); renderJudges(); renderParts(); renderVote(); renderRank(); renderTotal(); }

// Chat command: !calif <1-10>, only from registered judges while a vote is open
function onChat(user, msg) {
  if (S.cur === null || !S.judges.includes(user)) return;
  const m = msg.trim().match(/^!calif\s+(\d+(?:[.,]\d+)?)$/i);
  if (!m) return;
  const v = parseFloat(m[1].replace(',', '.'));
  if (v < 1 || v > 10) return;
  S.pend[user] = v; // a later vote from the same judge replaces the previous one
  save(); renderVote();
}

// Connection status shows in the header badge and inside the settings window
function setStatus(text, on) {
  const state = /^Conectado/.test(text) ? 'connected' : on ? 'busy' : 'off';
  ['#st', '#stHdr'].forEach(id => { $(id).textContent = text; $(id).dataset.state = state; });
  $('#conn').textContent = on ? 'Desconectar' : 'Conectar';
  $('#ch').disabled = on;
}

// ---- Settings window (canal y jueces) ----
const dlg = $('#dlgSet');
const openSet = () => { if (!dlg.open) dlg.showModal(); };
$('#openSet').onclick = openSet;
$('#closeSet').onclick = () => dlg.close();
dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); }); // click on the dimmed backdrop

// ---- Events ----
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const i = +b.dataset.i, j = b.dataset.j;
  let goVote = false;
  switch (b.dataset.act) {
    case 'openset': openSet(); return;
    case 'rmj': if (confirm('¿Quitar a ' + j + '?')) { S.judges = S.judges.filter(x => x !== j); delete S.pend[j]; } break;
    case 'rmp': if (confirm('¿Quitar a ' + S.parts[i].name + '?')) { S.parts.splice(i, 1); S.cur = null; S.pend = {}; } break;
    case 'rate': S.cur = i; S.pend = {}; goVote = true; break;
    case 'clrj': delete S.pend[j]; break;
    case 'cancel': S.cur = null; S.pend = {}; break;
    case 'confirm': {
      if (!Object.keys(S.pend).length) { alert('Aún no hay calificaciones.'); return; }
      const miss = S.judges.filter(x => !(x in S.pend));
      if (miss.length && !confirm('Sin calificación: ' + miss.join(', ') + '. ¿Confirmar de todos modos?')) return;
      S.parts[S.cur].votes = { ...S.pend };
      S.cur = null; S.pend = {};
      break;
    }
  }
  save(); renderAll();
  if (goVote) $('#vote').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
});

// Manual score entry
document.addEventListener('change', e => {
  const j = e.target.dataset.j;
  if (j === undefined || e.target.tagName !== 'INPUT') return;
  const v = parseFloat(e.target.value);
  if (isNaN(v)) delete S.pend[j]; else S.pend[j] = Math.min(10, Math.max(1, v));
  save(); renderVote();
});

$('#fj').onsubmit = e => {
  e.preventDefault();
  const id = $('#nj').value.trim().toLowerCase().replace(/^@/, '').replace(/\s+/g, '');
  if (id && !S.judges.includes(id)) S.judges.push(id);
  $('#nj').value = ''; $('#nj').focus(); save(); renderAll();
};
$('#fp').onsubmit = e => {
  e.preventDefault();
  const n = $('#np').value.trim();
  if (n) S.parts.push({ name: n, votes: {} });
  $('#np').value = ''; $('#np').focus(); save(); renderAll();
};
$('#ev').oninput = e => { S.event = e.target.value; save(); renderMeta(); };
$('#rb').onchange = e => { S.rankBy = e.target.value; save(); renderRank(); };
$('#fc').onsubmit = e => {
  e.preventDefault();
  if (chat.active) { chat.disconnect(); return; }
  const c = $('#ch').value.trim().replace(/^#/, '').toLowerCase();
  if (!c) { $('#ch').focus(); return; }
  S.channel = c; save();
  chat.connect(c, onChat, setStatus);
};
$('#prt').onclick = () => print();
$('#rst').onclick = () => {
  if (confirm('¿Borrar todo el evento?')) {
    S = { ...DEFAULT, judges: [], parts: [], pend: {}, video: { ...VDEF } };
    save(); location.reload();
  }
};

$('#csv').onclick = () => {
  const q = v => '"' + String(v).replace(/"/g, '""') + '"';
  const judges = S.judges;
  const rows = [['Lugar', 'Participante', ...judges, 'Total', 'Promedio']];
  ranked.forEach(o => rows.push([o.rank, o.p.name, ...judges.map(j => o.p.votes[j] ?? ''), f(o.s.t), f(o.s.avg)]));
  const blob = new Blob(['\ufeff' + rows.map(r => r.map(q).join(',')).join('\n')], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = (S.event || 'clasificacion') + '.csv'; a.click();
};

// ---- Video settings ----
document.querySelectorAll('[data-v]').forEach(inp => {
  const k = inp.dataset.v;
  inp.addEventListener('input', () => { // live update of the total while typing
    if (isNaN(parseFloat(inp.value))) return;
    S.video[k] = clampV(k, inp.value); save(); renderTotal();
  });
  inp.addEventListener('change', () => { // on leaving the field, correct out-of-range values
    S.video[k] = clampV(k, inp.value); inp.value = S.video[k]; save(); renderTotal();
  });
});
$('#vReset').onclick = () => { S.video = { ...VDEF }; fillVideoInputs(); save(); renderTotal(); };

$('#vid').onclick = async () => {
  if (!ranked.length) { alert('Aún no hay calificaciones confirmadas.'); return; }
  const items = ranked.slice(0, S.video.top).map(o => ({ rank: o.rank, name: o.p.name, score: f(S.rankBy === 'avg' ? o.s.avg : o.s.t) }));
  $('#vid').disabled = true; $('#dl').hidden = true; $('#cv').hidden = false;
  $('#vst').textContent = 'Grabando en tiempo real, no cierres esta pestaña…';
  try {
    const url = await VideoExport.run($('#cv'), S.event || 'Resultados', items, S.video);
    $('#dl').href = url; $('#dl').download = (S.event || 'top') + '.webm'; $('#dl').hidden = false;
    $('#vst').textContent = 'Video listo (formato WebM).';
  } catch (err) {
    $('#vst').textContent = err.message;
  }
  $('#vid').disabled = false;
};

// ---- Init ----
$('#ev').value = S.event; $('#ch').value = S.channel; $('#rb').value = S.rankBy;
fillVideoInputs();
renderAll();
