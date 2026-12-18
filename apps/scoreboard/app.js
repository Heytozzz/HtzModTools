// Scoreboard app: state, rendering and voting flow
const KEY = 'mod-tools:scoreboard:v2';
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const f = n => String(Math.round(n * 100) / 100);

// judges: twitch ids | parts: {name, votes:{judgeId:score}} | cur: participant being voted | pend: unconfirmed votes
const DEFAULT = { event: '', channel: '', rankBy: 'avg', judges: [], parts: [], cur: null, pend: {} };
let S = { ...DEFAULT };
try { Object.assign(S, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}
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

function renderJudges() {
  $('#judges').innerHTML = S.judges.length
    ? S.judges.map(j => `<span class="chip">${esc(j)}<button class="x" data-act="rmj" data-j="${esc(j)}" aria-label="Quitar ${esc(j)}">×</button></span>`).join('')
    : '<p class="note">Agrega al menos un juez.</p>';
}

function renderParts() {
  $('#parts').innerHTML = S.parts.length ? S.parts.map((p, i) => {
    const s = stats(p);
    return `<li class="${S.cur === i ? 'cur' : ''}"><span>${esc(p.name)}</span>
      <small>${s.n ? `${f(s.avg)} · ${s.n} jueces` : 'Sin calificar'}</small>
      <button class="b" data-act="rate" data-i="${i}">${s.n ? 'Recalificar' : 'Calificar'}</button>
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
      <button class="b" data-act="clrj" data-j="${esc(j)}">Repetir</button></div>`).join('') || '<p class="empty">Primero agrega jueces.</p>'}
    <div class="bar"><button class="b p" data-act="confirm">Confirmar calificación</button><button class="b d" data-act="cancel">Cancelar</button></div>`;
}

function renderRank() {
  ranked = computeRanking();
  const medal = r => ['🥇', '🥈', '🥉'][r - 1] || r;
  $('#rank').innerHTML = ranked.length
    ? '<tr><th>Lugar</th><th>Participante</th><th>Promedio</th><th>Total</th><th>Jueces</th></tr>' +
      ranked.map(o => `<tr class="${o.rank <= 3 ? 'r' + o.rank : ''}"><td class="rk">${medal(o.rank)}</td><td class="l">${esc(o.p.name)}</td><td class="t">${f(o.s.avg)}</td><td>${f(o.s.t)}</td><td>${o.s.n}</td></tr>`).join('')
    : '<tr><td class="empty">La clasificación aparecerá al confirmar la primera calificación.</td></tr>';
}

function renderAll() { renderJudges(); renderParts(); renderVote(); renderRank(); }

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

function setStatus(text, on) {
  $('#st').textContent = text;
  $('#conn').textContent = on ? 'Desconectar' : 'Conectar';
}

// ---- Events ----
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const i = +b.dataset.i, j = b.dataset.j;
  switch (b.dataset.act) {
    case 'rmj': if (confirm('¿Quitar a ' + j + '?')) { S.judges = S.judges.filter(x => x !== j); delete S.pend[j]; } break;
    case 'rmp': if (confirm('¿Quitar a ' + S.parts[i].name + '?')) { S.parts.splice(i, 1); S.cur = null; S.pend = {}; } break;
    case 'rate': S.cur = i; S.pend = {}; break;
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
  $('#nj').value = ''; save(); renderAll();
};
$('#fp').onsubmit = e => {
  e.preventDefault();
  const n = $('#np').value.trim();
  if (n) S.parts.push({ name: n, votes: {} });
  $('#np').value = ''; $('#np').focus(); save(); renderAll();
};
$('#ev').oninput = e => { S.event = e.target.value; save(); };
$('#rb').onchange = e => { S.rankBy = e.target.value; save(); renderRank(); };
$('#conn').onclick = () => {
  if (chat.active) { chat.disconnect(); return; }
  const c = $('#ch').value.trim().replace(/^#/, '').toLowerCase();
  if (!c) { $('#ch').focus(); return; }
  S.channel = c; save();
  chat.connect(c, onChat, setStatus);
};
$('#prt').onclick = () => print();
$('#rst').onclick = () => { if (confirm('¿Borrar todo el evento?')) { S = { ...DEFAULT, judges: [], parts: [], pend: {} }; save(); location.reload(); } };

$('#csv').onclick = () => {
  const q = v => '"' + String(v).replace(/"/g, '""') + '"';
  const judges = S.judges;
  const rows = [['Lugar', 'Participante', ...judges, 'Total', 'Promedio']];
  ranked.forEach(o => rows.push([o.rank, o.p.name, ...judges.map(j => o.p.votes[j] ?? ''), f(o.s.t), f(o.s.avg)]));
  const blob = new Blob(['\ufeff' + rows.map(r => r.map(q).join(',')).join('\n')], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = (S.event || 'clasificacion') + '.csv'; a.click();
};

$('#vid').onclick = async () => {
  if (!ranked.length) { alert('Aún no hay calificaciones confirmadas.'); return; }
  const n = Math.max(1, Math.min(20, +$('#topn').value || 3));
  const items = ranked.slice(0, n).map(o => ({ rank: o.rank, name: o.p.name, score: f(S.rankBy === 'avg' ? o.s.avg : o.s.t) }));
  $('#vid').disabled = true; $('#dl').hidden = true; $('#cv').hidden = false;
  $('#vst').textContent = 'Grabando en tiempo real, no cierres esta pestaña…';
  try {
    const url = await VideoExport.run($('#cv'), S.event || 'Resultados', items);
    $('#dl').href = url; $('#dl').download = (S.event || 'top') + '.webm'; $('#dl').hidden = false;
    $('#vst').textContent = 'Video listo (formato WebM).';
  } catch (err) {
    $('#vst').textContent = err.message;
  }
  $('#vid').disabled = false;
};

// ---- Init ----
$('#ev').value = S.event; $('#ch').value = S.channel; $('#rb').value = S.rankBy;
renderAll();
