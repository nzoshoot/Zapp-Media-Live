'use strict';
// Préréglages par sport : nombre de périodes, durée (s), sens du chrono, libellé de période, pause habituelle (half, en minutes).
// fouls : fautes d'équipe comptées par période. À ce nombre, la faute suivante est sanctionnée (lancers francs au basket, coup franc sans mur au futsal).
const SPORTS = {
  basket: { word: 'quart-temps', gender: 'm', half: 10, fouls: 4, overtimeLength: 300, name: 'Basket',          periods: 4, length: 600,  direction: 'down', label: 'QT',  overtime: 'PROL.', replay: { normalSeconds: 8, slowSeconds: 4, slowSpeed: 50 } },
  foot: { word: 'mi-temps', gender: 'f', half: 15, overtimeLength: 900, name: 'Football',        periods: 2, length: 2700, direction: 'up',   label: 'MT',  overtime: 'PROL.', replay: { normalSeconds: 12, slowSeconds: 5, slowSpeed: 50 } },
  futsal: { word: 'mi-temps', gender: 'f', half: 15, fouls: 5, overtimeLength: 300, name: 'Futsal',          periods: 2, length: 1200, direction: 'down', label: 'MT',  overtime: 'PROL.', replay: { normalSeconds: 8, slowSeconds: 4, slowSpeed: 50 } },
  hand: { word: 'mi-temps', gender: 'f', half: 10, overtimeLength: 300, name: 'Handball',        periods: 2, length: 1800, direction: 'up',   label: 'MT',  overtime: 'PROL.', replay: { normalSeconds: 8, slowSeconds: 4, slowSpeed: 50 } },
  rugby: { word: 'mi-temps', gender: 'f', half: 10, overtimeLength: 600, name: 'Rugby',           periods: 2, length: 2400, direction: 'up',   label: 'MT',  overtime: 'PROL.', replay: { normalSeconds: 15, slowSeconds: 5, slowSpeed: 50 } },
  volley: { word: 'set', gender: 'm', half: 3, overtimeLength: 0, name: 'Volley',          periods: 5, length: 0,    direction: 'none', label: 'SET', overtime: 'SET', replay: { normalSeconds: 10, slowSeconds: 4, slowSpeed: 50 } },
  hockey: { word: 'période', gender: 'f', half: 15, overtimeLength: 300, name: 'Hockey / Roller', periods: 3, length: 1200, direction: 'down', label: 'P',   overtime: 'PROL.', replay: { normalSeconds: 8, slowSeconds: 4, slowSpeed: 50 } },
  waterpolo: { word: 'quart-temps', gender: 'm', half: 3, overtimeLength: 0, name: 'Water-polo',      periods: 4, length: 480,  direction: 'down', label: 'QT',  overtime: 'PROL.', replay: { normalSeconds: 10, slowSeconds: 4, slowSpeed: 50 } },
  hockeygazon: { word: 'quart-temps', gender: 'm', half: 10, overtimeLength: 0, name: 'Hockey sur gazon',periods: 4, length: 900,  direction: 'up',   label: 'QT',  overtime: 'S.O.', replay: { normalSeconds: 10, slowSeconds: 4, slowSpeed: 50 } },
};

function periodLabel(sport, n) {
  const s = SPORTS[sport] || SPORTS.basket;
  if (!n) return '';
  if (n > s.periods && s.label !== 'SET') return s.overtime;
  if (s.label === 'MT') return n === 1 ? '1re MT' : `${n}e MT`;
  if (s.label === 'SET') return `SET ${n}`;
  return `${s.label}${n}`;
}

// Nom complet : « 2e quart-temps », « 1re mi-temps », « Set 3 », « Prolongation »
function periodName(sport, n) {
  const s = SPORTS[sport] || SPORTS.basket;
  if (s.label === 'SET') return `Set ${n}`;
  if (n > s.periods) return s.overtime === 'S.O.' ? 'Shoot-out' : n - s.periods > 1 ? `Prolongation ${n - s.periods}` : 'Prolongation';
  return `${n === 1 ? (s.gender === 'f' ? '1re' : '1er') : n + 'e'} ${s.word}`;
}

module.exports = { SPORTS, periodLabel, periodName };
