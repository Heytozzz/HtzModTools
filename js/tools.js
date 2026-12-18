// Tool registry: add a new entry here to show a new card on the home page
const TOOLS = [
  { href: 'apps/scoreboard/', icon: '🏆', name: 'Tabla de puntuaciones', desc: 'Jueces votan por chat de Twitch, promedios y video del top.' },
  { icon: '⏱️', name: 'Cronómetro de turnos', desc: 'Próximamente', off: true },
  { icon: '🎲', name: 'Sorteo y orden de participación', desc: 'Próximamente', off: true }
];

document.querySelector('#grid').innerHTML = TOOLS.map(t => t.off
  ? `<div class="tool off"><span class="i">${t.icon}</span><b>${t.name}</b><small>${t.desc}</small></div>`
  : `<a class="tool" href="${t.href}"><span class="i">${t.icon}</span><b>${t.name}</b><small>${t.desc}</small></a>`
).join('');
