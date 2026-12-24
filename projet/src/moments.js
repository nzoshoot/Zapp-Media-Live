'use strict';
// ZAPP MEDIA LIVE — moments forts : l'appli repère les actions importantes d'après le score et le chrono,
// et les garde en clip, à part. Le bouton « Clip » et les replays ne changent pas.
const { SPORTS } = require('./sports');
const SETTLE_MS = Number(process.env.TABLO_SETTLE_MS) || 4000; // le temps de corriger, et de voir la joie des joueurs
const GAP_MS = 20000, MAX_PER_MATCH = 25;
const GOALS = ['foot', 'futsal', 'hockey', 'hockeygazon'];

// before / after : { home, away } ; ctx : { period, seconds } au moment du premier point
function classify(sport, before, after, ctx) {
  const s = SPORTS[sport]; if (!s) return '';
  const dh = after.home - before.home, da = after.away - before.away, got = Math.max(dh, da);
  if (dh < 0 || da < 0 || got <= 0 || dh + da > 8) return ''; // correction, ou score recopié d'un coup
  const b = Math.sign(before.home - before.away), a = Math.sign(after.home - after.away), gap = Math.abs(after.home - after.away);
  if (sport === 'volley') {
    const top = Math.max(after.home, after.away), end = ctx.period >= 5 ? 15 : 25;
    if (top >= end && gap >= 2) return 'SET GAGNÉ';
    return top >= end - 3 && a === 0 ? 'ÉGALITÉ' : '';
  }
  // temps restant dans la période (chrono qui monte : il repart de la fin de la période d'avant)
  const left = s.direction === 'down' ? ctx.seconds : s.direction === 'up' ? s.length * ctx.period - ctx.seconds : Infinity;
  const extra = ctx.period > s.periods, last = ctx.period >= s.periods, late = ctx.period > s.periods / 2;
  if (s.direction === 'down' && left <= 1) return 'AU BUZZER';
  if (GOALS.includes(sport)) return 'BUT';
  if (last && (extra ? left <= 60 && s.direction === 'down' : left <= 60) && gap <= 6) return 'FIN DE MATCH';
  if (sport === 'basket' && got === 3) return '3 POINTS';
  if (sport === 'rugby' && got >= 5) return 'ESSAI';
  if (late && a === 0) return 'ÉGALITÉ';
  if (late && a !== 0 && b !== a) return 'PASSE DEVANT';
  return '';
}

class Moments {
  // read() : { match, sport, home, away, period, seconds } ; capture(label, ctx) garde l'action
  constructor({ read, capture }) { this.read = read; this.capture = capture; this.pending = null; this.count = 0; this.match = 0; this.lastAt = 0; }

  // appelé avec le score d'AVANT, juste après chaque point
  point(before) {
    const now = this.read();
    if (!this.pending) this.pending = { before, ctx: { ...now, at: Date.now() }, until: Date.now() + SETTLE_MS * 2 };
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.settle(), Math.max(0, Math.min(SETTLE_MS, this.pending.until - Date.now())));
  }
  cancel() { clearTimeout(this.timer); this.pending = null; }

  settle() {
    const p = this.pending; this.pending = null; if (!p) return;
    const now = this.read();
    if (now.match !== p.ctx.match || now.sport !== p.ctx.sport || !now.match) return;
    if (now.match !== this.match) { this.match = now.match; this.count = 0; this.lastAt = 0; }
    const label = classify(now.sport, p.before, now, p.ctx); if (!label) return;
    const big = ['AU BUZZER', 'FIN DE MATCH', 'BUT', 'ESSAI', 'SET GAGNÉ'].includes(label);
    if (this.count >= MAX_PER_MATCH || (!big && Date.now() - this.lastAt < GAP_MS)) return;
    this.count++; this.lastAt = Date.now();
    Promise.resolve(this.capture(label, p.ctx)).then((ok) => { if (ok === false) this.count--; }, () => { this.count--; }); // jamais d'erreur à l'écran pour un clip que tu n'as pas demandé
  }
}

module.exports = { Moments, classify, SETTLE_MS };
