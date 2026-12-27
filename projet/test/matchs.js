// Des matchs de basket entiers en accéléré, devant le vrai module de prudence (src/suivi.js) : une table de marque qui se trompe et se corrige,
// des gens devant le tableau, une image qui scintille, un utilisateur pressé ou distrait. Tout est tiré au hasard, mais toujours pareil pour une même graine.
//   node test/matchs.js                        120 matchs, comme dans la suite de tests
//   node test/matchs.js 300 500 '{"zero":"0"}'  300 matchs à partir de la graine 501, avec un choix imposé : bilan et pires erreurs
//   node test/matchs.js film 62 2690 2832       le film du match 62 entre ces deux instants (<<< : l'appli change)
const { Tableau } = require('../src/suivi'), { hasard } = require('./gymnase');
const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
const MOINS = Object.fromEntries(Object.keys(SEG).map((d) => [d, Object.keys(SEG).filter((e) => e !== d && [...SEG[e]].every((c) => SEG[d].includes(c))).map(Number)])); // ce qu'on peut lire d'un chiffre à moitié caché
const DT = 250, CASES = ['home', 'away', 'period', 'clock', 'homeFouls', 'awayFouls'];

function joue(graine, fixe = {}, film = null) {
  const r = hasard(graine), hz = (a, b) => a + (b - a) * r(), un = (l) => l[Math.floor(r() * l.length)], ch = (p) => r() < p;
  // zero : 0 faute éteint ou allumé. num : numéro du joueur sanctionné à côté, ou son compte à la place. auto : fautes remises à zéro par le tableau, ou par la table un peu plus tard.
  // quand : le tableau passe à la période suivante au début ou à la fin de la pause. decompte : la pause est décomptée. nouveau : « Nouveau match » appuyé avant ou après la remise à zéro
  const O = { zero: un(['vide', '0']), num: un(['non', 'cote', 'place']), auto: ch(0.7), quand: un(['pause', 'reprise']), decompte: ch(0.6), sansPeriode: ch(0.25), sansChrono: ch(0.15), clignote: ch(0.3), devant: ch(0.8), partiel: 0.05, max5: ch(0.3), nouveau: un(['avant', 'pendant', 'non']), ...fixe };
  let t = 1e9; const T = new Tableau();
  const V = [null, [0, 0], [0, 0], [0, 0], [0, 0]], R = { home: 0, away: 0 }; let reel = 1; // les vraies fautes de chaque période, le vrai score
  const B = { home: 0, away: 0, period: 1, sec: 600, run: false, f: [0, 0], num: [0, 0], place: [null, null] }; // le tableau
  const A = { home: 0, away: 0, period: 1, f: [[], []], run: false, fini: 0, avant: null }; // l'appli
  if (O.nouveau !== 'non') Object.assign(B, { home: 40 + Math.floor(r() * 50), away: 40 + Math.floor(r() * 50), period: 4, sec: 0, f: [Math.floor(r() * 7), Math.floor(r() * 7)] });
  const slot = (p) => Math.min(p, 4) - 1, max = (v) => (O.max5 ? Math.min(5, v) : v), plus = [], apres = (s, f) => plus.push([t + s * 1000, f]);
  const cache = {}, hist = {}, erreurs = [], etat = {};
  const montre = (c) => (c === 'homeFouls' ? (B.place[0] ?? B.f[0]) : c === 'awayFouls' ? (B.place[1] ?? B.f[1]) : B[c]);

  // ---------- Ce que la caméra voit ----------
  function lit(c) {
    const k = cache[c], foul = c.endsWith('Fouls'), near = foul && B.num[c === 'homeFouls' ? 0 : 1] > t, rien = (off) => ({ ok: false, off, value: null, near, conf: 0 }), vu = (value) => ({ ok: true, off: false, value, near, conf: 1 });
    if (r() < 0.01) return rien(false);
    if (k && k.fin > t) return { ...(k.mode === 'vide' ? rien(foul) : k.mode === 'flou' ? rien(false) : vu(c === 'clock' ? { seconds: B.sec, format: 'min' } : k.v)), near: false };
    if (O.clignote && r() < 0.12) return { ...rien(foul), near: false };
    if (c === 'clock') return vu({ seconds: Math.ceil(B.sec), format: 'min' });
    const v = montre(c); return foul && v === 0 && O.zero === 'vide' ? rien(true) : vu(v);
  }
  function occulte(pause) { // quelqu'un passe, ou reste
    if (!O.devant) return; const p = DT / 1000;
    if (ch(p / (pause ? 12 : 60))) pose(un([['homeFouls'], ['awayFouls'], ['home'], ['away'], ['period'], ['homeFouls', 'awayFouls'], CASES]), hz(0.5, 3));
    if (ch(p / (pause ? 120 : 400))) pose(un([['homeFouls'], ['awayFouls'], ['home'], ['away'], ['period'], ['clock'], ['homeFouls', 'awayFouls'], ['homeFouls', 'awayFouls'], CASES]), hz(8, 90));
  }
  function pose(l, s) {
    for (const c of l) {
      const x = r(), v = montre(c); let mode = x < 0.75 ? 'vide' : 'flou', w = null;
      if (l.length === 1 && c !== 'clock' && ch(O.partiel * 4)) { // un chiffre à moitié caché, ou un chiffre de moins
        const d = String(v).split(''), poss = (c === 'home' || c === 'away') && d.length > 1 ? [Number(d.slice(1).join(''))] : MOINS[d[0]];
        if (poss.length && !(c.endsWith('Fouls') && v === 0 && O.zero === 'vide')) { mode = 'partiel'; w = un(poss); }
      }
      cache[c] = { fin: t + s * 1000, mode, v: w };
    }
  }

  // ---------- Une image, et l'appli autour (comme dans src/server.js) ----------
  let N = 0, pause = false;
  function pas() {
    t += DT; N++; for (let i = plus.length - 1; i >= 0; i--) if (plus[i][0] <= t) { const [, f] = plus.splice(i, 1)[0]; f(); }
    if (B.run) { B.sec = Math.max(0, B.sec - DT / 1000); if (!B.sec) B.run = false; }
    occulte(pause);
    const vu = {}; for (const c of CASES) if (!(c === 'period' && O.sansPeriode) && !(c === 'clock' && O.sansChrono)) vu[c] = lit(c);
    const avant = { home: A.home, away: A.away }, x = T.lu(vu, t, { ...avant, period: A.period, joue: A.run, fini: A.fini, pause: false, fautes: (p) => ({ slot: slot(p), home: A.f[0][slot(p)] || 0, away: A.f[1][slot(p)] || 0 }) });
    if (x.clock) A.run = B.run; else if (O.sansChrono) A.run = B.run && !pause; // chrono suivi à la main
    for (const f of ['home', 'away', 'period']) if (x[f] !== undefined) { if (f !== 'period' && x.zero && A[f] && !(A.avant && t - A.avant.at < 10000)) A.avant = { ...avant, at: t, jeu: 0 }; A[f] = x[f]; }
    if (A.avant && A.run) A.avant.jeu += DT;
    if (A.avant && A.home >= A.avant.home && A.away >= A.avant.away) A.avant = null;
    if (x.repart) for (const l of A.f) l.forEach((v, i) => { if (i !== slot(A.period)) l[i] = 0; });
    if (x.fautes.home !== undefined) A.f[0][slot(A.period)] = x.fautes.home;
    if (x.fautes.away !== undefined) A.f[1][slot(A.period)] = x.fautes.away;
    if (film) filme(vu); arbitre();
  }
  let vuAvant = '', appliAvant = '';
  function filme(vu) {
    const s = (t - 1e9) / 1000, masque = (c) => cache[c] && cache[c].fin > t, lu = CASES.filter((c) => vu[c] && c !== 'clock').map((c) => `${c}=${vu[c].ok ? vu[c].value : vu[c].off ? '·' : '?'}${vu[c].near ? '*' : ''}${masque(c) ? '#' : ''}`).join(' ') + (masque('clock') ? ' chrono#' : '');
    const appli = `${A.home}-${A.away} P${A.period} f${A.f[0][slot(A.period)] || 0}-${A.f[1][slot(A.period)] || 0}${A.fini ? ' FINI' : ''}`;
    if (s >= film[0] && s <= film[1] && (lu !== vuAvant || appli !== appliAvant)) console.log(`${s.toFixed(2).padStart(8)} ${String(Math.round(B.sec)).padStart(4)}${A.run ? '▶' : '·'} tableau ${B.home}-${B.away} P${B.period} f${B.f.join('-')} | ${lu} | appli ${appli}${appli !== appliAvant ? ' <<<' : ''}`);
    vuAvant = lu; appliAvant = appli;
  }
  // L'arbitre : un nombre à l'antenne qui n'est plus vrai depuis longtemps (25 s pour le score, 35 s pour les fautes, plus le temps où la case est cachée)
  function arbitre() {
    if (A.fini) return;
    const s = slot(A.period), f = V[s + 1] || [0, 0], vrai = { home: [B.home], away: [B.away], homeFouls: [max(f[0]), B.f[0]], awayFouls: [max(f[1]), B.f[1]], period: O.sansPeriode ? [A.period] : [B.period] };
    const ici = { home: A.home, away: A.away, period: A.period, homeFouls: A.f[0][s] || 0, awayFouls: A.f[1][s] || 0 };
    for (const c of Object.keys(vrai)) {
      const h = hist[c] = hist[c] || { l: [], cache: 0, vu: t }, masque = cache[c] && cache[c].fin > t, delai = c.endsWith('Fouls') ? 35000 : 25000;
      if (masque) { h.vu = t; if (!h.cache) h.cache = t; } else if (h.cache && t - h.vu > 15000) h.cache = 0;
      const der = h.l[h.l.length - 1]; if (!der || der[1].join() !== vrai[c].join()) h.l.push([t, vrai[c]]);
      const debut = Math.min(t - delai, h.cache ? h.cache - delai : Infinity); while (h.l.length > 1 && h.l[1][0] < debut) h.l.shift();
      const faux = !h.l.some(([, l]) => l.includes(ici[c])), retard = !faux && !vrai[c].includes(ici[c]) && t - h.vu > delai && t - h.l[h.l.length - 1][0] > delai;
      if (etat.libre || !(faux || retard)) { etat[c] = null; continue; }
      if (!etat[c]) erreurs.push(etat[c] = { c, t0: (t - 1e9) / 1000, dur: 0, ici: ici[c], vrai: vrai[c].join('/'), ou: `période ${reel}, ${pause ? 'pause' : 'jeu'}, chrono ${Math.round(B.sec)}, ${masque ? 'caché' : 'visible'}` });
      etat[c].dur += DT / 1000;
    }
  }
  const attend = (s) => { for (let i = 0; i < s * 1000 / DT; i++) pas(); };

  // ---------- Avant le match ----------
  etat.libre = true; attend(hz(5, 20)); // rien n'est à l'antenne tant que le tableau n'est pas prêt
  const nouveauMatch = () => { Object.assign(A, { home: 0, away: 0, period: 1, f: [[], []], run: false, fini: 0, avant: null }); T.nouveauMatch(t); };
  if (O.nouveau === 'avant') { nouveauMatch(); attend(hz(5, 60)); }
  Object.assign(B, { home: 0, away: 0, period: 1, sec: 600, f: [0, 0], place: [null, null] }); attend(hz(12, 40));
  if (O.nouveau === 'pendant') apres(hz(5, 60), () => { nouveauMatch(); apres(30, () => { etat.libre = false; }); }); else etat.libre = false;

  // ---------- Quatre périodes ----------
  function panier(i) {
    const k = i ? 'away' : 'home', autre = i ? 'home' : 'away', n = un([1, 2, 2, 2, 3]); R[k] += n;
    if (ch(0.03)) { B[autre] += n; apres(hz(3, 15), () => { B[autre] -= n; B[k] += n; }); } // donné à l'autre équipe, puis corrigé
    else if (ch(0.01)) { B[k] += 10 + n; apres(hz(3, 20), () => { B[k] -= 10; }); } // dix points de trop
    else B[k] += n;
  }
  function faute(i) {
    const p = reel, ajoute = (j, n) => { V[p][j] += n; if (reel === p) B.f[j] = max(V[p][j]); };
    if (ch(0.05)) { ajoute(1 - i, 1); apres(hz(3, 15), () => { ajoute(1 - i, -1); ajoute(i, 1); }); return; } // à la mauvaise équipe
    if (O.num === 'non') return ajoute(i, 1);
    const s = hz(3, 9); B.num[i] = t + s * 1000; if (O.num === 'place') { B.place[i] = 1 + Math.floor(r() * 5); apres(s, () => { B.place[i] = null; }); } ajoute(i, 1);
  }
  for (reel = 1; reel <= 4; reel++) {
    pause = false;
    if (reel > 1) {
      B.period = reel; B.sec = 600; B.place = [null, null];
      if (O.auto) B.f = [0, 0]; else for (const i of [0, 1]) { const f = () => { B.f[i] = reel <= 4 ? V[reel][i] : 0; }, d = hz(-2, 12); if (d <= 0) f(); else apres(d, f); }
      if (O.sansPeriode) { const p = reel, d = hz(-20, 40); if (d <= 0) A.period = p; else apres(d, () => { if (A.period < p) A.period = p; }); }
      attend(hz(1, 10));
    }
    while (B.sec > 0) {
      B.run = true; const fin = t + hz(8, 60) * 1000; while (t < fin && B.sec > 0) { pas(); for (const i of [0, 1]) if (ch(DT / 1000 / 25)) panier(i); }
      B.run = false; if (B.sec > 0) { if (ch(0.6)) faute(Math.floor(r() * 2)); attend(hz(3, 40)); }
    }
    pause = true; attend(hz(1, 15)); if (reel === 4) break;
    if (O.quand === 'pause') { B.period = reel + 1; if (O.auto) B.f = [0, 0]; }
    const dur = reel === 2 ? 600 : 120; if (O.decompte) { B.sec = dur; B.run = true; } attend(dur * hz(0.8, 1)); B.run = false;
  }

  // ---------- Fin : l'utilisateur appuie sur FIN DU MATCH, la table remet le tableau à zéro, dans un ordre ou dans l'autre ----------
  let antenne = ''; etat.libre = true;
  apres(hz(4, 60), () => { A.fini = t; const z = A.avant; if (z && t - z.at < 900000 && !(z.jeu > 8000) && (!O.sansChrono || !(A.home + A.away))) { A.home = z.home; A.away = z.away; } antenne = () => `${A.home}-${A.away}`; });
  apres(hz(8, 120), () => Object.assign(B, { home: 0, away: 0, period: 1, sec: 600, f: [0, 0] })); attend(200);
  return { O, erreurs, N, vrai: `${R.home}-${R.away}`, antenne: antenne() };
}
module.exports = { joue };

if (require.main === module) {
  const a = process.argv.slice(2);
  if (a[0] === 'film') { const { O, vrai, antenne } = joue(Number(a[1]), JSON.parse(a[4] || '{}'), [Number(a[2]), Number(a[3])]); console.log(JSON.stringify(O), `\nscore final ${vrai}, à l'antenne ${antenne}`); process.exit(); }
  const n = Number(a[0]) || 120, d = Number(a[1]) || 0, fixe = JSON.parse(a[2] || '{}'), sec = { home: 0, away: 0, period: 0, homeFouls: 0, awayFouls: 0 }, pires = [], finaux = []; let N = 0;
  for (let g = d + 1; g <= d + n; g++) { const x = joue(g, fixe); N += x.N; if (x.antenne !== x.vrai) finaux.push(`match ${g} : ${x.antenne} au lieu de ${x.vrai}`); for (const e of x.erreurs) { sec[e.c] += e.dur; pires.push([g, e]); } }
  console.log(`${n} matchs simulés, ${Math.round(N * DT / 3600000)} heures de tableau\n`);
  if (a.length) for (const [g, e] of pires.sort((x, y) => y[1].dur - x[1].dur).slice(0, 15)) console.log(`  match ${g} à ${Math.round(e.t0)} s, ${e.c} pendant ${e.dur} s : ${e.ici} à l'antenne, vrai ${e.vrai} (${e.ou})`);
  const results = [], check = (nom, ok, dit) => { results.push(ok); console.log(`${ok ? '✓' : '✗'} ${nom} — ${dit}`); }, par = (...l) => l.reduce((s, c) => s + sec[c], 0) / n, fr = (v) => `${v.toFixed(1)} s par match`;
  check('Score final : jamais faux', !finaux.length, finaux.length ? finaux.join(' ; ') : `${n} sur ${n}`);
  check('Score : faux moins de 2 secondes par match', par('home', 'away') < 2, fr(par('home', 'away')));
  check('Période : jamais fausse', par('period') === 0, fr(par('period')));
  check('Fautes : fausses moins de 10 secondes par match', par('homeFouls', 'awayFouls') < 10, fr(par('homeFouls', 'awayFouls')));
  const ok = results.every(Boolean); console.log(ok ? '\nMATCHS SIMULÉS OK' : '\nMATCHS SIMULÉS KO'); process.exitCode = ok ? 0 : 1;
}
