// Le tableau suivi image après image : quand une lecture mérite-t-elle de passer à l'antenne ?
// Ce qui est normal passe vite (un panier, une faute de plus), ce qui surprend doit durer, et au moindre doute rien ne bouge.
const TROU = 1500; // lecture coupée plus longtemps : on repart de zéro

// Quelqu'un passe devant : v peut-il n'être que ce qui reste de ref ? 8 → 3, 66 → 65, 0 → 1 (traits en moins), 66 → 6 (chiffre en moins)
const TRAITS = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg'];
const traits = (v, ref) => { const a = String(ref), b = String(v); return a.length === b.length && [...b].every((d, i) => [...TRAITS[d]].every((t) => TRAITS[a[i]].includes(t))); };
const chiffre = (v, ref) => String(v).length < String(ref).length && (ref < 100 || v < ref - 20); // 104 → 99 : une correction, pas un chiffre caché

// Le chrono affiché v { seconds, format } peut-il n'être que ce qui reste de l'heure attendue (sec, vue il y a e secondes) ? 4:12 → 12, 8:12 → 3:12, 6:47 → 17 (des chiffres cachés, d'autres à moitié)
const heure = (t, dix) => (dix ? String(Math.round(t * 10)) : `${Math.floor(t / 60)}${String(Math.floor(t % 60)).padStart(2, '0')}`);
const morceau = (b, a) => { let i = 0; for (const d of a) if (i < b.length && traits(b[i], d)) i++; return i === b.length; };
function resteHeure(v, sec, dix, e) {
  if (Math.abs(v.seconds - sec) <= e + 1.5) return false; // l'heure attendue, à peu de chose près
  dix = dix || v.format === 'tenths'; const x = v.format === 'ss' ? String(v.seconds) : v.format === 'tenths' ? String(Math.round(v.seconds * 10)) : heure(v.seconds), pas = dix && sec < 61 ? 0.1 : 1;
  for (let t = Math.max(0, Math.floor(sec - e - 1)); t <= Math.ceil(sec + e + 1); t += pas) if (morceau(x, heure(t)) || (pas < 1 && morceau(x, heure(t, true)))) return true; return false;
}

// Un nombre du tableau. delai(v, suivi, contexte) → [millisecondes, images] avant d'y croire, ou null : jamais. pas : une hausse normale, pas plus.
// ref : la dernière valeur du tableau déjà traitée. Une correction à la main reste donc tant que le tableau ne change pas.
// frais : tout premier regard sur ce score. lit : ref a bien été vue allumée. sur : depuis combien de temps on la voit, elle ou un score de la même taille. avant : ce que serait le nombre sans la dernière surprise.
class Suivi {
  constructor(delai, pas) { this.delai = delai; this.pas = pas; this.oublie(); this.frais = pas === 7; }
  oublie() { this.ref = this.lit = this.avant = this.essai = this.vieux = this.vu = null; this.sur = 0; }
  // Nouveau match, nouvelle période : ce que le tableau montre encore appartient au passé, même la faute du buzzer qui s'affiche juste après.
  // Ignoré tant que ça ne change pas, ou jusqu'à ce que le jeu ait tourné assez longtemps avec (jeu, en ms).
  vieillit(now, jeu) {
    const { vu, ref } = this, l = [ref, vu && vu.v >= ref - 1 && vu.v].filter(Boolean);
    this.oublie(); if (l.length && now - vu.at < 900000) this.vieux = { l, plus: ref && ref + this.pas, reste: jeu, revu: 0, jeu: 0 };
  }
  // Finalement, on revient en arrière : ce que le tableau montre est de nouveau d'actualité
  revient() { if (this.vieux && this.ref === null) this.ref = this.lit = this.vieux.l[0]; this.vieux = null; }
  reste(v) { return this.vieux.l.some((x) => traits(v, x) || chiffre(v, x)); } // v : l'ancien nombre à moitié caché ?
  // v appartient-il au passé ? Une fois le tableau reparti, l'ancien nombre peut revenir normalement (la première faute, si l'ancien compte était 1)
  passe(v, now, c, ecart) {
    const o = this.vieux; if (!o) return false;
    const la = o.l.includes(v) || (this.pas === 1 && v === o.plus), base = this.ref || 0;
    const pause = this.pas === 1 && v > 0 && o.jeu < 500; // aucune faute avant la reprise du jeu
    if (o.reparti) { if (pause && c.chrono) return true; if (!la || (v > base && v <= base + this.pas)) return false; if (c.joue) o.revu += ecart; return o.revu < 45000; }
    const cache = c.near || this.reste(v);
    if (la) { o.debut = null; return true; }
    if (!o.debut) { o.debut = now; o.n = 0; }
    if (++o.n < 6 || now - o.debut < (c.zero ? 4000 : pause ? (c.chrono ? Infinity : 60000) : cache ? 15000 : 4000)) return !!cache || pause;
    if (cache || pause) o.reparti = o.doute = true; else this.vieux = null; // l'ancien nombre a disparu : peut-être seulement à moitié caché (doute), sinon c'est certain
    return !!cache;
  }
  lu(v, now, c = {}) {
    const ecart = Math.min(1000, now - (this.at || now)); this.at = now;
    if (this.vieux && c.joue) { this.vieux.jeu += ecart; if ((this.vieux.reste -= ecart) <= 0) this.vieux = null; }
    if (this.essai && now - this.essai.fin > TROU) this.essai = null;
    if (this.avant && now - this.avant.at > 60000) this.avant = null;
    if (v === null) { if (this.essai && !this.essai.d[0]) this.essai = null; return null; }
    this.vu = { v, at: now };
    const passe = this.passe(v, now, c, ecart);
    if (v === c.compte) { this.ref = v; this.frais = false; if (v && this.vieux && this.vieux.l.includes(v)) this.vieux = null; } // l'appli et le tableau sont d'accord
    if (v === this.ref) { this.lit = v; this.sur += ecart; this.essai = null; return null; }
    if (passe) { this.essai = null; return null; }
    let e = this.essai; const premier = this.frais && this.ref === null;
    if (e && premier && e.vus >= 3 && v !== e.v && (traits(v, e.v) || chiffre(v, e.v))) { e.fin = now; e.reste = e.reste || now; if (now - e.reste < 10000) return null; } else if (e) e.reste = 0; // 66, puis 6 : quelqu'un vient d'arriver devant. Au bout de dix secondes, c'est bien 6
    const suite = e && e.near === c.near && v >= e.v && v <= e.v + (premier && e.v < 10 ? 0 : this.pas); // le jeu continue pendant qu'on vérifie
    let d = this.delai(v, this, c); if (suite && !c.fini && (!d || e.d[0] < d[0])) d = e.d; if (!d) return null;
    if (!suite) e = this.essai = { near: c.near, debut: (e && e.reste) || now, n: 0 };
    if (e.v !== v) { e.v = v; e.vus = e.surs = 0; }
    e.n++; e.vus++; e.fin = now; e.d = d; if (!c.flou) e.surs++;
    if (e.vus < 3 || e.n < d[1] || now - e.debut < d[0]) return null;
    if (e.surs < 3 && (e.n < 6 || now - e.debut < this.flou(v, c))) return null;
    const ref = this.ref;
    if (d[0] >= 4000) this.avant = ref === null ? null : { v: ref, at: now }; else if (this.avant) this.avant.v += v - ref;
    if (this.pas < 7 || (Math.abs(v - ref) > 7 && String(v).length !== String(ref).length)) this.sur = 0; // le score a changé de taille : on ne le connaît pas encore
    this.ref = this.lit = v; this.essai = null; this.frais = false; if (this.vieux && !this.vieux.doute && !(this.pas === 1 && this.reste(v))) this.vieux = null; return v;
  }
  // Tableau de mauvaise qualité, lecture pas tout à fait sûre (flou) : ce qui est normal attend un peu, tout le reste longtemps. Trois images sûres, et on n'attend plus
  flou(v, c) { const d = v - ((this.ref === null ? c.compte : this.ref) || 0); return d > 0 && d <= Math.max(1, this.pas) ? (this.pas === 1 ? 4000 : 3000) : 20000; }
  repart(v) { this.oublie(); this.ref = this.lit = v; this.frais = false; } // le tableau est reparti de zéro
  certain(v) { this.repart(v); this.sur = 60000; } // l'appli a raison
}

// Le score. c : { compte: celui de l'appli, zero: les deux sont à 0, fini: l'écran FIN DU MATCH est passé, fige: depuis longtemps, ou le tableau est déjà remis à zéro }
function delaiScore(v, s, c) {
  const base = (c.fini || s.ref === null ? c.compte : s.ref) || 0, d = v - base, doute = traits(v, base);
  const retour = s.avant && v >= s.avant.v && v <= s.avant.v + 7; // la table a tapé un mauvais nombre, et le corrige
  // Le score final ne bouge plus, sauf le tout dernier panier : validé, refusé, ou donné à l'autre équipe
  if (c.fini && (c.fige || !v || !(d > 0 && d <= 7))) return c.fige || !v ? null : retour ? [4000, 6] : d < 0 && d >= -3 && !doute ? [8000, 6] : null;
  const cache = doute || chiffre(v, base);
  // Premier regard : quelqu'un cache peut-être un chiffre (27 → 7), et l'appli ne connaît pas encore le score. Dès qu'elle le connaît, un panier de plus passe comme d'habitude
  if (s.ref === null && s.frais && !(base && cache) && !(base > 9 && d > 0 && d <= 7)) return [5000, 6];
  if (d > 0 && d <= 7) return doute && [...String(v)].filter((x, i) => x !== String(base)[i]).length < 2 ? [d > 3 ? 20000 : 3000, 6] : [0, 3]; // 88 → 92 : personne ne cache deux chiffres de cette façon
  if (retour) return [4000, 6];
  if (s.ref === null && !(base && cache)) return [0, 3]; // nouveau match : ce tableau, on le lit déjà
  if (d > 7) return [doute ? 20000 : 4000, 6]; // retard rattrapé
  if (d >= -3) return [doute ? 10000 : 4000, 6]; // panier refusé
  if (s.ref !== null && s.sur < 5000) return [cache ? 10000 : 4000, 6]; // à peine vu, déjà contredit
  if (s.sur < 20000 || c.zero || !cache) return [20000, 6];
  return doute ? [45000, 6] : null; // un score ne perd pas un chiffre tout seul
}
function delaiPeriode(v, s, c) {
  const ref = c.fini ? c.compte : s.ref;
  if (ref === null) return traits(v, c.compte) ? [20000, 6] : [0, 3]; // premier regard : le 3 de l'appli, à moitié caché, se lit 1
  if (v === ref + 1) return [0, 3];
  if (c.fini) return null;
  return v < ref && c.zero ? [4000, 6] : traits(v, ref) ? null : [8000, 6];
}
// Une faute de plus passe vite. near : le numéro du joueur sanctionné est allumé à côté, ce chiffre est peut-être son compte à lui
function delaiFaute(v, s, c) {
  const base = (s.ref === null ? c.compte : s.ref) || 0, doute = (s.ref === null ? base > 0 : s.lit === base) && traits(v, base);
  if (v === base + 1) return c.near || doute ? [4000, 6] : [1500, 3];
  if (c.conf < 1 && !c.flou) return null;
  if (doute && (v > base || (!c.zero && !c.neuf))) return [s.ref === null || v === base - 1 ? 20000 : 120000, 6]; // au bout de deux minutes, le tableau a toujours raison
  return [c.near ? 20000 : 8000, 6];
}

// Les fautes des deux équipes. Une case éteinte veut dire « 0 »... ou que quelqu'un est devant : on ne remet un compte à zéro
// que si les deux cases s'éteignent ensemble et que le tableau vient de repartir (0-0 au score, chrono qui a sauté, période qui a changé).
const COTES = ['home', 'away'], flou = (x) => !!(x && x.traits && x.conf < 1); // lu trait par trait (voir traits.js), sans être tout à fait sûr
class Fautes {
  constructor() { this.home = new Suivi(delaiFaute, 1); this.away = new Suivi(delaiFaute, 1); this.oublie(); }
  oublie() { for (const k of COTES) this[k].oublie(); this.noir = {}; this.remis = null; }
  nouveauMatch(now) { for (const k of COTES) this[k].vieillit(now, 20000); this.remis = null; }
  // remis { at, suite } : le tableau est reparti de zéro avant l'appli, ce qu'il montre est donc déjà de la nouvelle période. suite : on l'a vu continuer.
  // Sinon les cases étaient peut-être seulement cachées : l'ancien compte peut revenir. lue : la période se lit sur le tableau, elle change donc à peu près en même temps
  nouvellePeriode(now, lue) {
    const { remis } = this, vu = remis && now - remis.at < (lue && remis.suite ? 120000 : 600000);
    for (const k of COTES) if (vu && remis.suite) this[k].oublie(); else { this[k].vieillit(now, Infinity); if (vu && this[k].vieux) this[k].vieux.reparti = true; }
    this.remis = null;
  }
  revient() { for (const k of COTES) this[k].revient(); this.remis = null; }
  // r : { home, away }, la lecture de chaque case. c : { compte: { home, away }, lisible, joue, zero, neuf } → { home?, away? } à appliquer
  lu(r, now, c) {
    const vieux = COTES.map((k) => this[k].vieux);
    if (c.joue) this.jeu = now; c = { ...c, chrono: now - this.jeu < 1800000 }; // chrono : on sait quand le jeu tourne
    const out = {}, { noir } = this, neuf = c.zero || c.neuf, dure = (k) => (noir[k] ? now - noir[k].debut : 0);
    for (const k of COTES) {
      const x = r[k] || {};
      if (x.off && c.lisible) noir[k] = { debut: noir[k] ? noir[k].debut : now, fin: now };
      else if (x.ok || !c.lisible || (noir[k] && now - noir[k].fin > TROU)) noir[k] = null;
    }
    const deux = Math.min(dure('home'), dure('away'));
    if (deux >= (neuf ? 5000 : 20000)) { for (const k of COTES) if (this[k].vieux) this[k].vieux.reparti = true; if (c.compte.home + c.compte.away) this.remis = { at: now }; }
    for (const k of COTES) {
      const x = r[k] || {}, s = this[k], { ref, avant } = s, compte = c.compte[k], autre = k === 'home' ? 'away' : 'home';
      const v = s.lu(x.ok ? x.value : null, now, { ...c, neuf: neuf || (this.remis && now - this.remis.at < 60000), compte, near: x.near, conf: x.conf, flou: flou(x) });
      if (v !== null) {
        out[k] = v;
        if (v < ref - 1 && !(avant && v >= avant.v)) this.remis = { at: now, suite: true }; // plusieurs fautes de moins sans que ce soit une correction : le tableau est reparti
        else if (this.remis) { if (v > ref + 1) this.remis = null; else this.remis.suite = true; }
      } else if (x.ok) { if (this.remis && !this.remis.suite && x.value && x.value === s.ref) this.remis = null; } // l'ancien compte est revenu : la case était seulement cachée
      else if (!compte) { if (dure(k) >= 5000) { s.ref = 0; s.lit = null; } }
      else if (s.ref !== 0) {
        const reparti = dure(k) >= 8000 && ((neuf && deux >= 8000) || (this.remis && now - this.remis.at < 60000 && (neuf || this.remis.suite)));
        const annulee = compte === 1 && s.lit === 1 && s.sur < 30000 && dure(k) >= 20000 && !(c.compte[autre] && noir[autre]); // la toute première faute, à peine vue, reprise par la table
        if (reparti || annulee) { s.ref = out[k] = 0; s.lit = s.essai = null; }
      }
    }
    COTES.forEach((k, i) => { const a = this[COTES[1 - i]].vieux; if (a && vieux[i] && !this[k].vieux && !vieux[i].l.includes(this[k].vu.v)) a.reparti = true; }); // une case est repartie de zéro : l'autre aussi
    return out;
  }
}

// Tout le tableau, image après image
class Tableau {
  constructor() { this.home = new Suivi(delaiScore, 7); this.away = new Suivi(delaiScore, 7); this.period = new Suivi(delaiPeriode, 0); this.fautes = new Fautes(); this.oublie(); }
  // chrono : { v : dernière lecture, sec, at : dernière lecture sûre, haut : avant le décompte d'un temps mort } ; neuf : moment où le tableau est reparti ;
  // chute : les deux scores sont retombés tout en bas { debut, n, zero : 0-0 a été vu } ; vide : images à 0-0 depuis FIN DU MATCH ;
  // apres : le jeu est reparti après FIN DU MATCH, on ne sait pas encore si c'est le même match ; depart : dernière fois à 0-0, une fois le tableau reparti ; slot : période des fautes
  oublie() { for (const f of [...COTES, 'period']) this[f].oublie(); for (const f of COTES) this[f].frais = true; this.fautes.oublie(); this.chrono = {}; this.neuf = -Infinity; this.slot = this.chute = null; this.vide = 0; this.fin = this.apres = false; this.depart = -Infinity; }
  nouveauMatch(now) {
    if (now - this.depart < 300000) for (const f of [...COTES, 'period', 'fautes']) this[f].oublie(); // créé après le coup d'envoi : le tableau montre déjà le nouveau match
    else { for (const f of [...COTES, 'period']) this[f].vieillit(now, 5000); this.fautes.nouveauMatch(now); }
    this.slot = this.chute = null; this.fin = this.apres = false; this.depart = -Infinity;
  }
  revient() { for (const f of [...COTES, 'period', 'fautes']) this[f].revient(); this.slot = this.chute = null; } // nouveau match annulé
  // vu : la lecture de chaque nombre. m : l'appli en ce moment { home, away, period, sec : son chrono, joue, fini : heure de fin, pause, fautes(période) → { slot, home, away } ou null }
  // → ce qui doit changer : { clock?, home?, away?, period?, fautes: { home?, away? }, zero : les deux scores sont à 0, lisible : le score se lit, repart : un autre match }
  lu(vu, now, m) {
    const n = (f) => (vu[f] && vu[f].ok ? vu[f].value : null), recent = (f) => (n(f) === null && this[f].vu && now - this[f].vu.at < TROU ? this[f].vu.v : n(f)); // un tableau scintille à l'image
    const marque = COTES.filter((f) => vu[f]), lus = marque.map(recent), lisible = lus.every((v) => v !== null), zero = lisible && !!lus.length && lus.every((v) => v === 0);
    if (!m.fini || !(m.home + m.away)) this.vide = 0; else if (zero) this.vide++;
    if (zero && (this.vide >= 3 || this.depart > 0)) this.depart = now;
    const out = { fautes: {}, zero, lisible }, c = { zero, fini: !!m.fini, fige: !!m.fini && (now - m.fini > 180000 || this.vide >= 3), joue: m.joue };
    if (vu.clock) this.temps(n('clock'), now, out, m.sec, flou(vu.clock));
    // Le jeu repart après FIN DU MATCH : le même match continue (au moins un score colle), ou un autre commence (les deux changent ensemble)
    if (m.fini) this.fin = true; else if (this.fin) { this.fin = false; this.apres = true; for (const f of COTES) this[f].certain(m[f]); }
    const deux = !m.fini && lisible && lus.length === 2, colle = deux ? lus.filter((v, i) => v >= m[marque[i]] && v <= m[marque[i]] + 7).length : 0;
    if (colle === 2 || lus.length < 2) this.apres = false;
    // Remise à zéro : on voit 0-0, puis les deux scores passent en une fois. Au volley, le premier point arrive parfois tout de suite
    const autre = this.apres && deux && !colle;
    if (autre || (deux && lus.every((v, i) => v <= 3 && v < m[marque[i]]))) {
      const x = this.chute = this.chute || { debut: now, n: 0 }; x.n++; x.zero = x.zero || zero || autre;
      if (x.zero && x.n >= 6 && now - x.debut >= (zero || autre ? 4000 : 15000)) { this.chute = null; this.apres = false; this.depart = now; out.repart = true; COTES.forEach((f, i) => { this[f].repart(lus[i]); out[f] = lus[i]; }); }
    } else this.chute = null;
    const premier = this.period.ref === null;
    for (const f of [...COTES, 'period']) {
      if (out[f] !== undefined || (f !== 'period' && this.apres && !colle)) continue;
      const v = vu[f] ? this[f].lu(f === 'period' && !(n(f) >= 1) ? null : n(f), now, { ...c, compte: m[f], flou: flou(vu[f]) }) : null;
      if (v !== null) { out[f] = v; if (f === 'period') this.neuf = now; }
    }
    const f = m.fautes(m.pause || out.period === undefined ? m.period : out.period); if (!f) return out;
    if (out.period !== undefined && premier) this.fautes.oublie(); // appli lancée en plein match : ces fautes sont bien celles de cette période
    else if (this.slot !== null && f.slot > this.slot) this.fautes.nouvellePeriode(now, this.period.ref !== null); else if (f.slot < this.slot) this.fautes.revient(); // période avancée par erreur, puis remise
    this.slot = f.slot;
    const r = vu.homeFouls || vu.awayFouls ? this.fautes.lu({ home: vu.homeFouls, away: vu.awayFouls }, now, { compte: f, lisible, zero, neuf: now - this.neuf < 60000, joue: m.joue }) : {};
    if (!m.fini) out.fautes = r;
    return out;
  }
  // Le chrono change sans arrêt : deux lectures cohérentes à la suite suffisent. S'il saute, c'est une nouvelle période ou une pause ;
  // sauf s'il tombe d'un coup sous 1:30 puis revient où il était : le tableau décomptait un temps mort.
  // Et si ce qu'il montre n'est peut-être qu'un morceau de l'heure attendue, quelqu'un est devant : on attend (il continue tout seul dans l'appli). Au bout de 45 secondes, le tableau a raison.
  // Au premier regard, l'heure attendue est celle de l'appli (sec), à dix secondes près ; et deux chiffres sans « : », loin d'elle, sont peut-être ceux d'une heure dont les minutes sont cachées
  // Lecture pas tout à fait sûre (doute) : tant qu'elle suit l'heure attendue, elle passe ; si elle saute, il lui faut trois secondes d'accord avec elle-même
  temps(v, now, out, sec, doute) {
    const c = this.chrono, reste = () => (c.at ? resteHeure(v, c.sec, c.dix, (now - c.at) / 1000) : !(Math.abs(v.seconds - sec) < 11) && (v.format === 'ss' || (sec !== undefined && resteHeure(v, sec, false, 10))));
    if (v) c.cache = reste() ? c.cache || now : 0; const suite = v && c.v && Math.abs(v.seconds - c.v.seconds) <= 1.5; if (!suite) c.debut = now;
    const bond = v && doute && (c.at ? Math.abs(v.seconds - c.sec) > (now - c.at) / 1000 + 3 : !(Math.abs(v.seconds - sec) < 11));
    if (suite && !(c.cache && now - c.cache < 45000) && !(bond && now - c.debut < 3000)) {
      const saut = c.at ? v.seconds - c.sec : 0, passe = (now - c.at) / 1000;
      if (saut < -passe - 3 && v.seconds <= 90) c.haut = c.sec;
      else if (Math.abs(saut) > passe + 90) { if (!(saut > 0 && v.seconds <= c.haut + 2)) this.neuf = now; c.haut = -1; }
      c.sec = v.seconds; c.at = now; c.dix = v.format === 'tenths'; c.cache = 0; out.clock = v;
    }
    c.v = v;
  }
}
module.exports = { Suivi, Fautes, Tableau, delaiScore, delaiPeriode };
