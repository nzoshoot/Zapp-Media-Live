// Quand une lecture du tableau mérite-t-elle de passer à l'antenne ? Des films d'images lues, en temps simulé.
const { Suivi, Fautes, Tableau, delaiScore, delaiPeriode } = require('../src/suivi');
const results = [], check = (n, ok, d = '') => { results.push(!!ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };
const T0 = 1e9;
// Un nombre : [[lecture, secondes, contexte], ...] → ce qui passe à l'antenne, et combien de secondes après le début de cette lecture
function film(s, plans, fps = 4) {
  let t = s.t || T0; const out = [];
  for (const [v, sec, c] of plans) { const t0 = t; for (let i = 0; i < Math.round(sec * fps); i++, t += 1000 / fps) { const r = s.lu(typeof v === 'function' ? v(i) : v, t, { compte: s.c || 0, ...c }); if (r !== null) { out.push([r, (t - t0) / 1000]); if (!c || c.compte === undefined) s.c = r; } } }
  s.t = t; return out;
}
const vus = (l) => l.map(([v]) => v).join(' '), dit = (l) => l.map(([v, s]) => `${v} après ${s.toFixed(1)} s`).join(', ') || 'rien';

// ---------- Le score ----------
{
  const neuf = (v = 66) => { const s = new Suivi(delaiScore, 7); film(s, [[v, 30]]); return s; }; // un score bien installé
  const appli = (c) => Object.assign(new Suivi(delaiScore, 7), { c }); // premier regard : rien n'a encore été lu, l'appli est à c
  let r = film(appli(0), [[66, 8]]); check('Premier regard, l\'appli est encore à 0 : le score du tableau passe en 5 secondes', vus(r) === '66' && r[0][1] >= 4.5 && r[0][1] <= 5.5, dit(r));
  r = film(appli(0), [[6, 4], [26, 8]]); check('… car quelqu\'un est peut-être devant : « 26 » lu « 6 » ne passe pas', vus(r) === '26' && r[0][1] <= 5.5, dit(r)); r = film(appli(2), [[7, 4], [27, 8]]); check('… même si l\'appli est à 2', vus(r) === '27', dit(r));
  r = film(appli(0), [[2, 3], [7, 3], [27, 8]]); check('… un chiffre caché puis l\'autre : ni 2, ni 7', vus(r) === '27', dit(r));
  r = film(Object.assign(new Suivi(delaiPeriode, 0), { c: 3 }), [[1, 10], [3, 5]]); check('… la période non plus : « 3 » à moitié caché, lu « 1 », ne nous ramène pas à la première', !r.length, dit(r)); r = film(Object.assign(new Suivi(delaiPeriode, 0), { c: 1 }), [[3, 5]]); check('… mais appli lancée en troisième période : reprise tout de suite', vus(r) === '3' && r[0][1] <= 0.75, dit(r));
  r = film(appli(27), [[29, 5]]); check('… mais si l\'appli est à 27, un panier de plus passe comme d\'habitude', vus(r) === '29' && r[0][1] <= 0.75, dit(r)); r = film(appli(0), [[0, 5], [2, 2]]); check('… et le premier panier du match aussi', vus(r) === '2' && r[0][1] <= 0.75, dit(r));
  r = film(neuf(), [[68, 3], [71, 3], [72, 3]]); check('Paniers à 2, à 3 et lancer franc : trois images chacun', vus(r) === '68 71 72' && r.every(([, s]) => s <= 0.75), dit(r));
  r = film(neuf(), [[6, 60], [8, 60], [1, 60], [3, 60]]); check('Dizaine cachée quatre minutes pendant que le jeu continue (66, 68, 71, 73) : le score ne tombe jamais', !r.length, dit(r));
  r = film(neuf(), [[6, 30], [66, 5], [68, 2]]); check('… et tout reprend quand elle revient', vus(r) === '68', dit(r));
  r = film(neuf(88), [[83, 30], [33, 30]]); check('Un 8 à moitié caché ne devient pas un 3', !r.length, dit(r));
  r = film(neuf(59), [[54, 60]]); check('Correction de 5 points qui ressemble à un chiffre caché : suivie, mais en 45 secondes', vus(r) === '54' && r[0][1] > 40 && r[0][1] < 50, dit(r));
  r = film(neuf(104), [[99, 30]]); check('Correction de 104 à 99 : suivie en 20 secondes environ', vus(r) === '99' && r[0][1] < 25, dit(r));
  r = film(neuf(104), [[4, 60], [6, 60]]); check('… mais une centaine cachée ne fait pas tomber le score', !r.length, dit(r));
  r = film(neuf(30), [[37, 15], [30, 2]]); check('Un 0 à moitié caché quinze secondes ne devient pas un 7', !r.length, dit(r));
  r = film(neuf(78), [[79, 2], [78, 2]]); check('Un 8 à moitié caché deux secondes ne devient pas un 9', !r.length, dit(r));
  r = film(neuf(78), [[79, 6], [80, 2]]); check('Un vrai lancer franc de 78 à 79 : noté en moins de 4 secondes', vus(r) === '79 80' && r[0][1] < 4, dit(r));
  r = film(neuf(67), [[66, 6]]); check('La table retire un point : suivi en moins de 5 secondes', vus(r) === '66' && r[0][1] >= 3 && r[0][1] < 5, dit(r));
  r = film(neuf(66), [[65, 15]]); check('… et si un 6 à moitié caché peut se lire 5 : en moins de 12 secondes', vus(r) === '65' && r[0][1] > 8 && r[0][1] < 12, dit(r));
  r = film(neuf(), [[86, 2], [66, 5]]); check('Un score qui bondit deux secondes : rien', !r.length, dit(r));
  r = film(neuf(), [[86, 8], [66, 8]]); check('Faute de frappe de la table, puis corrigée : suivie dans les deux sens', vus(r) === '86 66' && r.every(([, s]) => s < 5), dit(r));
  r = film(neuf(19), [[32, 6], [24, 2], [26, 6]]); check('… même si le jeu continue pendant la correction', vus(r) === '32 26' && r[1][1] < 4, dit(r));
  r = film(neuf(2), [[12, 6], [14, 5], [4, 6]]); check('… même après un panier de plus, et avec un chiffre de moins', vus(r) === '12 14 4' && r[2][1] < 5, dit(r));
  r = film(neuf(45), [[58, 120], [48, 8], [50, 7], [51, 8]]); check('Correction tardive de la table, le jeu continue : suivie en 20 secondes environ', vus(r) === '58 51' && r[1][1] < 8, dit(r));
  r = film(new Suivi(delaiScore, 7), [[166, 2], [66, 12]]); check('Premier regard gêné par un reflet, « 166 » deux secondes : seul 66 passe', vus(r) === '66' && r[0][1] < 12, dit(r));
  r = film(new Suivi(delaiScore, 7), [[66, 1], [6, 8], [66, 2]]); check('Dizaine cachée juste après le premier regard : le score ne tombe pas à 6', vus(r) === '66', dit(r));
  r = film(new Suivi(delaiScore, 7), [[48, 30], [60, 17], [50, 7], [0, 80], [54, 8]]); check('Dizaine cachée juste après une correction de la table : le score ne tombe pas à 0', vus(r) === '48 60 50 54', dit(r));
  r = film(new Suivi(delaiScore, 7), [[88, 30], [92, 6]]); check('Deux paniers pendant que le score était caché, 88 puis 92 : noté tout de suite', vus(r) === '88 92' && r[1][1] < 1.5, dit(r));
  r = film(new Suivi(delaiScore, 7), [[63, 30], [67, 10], [63, 5]]); check('Un 3 à moitié caché ressemble à un 7 : le score ne monte pas', vus(r) === '63', dit(r));
  r = film(new Suivi(delaiScore, 7), [[97, 1], [66, 6]]); check('Premier regard mal lu une seconde : seul le bon score passe', vus(r) === '66' && r[0][1] <= 5.5, dit(r));
  r = film(neuf(), [[0, 120]]); check('Un seul score tombé à 0 : on n\'y croit pas', !r.length, dit(r));
  r = film(neuf(10), [[0, 15, { zero: true }], [10, 3]]); check('10-0, dizaine cachée quinze secondes : ce n\'est pas une remise à zéro', !r.length, dit(r));
  r = film(neuf(1), [[0, 6, { zero: true }]]); check('But refusé, 1-0 devient 0-0 : suivi en moins de 5 secondes', vus(r) === '0' && r[0][1] < 5, dit(r));
  let q = new Suivi(delaiScore, 7); q.c = 66; r = film(q, [[6, 12], [66, 3], [68, 2]]); check('PC relancé en plein match, dizaine cachée : le score gardé ne tombe pas', vus(r) === '68', dit(r));
  q = new Suivi(delaiScore, 7); q.c = 66; r = film(q, [[70, 2]]); check('PC relancé en plein match : le tableau est repris aussitôt', vus(r) === '70' && r[0][1] <= 0.75, dit(r));
  r = film(neuf(67), [[(i) => (i % 3 ? null : 66), 8]]); check('Correction vue une image sur trois : suivie quand même', vus(r) === '66', dit(r));
  r = film(neuf(), [[(i) => (i % 3 === 2 ? null : 68), 8]]); check('Changement rapide : il faut trois images de suite', !r.length, dit(r));
  r = film(neuf(67), [[66, 2], [null, 3], [66, 2.5]]); check('Lecture coupée trop longtemps : on repart de zéro', !r.length, dit(r));
  r = film(neuf(67), [[66, 2], [6, 3], [66, 2.5]]); check('… pareil si elle est coupée par un chiffre caché', !r.length, dit(r));
  // écran FIN DU MATCH : le score final ne bouge plus, sauf un dernier panier validé
  r = film(neuf(), [[0, 60, { zero: true, fini: true, compte: 66 }]]); check('Match fini : la remise à zéro ne touche pas au score final', !r.length, dit(r));
  r = film(neuf(), [[68, 5, { fini: true, compte: 66 }], [0, 30, { zero: true, fini: true, compte: 68 }]]); check('Match fini : un dernier panier validé compte encore', vus(r) === '68', dit(r));
  q = neuf(70); film(q, [[83, 6]]); r = film(q, [[73, 6, { fini: true, compte: 83 }]]); check('Match fini : la table corrige sa faute de frappe, le score final aussi', vus(r) === '73' && r[0][1] < 5, dit(r));
  r = film(neuf(70), [[68, 12, { fini: true, compte: 70 }]]); check('Match fini : le dernier panier est refusé après coup, le score final suit en moins de 10 secondes', vus(r) === '68' && r[0][1] > 6 && r[0][1] < 10, dit(r));
  r = film(neuf(68), [[66, 90, { fini: true, compte: 68 }]]); check('… sauf si ce n\'est peut-être qu\'un 8 à moitié caché', !r.length, dit(r));
  r = film(neuf(2), [[0, 90, { fini: true, compte: 2 }]]); check('… et un score final ne tombe jamais à 0', !r.length, dit(r));
  q = neuf(0); film(q, [[1, 6]]); r = film(q, [[0, 30, { fini: true, compte: 1, zero: true }]]); check('Match fini 1-0, tableau remis à zéro : le score final reste', !r.length, dit(r));
  r = film(neuf(0), [[1, 60, { fini: true, fige: true, compte: 0 }]]); check('Match fini depuis un moment : le premier but du match suivant ne compte pas', !r.length, dit(r));
  r = film(new Suivi(delaiScore, 7), [[0, 30, { zero: true, fini: true, compte: 66 }]]); check('Match fini, PC relancé : le score final reste', !r.length, dit(r));
  // nouveau match : le tableau montre encore l'ancien score
  let s = neuf(); s.vieillit(s.t, 5000); s.c = 0; r = film(s, [[66, 120], [0, 8, { zero: true }], [2, 3]]); check('Nouveau match : l\'ancien score encore affiché est ignoré, puis tout repart', vus(r) === '2' && r[0][1] <= 0.75, dit(r));
  s = neuf(2); s.vieillit(s.t, 5000); s.c = 0; r = film(s, [[2, 30], [2, 9, { joue: true }]]); check('Nouveau match créé après le coup d\'envoi : le score affiché est repris dès que le jeu tourne', vus(r) === '2' && r[0][1] > 4 && r[0][1] < 7, dit(r));
  s = neuf(); film(s, [[null, 90]]); s.vieillit(s.t, 5000); s.c = 0; r = film(s, [[66, 30]]); check('… même caché au moment où le nouveau match est créé', !r.length, dit(r));
  s = neuf(); film(s, [[null, 1200]]); s.vieillit(s.t, 5000); s.c = 0; r = film(s, [[66, 3]]); check('Score vu il y a vingt minutes : ce n\'est plus un souvenir', vus(r) === '66', dit(r));
  s = new Suivi(delaiPeriode, 0); film(s, [[4, 3]]); r = film(s, [[1, 60], [4, 2]]); check('Période : un 4 à moitié caché ne devient pas un 1', !r.length, dit(r));
  r = film(s, [[1, 6, { zero: true }]]); check('… mais un nouveau match au tableau (0-0) la ramène à 1', vus(r) === '1' && r[0][1] < 5, dit(r));
  film(s, [[2, 2], [3, 2]]); r = film(s, [[7, 60]]); check('… et un 3 à moitié lu ne devient pas un 7', !r.length, dit(r));
  s = new Suivi(delaiPeriode, 0); film(s, [[1, 2]]); r = film(s, [[2, 3], [1, 5], [2, 3], [1, 12]]); check('Période : la suivante passe vite, un retour en arrière doit durer', vus(r) === '2 1' && r[0][1] <= 0.75 && r[1][1] > 7, dit(r));
}

// ---------- Les fautes ----------
// Une case : 3 (chiffre), '' (éteinte), '?' (illisible), '3*' (numéro d'un joueur allumé à côté), '3~' (lecture douteuse)
const cas = (x) => { x = String(x); if (x === '') return { ok: false, off: true, value: null, near: false, conf: 0 }; const near = x.includes('*'), off = x[0] === '-', ok = /^\d/.test(x); return { ok, off, value: ok ? Number(x[0]) : null, near, conf: x.includes('~') ? 0.6 : 1 }; };
class Match { // l'appli autour : un compte par équipe, comme dans la vraie
  constructor(fps = 4) { this.f = new Fautes(); this.c = { home: 0, away: 0 }; this.t = T0; this.fps = fps; }
  montre(home, away, sec, c = {}) { // → ce qui change à l'antenne
    const out = [], t0 = this.t;
    for (let i = 0; i < Math.round(sec * this.fps); i++, this.t += 1000 / this.fps) { const x = (v) => cas(typeof v === 'function' ? v(i) : v), r = this.f.lu({ home: x(home), away: x(away) }, this.t, { lisible: true, joue: true, compte: this.c, ...c }); for (const [k, v] of Object.entries(r)) { this.c[k] = v; out.push([`${k === 'home' ? 'dom' : 'ext'} ${v}`, (this.t - t0) / 1000]); } }
    return out;
  }
  periode() { this.f.nouvellePeriode(this.t); this.c = { home: 0, away: 0 }; }
  nouveau() { this.f.nouveauMatch(this.t); this.c = { home: 0, away: 0 }; }
  get tx() { return `${this.c.home}-${this.c.away}`; }
}
const lance = (h, a, fps) => { const m = new Match(fps); m.montre(h || '', a || '', 12); return m; };
{
  let m = new Match(), r = [];
  for (const [h, a] of [[1, ''], [1, 1], [2, 1], [3, 1], [3, 2], [4, 2], [5, 2], [5, 3]]) { const x = m.montre(h, a, 6); r.push(...x); if (m.tx !== `${h || 0}-${a || 0}`) r.push(['RATÉ ' + m.tx, 99]); }
  check('Les fautes tombent une à une : chacune notée en moins de 2 secondes', r.length === 8 && r.every(([, s]) => s <= 2), dit(r));
  m = lance(3, 2); check('Appli lancée en plein match : 3 et 2 repris en moins de 10 secondes', m.tx === '3-2', m.tx);
  r = m.montre('', 2, 45); check('Quelqu\'un reste 45 secondes devant une case : le compte ne bouge pas', !r.length && m.tx === '3-2', dit(r));
  r = m.montre('', '', 60); check('Des spectateurs debout cachent les deux cases une minute : rien ne bouge', !r.length && m.tx === '3-2', `${dit(r)}, ${m.tx}`);
}
{ // un compte sûr : vu monter pendant cette période
  const sur = () => { const m = lance(2, 1); m.montre(3, 1, 4); m.montre(3, 2, 4); return m; };
  let m = sur(), r = m.montre('', '', 120); check('Cases cachées deux minutes, compte sûr : rien ne bouge', !r.length && m.tx === '3-2', `${dit(r)}, ${m.tx}`);
  r = m.montre(3, 2, 10); check('… et rien quand elles reviennent', !r.length, dit(r));
  m = sur(); r = m.montre((i) => (i % 2 ? '' : 4), 2, 5); check('LED qui clignotent à l\'image : la faute est notée', m.tx === '4-2' && r[0][1] <= 3, dit(r));
  m = sur(); r = m.montre((i) => (i % 3 ? '?' : 4), 2, 5); check('Une image lisible sur trois : la faute est notée', m.tx === '4-2', dit(r));
  m = sur(); r = m.montre(2, 2, 12); check('La table retire une faute : suivi en moins de 10 secondes', m.tx === '2-2' && r[0][1] >= 7 && r[0][1] < 10, dit(r));
  m = sur(); r = m.montre(7, 2, 5); check('Un chiffre bizarre pendant 5 secondes : rien', !r.length, dit(r));
  m = sur(); r = m.montre(1, 2, 60); check('Un 3 à moitié caché ne devient pas un 1', !r.length, dit(r));
  m = sur(); r = m.montre(1, '', 12, { neuf: true }); check('… mais une nouvelle période au tableau, si', m.tx === '1-0' && r.every(([, s]) => s < 10), `${dit(r)}, ${m.tx}`);
  m = new Match(); m.montre(0, 0, 12); r = [...m.montre(7, 0, 30), ...m.montre(1, 0, 3), ...m.montre(0, 0, 3)]; check('Un 0 à moitié caché ne devient ni un 7 ni un 1', !r.length, dit(r));
  r = m.montre(1, 0, 6); check('… et la première faute est notée en moins de 5 secondes', m.tx === '1-0' && r[0][1] < 5, dit(r));
  m = new Match(); m.montre('', '', 10); r = m.montre(7, 3, 10); check('Appli lancée pendant que les cases sont cachées : 7 et 3 repris quand elles reviennent', m.tx === '7-3', dit(r));
  m = sur(); r = m.montre('5~', 2, 60); check('Lecture douteuse, même longtemps : rien', !r.length, dit(r));
  m = sur(); r = m.montre('1*', 2, 12); r.push(...m.montre(4, 2, 4)); check('Les fautes d\'un joueur s\'affichent à la place, puis celles de l\'équipe : seule la bonne passe', vus(r) === 'dom 4', dit(r));
  m = sur(); r = m.montre('4*', 2, 8); check('Faute de plus avec le numéro du joueur à côté : notée en moins de 5 secondes', m.tx === '4-2' && r[0][1] < 5, dit(r));
  m = sur(); r = m.montre('?', '?', 60); check('Tableau illisible : rien', !r.length, dit(r));
  m = sur(); r = m.montre('', '', 30, { zero: true }); check('Tout le tableau remis à zéro, 0-0 au score : les fautes aussi', m.tx === '0-0' && r[0][1] < 10, dit(r));
  m = sur(); r = m.montre('', '', 60, { zero: true, lisible: false }); check('… mais pas si le score est illisible', !r.length, dit(r));
  // correction à la main : elle reste tant que le tableau ne change pas
  m = sur(); m.c.home = 5; r = m.montre(3, 2, 60); check('Compte corrigé à la main : il reste', !r.length && m.tx === '5-2', dit(r));
  r = m.montre(4, 2, 5); check('… puis suit le tableau dès qu\'il change', m.tx === '4-2', dit(r));
  m = sur(); m.c.home = 4; m.montre(3, 2, 6); r = m.montre(4, 2, 6); check('Faute notée à la main avant le tableau : pas comptée deux fois', !r.length && m.tx === '4-2', m.tx);
}
{ // première faute annulée par la table : 1 redevient éteint
  const m = lance('', 2); m.montre(1, 2, 5); let r = m.montre('', 2, 20); check('Case « 1 » éteinte 20 secondes : on attend', !r.length, dit(r)); r = m.montre('', 2, 20); check('Première faute annulée par la table : suivie', m.tx === '0-2', dit(r));
  const v = lance('', 2); v.montre(1, 2, 5); v.montre('', 2, 90, { lisible: false }); r = v.montre('', 2, 25); check('… même si le score était caché au même moment', v.tx === '0-2', `${dit(r)}, ${v.tx}`);
  let n = lance('', 2); n.montre(1, 2, 120); r = n.montre('', 2, 90); check('Première faute affichée depuis deux minutes, puis case cachée : elle reste', !r.length, dit(r));
  n = lance(1, 3); r = n.montre('', '', 90); check('1 et 3 cachés ensemble : ce n\'est pas une faute annulée', !r.length, dit(r));
}
// ---------- Changement de période ----------
for (const [nom, zero] of [['cases éteintes', ''], ['0 allumé', 0]]) {
  const m = lance(4, 4); m.montre(5, 4, 4); m.periode(); // la période change dans l'appli, le tableau montre encore l'ancienne
  let r = m.montre(5, 4, 120, { joue: false }); check(`Nouvelle période (${nom}) : les anciennes fautes encore affichées sont ignorées`, !r.length && m.tx === '0-0', dit(r));
  m.montre(zero, zero, 6); r = m.montre(1, zero, 6); check(`… et la première faute est notée tout de suite (${nom})`, m.tx === '1-0' && r[0][1] <= (zero === '' ? 2 : 4), dit(r)); // 0 → 1 : le temps d'être sûr que personne ne cache la moitié du 0
}
{
  let m = lance(1, 2); m.montre(1, 3, 4); m.periode(); m.montre('', '', 10, { neuf: true }); let r = m.montre(1, '', 4); check('Période finie avec 1 faute, puis première faute de la suivante : notée', m.tx === '1-0' && r[0][1] <= 2, dit(r));
  m = lance(1, 2); m.montre(1, 3, 4); m.periode(); m.montre('', '', 25); r = m.montre(1, '', 4); check('… même sans chrono lisible', m.tx === '1-0', dit(r));
  m = lance(4, 4); m.montre(5, 4, 4); m.periode(); r = [...m.montre('', 4, 3), ...m.montre(5, 4, 20)]; check('Quelqu\'un passe devant les anciennes fautes : elles ne reviennent pas', !r.length && m.tx === '0-0', dit(r));
  m = lance(4, 4); m.montre(5, 4, 4); r = m.montre('', '', 12, { neuf: true }); check('Période pas encore changée dans l\'appli, mais le chrono du tableau est reparti et les cases sont vides : 0-0', m.tx === '0-0' && r[0][1] < 10, `${dit(r)}, ${m.tx}`);
  m.montre(1, '', 10); m.periode(); r = m.montre(1, '', 5); check('Période changée en retard dans l\'appli : la faute déjà affichée est reprise', m.tx === '1-0' && r[0][1] <= 2, `${dit(r)}, ${m.tx}`);
  m = lance(4, 4); m.montre(5, 4, 4); m.montre('', '', 30); m.montre(1, '', 10); m.periode(); r = m.montre(1, '', 5); check('… même sans chrono lisible au tableau', m.tx === '1-0', `${dit(r)}, ${m.tx}`);
  // le décompte de la pause tourne avec les anciennes fautes, puis le tableau repart à zéro
  m = lance(4, 4); m.montre(5, 4, 4); m.periode(); m.montre(5, 4, 120); r = m.montre('', '', 12, { neuf: true }); check('Pause décomptée au tableau : jamais les anciennes fautes', !r.length && m.tx === '0-0', `${dit(r)}, ${m.tx}`);
  m.montre(1, '', 4); check('… et la suite est suivie', m.tx === '1-0', m.tx);
}
{ // le début du match, cases vides, n'est pas une remise à zéro : la période suivante ignore quand même les anciennes fautes
  let m = new Match(); m.montre('', '', 60); for (const [h, a] of [[1, ''], [1, 1], [2, 1], [3, 1], [4, 1]]) m.montre(h, a, 5); m.periode(); let r = m.montre(4, 1, 60); check('Deuxième période, fautes de la première encore affichées : ignorées', !r.length && m.tx === '0-0', `${dit(r)}, ${m.tx}`);
  m.montre('', '', 8, { neuf: true }); r = m.montre('', 1, 5); check('… puis une première faute, égale à l\'ancien compte : notée', m.tx === '0-1' && r[0][1] <= 2, `${dit(r)}, ${m.tx}`);
  m = lance(1, 2); m.montre(1, 3, 4); m.periode(); m.montre(0, 0, 8); r = m.montre(1, 0, 6); check('… pareil avec un 0 allumé', m.tx === '1-0' && r[0][1] < 5, `${dit(r)}, ${m.tx}`);
  m = lance(4, 1); m.montre(0, 0, 2); m.periode(); m.montre(0, 0, 20); r = m.montre(0, 1, 6); check('… même si le tableau est reparti juste avant l\'appli', m.tx === '0-1' && r[0][1] < 5, `${dit(r)}, ${m.tx}`);
  m = lance(4, 1); m.montre(0, 0, 2); m.periode(); r = m.montre(4, 1, 20); check('… et sans croire aux anciennes si elles reviennent', !r.length && m.tx === '0-0', `${dit(r)}, ${m.tx}`);
  m = lance(4, 7); m.montre('', 2, 12); m.montre('', 2, 30); r = m.tx; m.periode(); m.montre('', 2, 10); check('Le tableau est passé de 7 à 2 : il était déjà reparti, 2 reste après le changement de période', r === '0-2' && m.tx === '0-2', `${r}, ${m.tx}`);
  m = lance(2, 1); m.montre(1, 1, 12, { neuf: true }); for (const [h, a] of [[2, 1], [2, 2], [3, 2], [3, 3], [4, 3]]) m.montre(h, a, 300); m.montre('', '', 12, { neuf: true }); m.montre('1*', '', 2); m.periode(); r = m.montre('1*', '', 6); check('Première faute affichée pile au changement de période : notée', m.tx === '1-0', `${dit(r)}, ${m.tx}`);
  m = lance(2, 1); m.montre(1, 1, 12, { neuf: true }); for (const [h, a] of [[2, 1], [2, 2], [3, 2]]) m.montre(h, a, 100); m.periode(); r = m.montre(3, 2, 60); check('Faute retirée au début d\'une période : les suivantes ne passent pas à la période d\'après', !r.length && m.tx === '0-0', `${dit(r)}, ${m.tx}`);
  m = lance(4, 4); m.montre(5, 4, 4); m.periode(); m.montre('', '', 30, { joue: false }); r = m.montre(5, 4, 60, { joue: false }); check('Deux cases cachées pendant la pause, puis les anciennes fautes reviennent : ignorées', !r.length && m.tx === '0-0', `${dit(r)}, ${m.tx}`);
  m = lance(6, 6); m.montre('1*', '', 2); m.periode(); r = m.montre(1, '', 12); check('Première faute vue juste avant le changement de période dans l\'appli : notée', m.tx === '1-0' && r[0][1] < 8, `${dit(r)}, ${m.tx}`);
  m = lance(2, 4); m.periode(); m.montre(0, 0, 10); m.montre('?', 0, 30); r = m.montre(2, 0, 12); check('Deux fautes d\'un coup (la première était cachée), égales à l\'ancien compte : notées', m.tx === '2-0' && r[0][1] < 10, `${dit(r)}, ${m.tx}`);
  m = lance(2, 4); m.periode(); m.montre('', '', 30); m.montre('?', '', 30); r = m.montre(2, '', 60); check('… avec des cases éteintes : en moins d\'une minute de jeu', m.tx === '2-0' && r[0][1] > 30 && r[0][1] < 55, `${dit(r)}, ${m.tx}`);
  m = lance(4, 4); m.periode(); m.montre(0, 0, 12, { neuf: true }); r = m.montre(0, 7, 30, { neuf: true }); check('Nouvelle période, un 0 à moitié caché : toujours pas un 7', !r.length, dit(r));
  m = lance(7, 3); m.periode(); r = [...m.montre(1, 3, 50, { joue: false }), ...m.montre(7, 3, 60, { joue: false })]; check('Ancien 7 à moitié caché pendant la pause : ni un 1, ni un 7', !r.length && m.tx === '0-0', `${dit(r)}, ${m.tx}`);
  m = lance(7, 4); m.periode(); r = [...m.montre(1, 4, 300, { joue: false }), ...m.montre(7, 4, 60, { joue: false })]; check('… même pendant toute une mi-temps', !r.length && m.tx === '0-0', `${dit(r)}, ${m.tx}`);
  m = lance(7, 4); m.periode(); m.montre(1, 4, 25); r = m.montre(7, 4, 30); check('… et si la pause est décomptée au tableau, l\'ancien 7 ne revient jamais', !r.length, `${dit(r)}, ${m.tx}`);
  m = new Match(); m.montre(6, 4, 12, { joue: false }); m.periode(); r = m.montre(1, 4, 75, { joue: false }); check('Salle sans chrono lisible : la première faute est notée quand même, au bout d\'une minute', m.tx === '1-0' && r[0][1] > 55, `${dit(r)}, ${m.tx}`);
  m = lance(4, 3); m.montre('2*', 3, 2); m.periode(); r = [...m.montre('2*', 3, 8, { joue: false }), ...m.montre(5, 3, 60, { joue: false }), ...m.montre(5, 3, 15)]; check('Dernière faute au buzzer, son compte arrive après le changement de période : ignoré', !r.length && m.tx === '0-0', `${dit(r)}, ${m.tx}`);
  m = lance(4, 3); m.montre('', '', 3, { neuf: true }); m.montre(1, '', 12, { neuf: true }); r = m.tx; m.periode(); m.montre(1, '', 5); check('Appli en retard d\'une période, première faute très tôt : 1-0 avant comme après', r === '1-0' && m.tx === '1-0', `${r}, ${m.tx}`);
  m = lance(4, 3); m.montre('', '', 12, { neuf: true }); r = m.montre(4, 3, 12); const vu = m.tx; m.periode(); m.montre(4, 3, 60); check('Fausse remise à zéro (gens debout) : le compte revient, et ne passe pas à la période suivante', vu === '4-3' && m.tx === '0-0', `${vu}, ${m.tx}`);
}
{ // nouveau match
  let m = lance(5, 5); m.nouveau(); let r = m.montre(5, 5, 60, { joue: false }); check('Nouveau match, anciennes fautes encore affichées : ignorées', !r.length && m.tx === '0-0', dit(r));
  m = lance(1, ''); m.nouveau(); r = m.montre(1, '', 30); check('Nouveau match créé après le coup d\'envoi : la faute affichée est reprise', m.tx === '1-0' && r[0][1] < 25, dit(r));
  m = lance(3, 3); r = m.montre('', '', 12, { neuf: true, lisible: false }); check('Chrono reparti mais tableau illisible : rien', !r.length, dit(r));
  m = lance(2, 2); m.c = { home: 4, away: 2 }; m.montre(2, 2, 3); r = m.montre('', '', 5, { neuf: true }); m.c = { home: 4, away: 2 }; check('Quelques secondes de cases vides ne suffisent pas', !r.length, dit(r));
}
// ---------- Tout le tableau, comme dans la vraie boucle ----------
class Salle {
  constructor(m = {}) { this.T = new Tableau(); this.t = T0; this.tab = { home: 0, away: 0, period: 1, clock: 600, homeFouls: '', awayFouls: '' }; this.m = { home: 0, away: 0, period: 1, joue: false, fini: 0, f: [[], []], ...m }; }
  montre(plus, sec, { image = () => ({}), joue = this.m.joue } = {}) { // image(i) : ce qui diffère sur cette image-là
    const out = [], t0 = this.t, m = this.m; Object.assign(this.tab, plus); m.joue = joue;
    for (let i = 0; i < Math.round(sec * 4); i++, this.t += 250) {
      if (joue && this.tab.clock > 0) this.tab.clock -= 0.25;
      const x = { ...this.tab, ...image(i) }, n = (v) => (v === '?' ? { ok: false, value: null } : { ok: true, value: v }), s = Math.min(m.period, 4) - 1;
      const vu = { home: n(x.home), away: n(x.away), period: n(x.period), clock: x.clock === '?' ? { ok: false, value: null } : { ok: true, value: { seconds: Math.ceil(x.clock), format: 'min' } }, homeFouls: cas(x.homeFouls), awayFouls: cas(x.awayFouls) };
      const r = this.T.lu(vu, this.t, { home: m.home, away: m.away, period: m.period, joue, fini: m.fini, pause: false, fautes: (p) => { const k = Math.min(p, 4) - 1; return { slot: k, home: m.f[0][k] || 0, away: m.f[1][k] || 0 }; } });
      for (const f of ['home', 'away', 'period']) if (r[f] !== undefined) { m[f] = r[f]; out.push([`${f} ${r[f]}`, (this.t - t0) / 1000]); }
      const k = Math.min(m.period, 4) - 1; for (const [f, v] of Object.entries(r.fautes)) { m.f[f === 'home' ? 0 : 1][k] = v; out.push([`${f}F ${v}`, (this.t - t0) / 1000]); }
    }
    return out;
  }
  get tx() { const m = this.m, k = Math.min(m.period, 4) - 1; return `${m.home}-${m.away} P${m.period} f${m.f[0][k] || 0}-${m.f[1][k] || 0}`; }
}
{
  const scintille = (i) => (i % 5 === 0 ? { home: '?' } : i % 7 === 0 ? { away: '?', period: '?' } : {});
  let s = new Salle(); s.montre({ home: 20, away: 18, clock: 60, homeFouls: 4, awayFouls: 3 }, 12, { joue: true }); s.montre({}, 48); let r = s.montre({ period: 2, clock: 600, homeFouls: '', awayFouls: '' }, 12, { joue: false, image: scintille }); r.push(...s.montre({ homeFouls: 1 }, 5, { joue: true, image: scintille }));
  check('Tableau qui scintille à l\'image : nouvelle période et première faute suivies', s.tx === '20-18 P2 f1-0', `${dit(r)}, ${s.tx}`);
  s = new Salle(); s.montre({ home: 20, away: 18, clock: 60, homeFouls: 4, awayFouls: 3 }, 12, { joue: true }); s.montre({ clock: 600, homeFouls: '', awayFouls: '' }, 12, { joue: false, image: scintille }); check('… même si la période n\'a pas encore changé', s.tx === '20-18 P1 f0-0', s.tx);
  s = new Salle(); s.montre({ home: 20, away: 18, clock: 332, homeFouls: 4, awayFouls: 3 }, 12, { joue: true }); r = s.montre({ clock: 60, homeFouls: '', awayFouls: '' }, 20, { joue: true }); r.push(...s.montre({ clock: 320 }, 25, { joue: false }), ...s.montre({ homeFouls: 4, awayFouls: 3 }, 12)); check('Temps mort décompté au tableau, les deux cases cachées : le compte ne bouge pas', !r.length && s.tx === '20-18 P1 f4-3', `${dit(r)}, ${s.tx}`);
  s = new Salle(); s.montre({ home: 25, away: 23 }, 30); r = s.montre({ home: 0, away: 0 }, 2); r.push(...s.montre({ home: 1 }, 25)); check('Volley, nouveau set et premier point très vite : 1-0', s.tx.startsWith('1-0'), `${dit(r)}, ${s.tx}`);
  s = new Salle(); s.montre({ home: 66, away: 73 }, 30); s.montre({ home: 0, away: 0 }, 6, { image: scintille }); check('Remise à zéro sur un tableau qui scintille : suivie en moins de 6 secondes', s.tx.startsWith('0-0'), s.tx);
  s = new Salle(); s.montre({ home: 66, away: 73 }, 30); r = s.montre({ home: 0, away: 0 }, 6); check('Tableau remis à 0-0 : les deux scores suivent ensemble, en moins de 5 secondes', r.length === 2 && r.every(([, t]) => t >= 3 && t < 5) && r[0][1] === r[1][1], dit(r));
  s = new Salle(); s.montre({ home: 66, away: 73 }, 30); r = s.montre({ home: 0, away: 0 }, 2); r.push(...s.montre({ away: '?' }, 8)); check('Remise à zéro, une équipe cachée au même moment : jamais 0-73 à l\'antenne', !r.length && s.tx.startsWith('66-73'), `${dit(r)}, ${s.tx}`);
  r = s.montre({ away: 0 }, 6); check('… et 0-0 dès qu\'elle revient', s.tx.startsWith('0-0'), `${dit(r)}, ${s.tx}`);
  s = new Salle(); r = s.montre({ home: 50, away: 48, period: 3, homeFouls: 3, awayFouls: 2 }, 12); check('Appli lancée en plein 3e quart-temps : score, période et fautes repris en 12 secondes', s.tx === '50-48 P3 f3-2', `${dit(r)}, ${s.tx}`);
  s = new Salle(); s.montre({ home: 50, away: 48, period: '?', homeFouls: 3, awayFouls: 2 }, 12); s.m.period = 3; s.montre({}, 5); s.m.f[0][2] = 3; s.m.f[1][2] = 2; s.montre({}, 3); r = s.montre({ homeFouls: 4 }, 3); check('Période mise à la main en plein match, fautes corrigées à la main : la suivante est notée tout de suite', s.tx === '50-48 P3 f4-2', `${dit(r)}, ${s.tx}`);
  // le tableau est reparti, ou seulement caché ?
  s = new Salle(); s.montre({ home: 53, away: 36, clock: '?', homeFouls: 5, awayFouls: 8 }, 20); s.montre({ homeFouls: '', awayFouls: '' }, 25); s.montre({ period: 2 }, 5); r = s.montre({ homeFouls: 5, awayFouls: 8 }, 90);
  check('Fautes cachées juste avant la nouvelle période : l\'ancien compte ne revient pas', !r.length && s.tx === '53-36 P2 f0-0', `${dit(r)}, ${s.tx}`);
  s.montre({ homeFouls: '', awayFouls: '' }, 10); r = s.montre({ homeFouls: 1 }, 5, { joue: true }); check('… et la première faute est notée tout de suite', s.tx === '53-36 P2 f1-0' && r[0][1] < 3, `${dit(r)}, ${s.tx}`);
  s = new Salle(); s.montre({ home: 53, away: 36, clock: '?', homeFouls: 5, awayFouls: 4 }, 20); s.montre({ period: 2 }, 10); s.montre({ homeFouls: '', awayFouls: '' }, 30); s.montre({ homeFouls: 5, awayFouls: 1 }, 6); r = s.montre({ awayFouls: 4 }, 90);
  check('… même si on l\'a d\'abord vu à moitié : un 4 qui se lit 1', !r.length, `${dit(r)}, ${s.tx}`);
  s = new Salle(); s.montre({ home: 53, away: 36, clock: 30, homeFouls: 5, awayFouls: 3 }, 20, { joue: true }); s.montre({ period: 2, clock: 600 }, 10, { joue: false }); s.montre({ homeFouls: '', awayFouls: '' }, 30); r = s.montre({ homeFouls: 5, awayFouls: 1 }, 60);
  check('Pendant la pause, un 3 caché puis à moitié caché : aucune faute avant la reprise', !r.length, `${dit(r)}, ${s.tx}`);
  s = new Salle(); s.montre({ home: 96, away: 116, period: 2, clock: 60, homeFouls: 5, awayFouls: 2 }, 30, { joue: true }); s.montre({ home: '?', away: '?', period: '?', clock: '?', homeFouls: '?', awayFouls: '?' }, 40); r = s.montre({ home: 98, away: 121, period: 3, clock: 558, homeFouls: 0, awayFouls: 1 }, 14);
  check('Tableau caché pendant la reprise, une faute déjà sifflée : comptée en une dizaine de secondes', s.tx === '98-121 P3 f0-1', `${dit(r)}, ${s.tx}`);
  r = s.montre({ awayFouls: 2 }, 5, { joue: false }); check('… et la suivante tout de suite, même si elle égale l\'ancien compte', s.tx === '98-121 P3 f0-2', `${dit(r)}, ${s.tx}`);
  s = new Salle(); s.montre({ home: 53, away: 36, clock: 30, homeFouls: 6, awayFouls: 3 }, 20, { joue: true }); s.montre({ period: 2, clock: 600, homeFouls: '', awayFouls: '' }, 30, { joue: false }); s.montre({}, 20, { joue: true }); r = s.montre({ homeFouls: '1*' }, 6, { joue: false });
  check('Première faute sifflée, chrono arrêté : notée sans attendre la reprise', s.tx === '53-36 P2 f1-0' && r[0][1] <= 4.5, `${dit(r)}, ${s.tx}`);
  s = new Salle(); s.montre({ home: 50, away: 48, period: 3, homeFouls: 5, awayFouls: 4 }, 30, { joue: true }); s.montre({ homeFouls: 1, awayFouls: 0 }, 30); s.montre({ awayFouls: 1 }, 20); s.montre({ awayFouls: 2 }, 20); s.montre({ awayFouls: 3 }, 240);
  r = s.montre({ period: 4, clock: 600 }, 60, { joue: false }); r.push(...s.montre({}, 20, { joue: true })); check('Remise à zéro oubliée, faite en plein jeu : à la période suivante, l\'ancien compte ne revient pas non plus', s.tx === '50-48 P4 f0-0' && r.length === 1, `${dit(r)}, ${s.tx}`);
  s = new Salle(); s.montre({ home: 20, away: 18, homeFouls: 2, awayFouls: 1 }, 20, { joue: true }); s.montre({ homeFouls: 5 }, 12); s.montre({ homeFouls: 2 }, 12); r = s.montre({ period: 2, clock: 600 }, 60, { joue: false }); r.push(...s.montre({}, 20, { joue: true }));
  check('Compte de fautes corrigé par la table, puis nouvelle période : l\'ancien compte ne revient pas', s.tx === '20-18 P2 f0-0' && r.length === 1, `${dit(r)}, ${s.tx}`);
  s = new Salle(); s.montre({ home: 53, away: 36, clock: '?', homeFouls: 5, awayFouls: 8 }, 90); r = s.montre({ homeFouls: 0, awayFouls: 0 }, 20); check('La table remet les fautes à zéro, zéros allumés : les deux équipes suivent ensemble, même un 8', s.tx.endsWith('f0-0'), `${dit(r)}, ${s.tx}`);
  s = new Salle(); s.montre({ home: 53, away: 36, clock: '?', homeFouls: 0, awayFouls: 8 }, 90); r = s.montre({ awayFouls: 0 }, 100); check('Un 8 qui se lit 0 pendant 100 secondes, seul : on n\'y croit pas', !r.length, dit(r));
  r = s.montre({}, 40); check('… au bout de deux minutes, le tableau a raison', s.tx.endsWith('f0-0'), `${dit(r)}, ${s.tx}`);
  // après FIN DU MATCH, le jeu repart
  const ensemble = (l) => { const h = l.find(([x]) => x.startsWith('home ')), a = l.find(([x]) => x.startsWith('away ')); return !!h && !!a && h[1] === a[1]; };
  s = new Salle(); s.montre({ home: 50, away: 40, period: 4 }, 20); s.montre({ home: 0, away: 0 }, 8); Object.assign(s.m, { home: 50, away: 40, fini: s.t }); s.montre({}, 30); s.m.fini = 0;
  r = s.montre({ home: 2 }, 12); check('Match suivant sans « Nouveau match », premier panier très vite : les deux scores changent ensemble', s.tx.startsWith('2-0') && ensemble(r), `${dit(r)}, ${s.tx}`);
  s = new Salle(); s.montre({ home: 66, away: 66, period: 4 }, 20); s.m.fini = s.t; s.montre({}, 20); s.m.fini = 0; r = s.montre({ home: 6 }, 12); check('FIN DU MATCH par erreur, le jeu continue, dizaine cachée : rien ne bouge', !r.length, `${dit(r)}, ${s.tx}`);
  r = s.montre({ home: 68 }, 2); check('… et le panier suivant est noté tout de suite', s.tx.startsWith('68-66'), `${dit(r)}, ${s.tx}`);
  s = new Salle(); s.montre({ home: 5, away: 0 }, 20); s.m.fini = s.t; s.montre({ home: 0 }, 60); s.m.fini = 0; r = s.montre({}, 25); check('Match fini 5-0, puis match suivant à 0-0 : suivi', s.tx.startsWith('0-0'), `${dit(r)}, ${s.tx}`);
  // « Annuler » et retours en arrière : ce que le tableau montre est de nouveau d'actualité, et une correction à la main tient toujours
  s = new Salle(); s.montre({ home: 50, away: 48, period: 3, homeFouls: 3, awayFouls: 2 }, 15); s.m.home = 52; s.montre({}, 5); const gardé = JSON.stringify(s.m);
  s.T.nouveauMatch(s.t); Object.assign(s.m, { home: 0, away: 0, period: 1, f: [[], []] }); s.montre({}, 5); s.T.revient(); s.m = JSON.parse(gardé);
  r = s.montre({}, 20); check('Nouveau match annulé : tout revient, la correction à la main aussi', !r.length && s.tx === '52-48 P3 f3-2', `${dit(r)}, ${s.tx}`);
  r = s.montre({ home: 53, homeFouls: 4 }, 3); check('… et la suite est notée tout de suite', s.tx === '53-48 P3 f4-2', `${dit(r)}, ${s.tx}`);
  // « Nouveau match » appuyé après le coup d'envoi
  const nouveau = () => { s.T.nouveauMatch(s.t); Object.assign(s.m, { home: 0, away: 0, period: 1, f: [[], []], fini: 0 }); };
  s = new Salle(); s.montre({ home: 70, away: 66, period: 4, homeFouls: 5, awayFouls: 3 }, 20); s.montre({ home: 0, away: 0, period: 1, clock: 600, homeFouls: '', awayFouls: '' }, 60); s.montre({ home: 3 }, 20, { joue: true }); s.montre({ away: 2, homeFouls: 1 }, 10, { joue: false }); nouveau();
  r = s.montre({}, 3); check('Nouveau match créé juste après le coup d\'envoi : le score et les fautes du tableau sont repris aussitôt', s.tx === '3-2 P1 f1-0', `${dit(r)}, ${s.tx}`);
  s = new Salle(); s.montre({ home: 70, away: 66, period: 4 }, 20); s.m.fini = s.t; s.montre({ home: 0, away: 0, period: 1, clock: 600 }, 60); s.montre({ home: 3 }, 10, { joue: true }); s.montre({}, 5, { joue: false }); nouveau();
  r = s.montre({}, 3); check('… pareil après l\'écran FIN DU MATCH', s.tx === '3-0 P1 f0-0', `${dit(r)}, ${s.tx}`);
  s = new Salle(); s.montre({ home: 70, away: 66, period: 4 }, 20); s.montre({ home: 0, away: 0, period: 1, clock: 600 }, 60); s.montre({ home: 12, away: 9 }, 400, { joue: true }); nouveau();
  r = s.montre({}, 60, { joue: false }); check('… mais un match déjà joué reste du passé', !r.length, `${dit(r)}, ${s.tx}`);
  s = new Salle(); s.montre({ home: 50, away: 48, period: '?', homeFouls: 3, awayFouls: 2 }, 15); s.m.period = 2; s.montre({}, 5); s.m.period = 1; r = s.montre({}, 5); r.push(...s.montre({ awayFouls: 3 }, 3)); check('Période avancée par erreur, puis remise : la faute suivante est notée tout de suite', s.tx === '50-48 P1 f3-3', `${dit(r)}, ${s.tx}`);
  s = new Salle(); s.montre({ home: 70, away: 75 }, 30); r = s.montre({ home: 0, away: 2 }, 40); check('Deux scores à moitié cachés en même temps : rien ne bouge', !r.length, dit(r));
  s = new Salle(); s.montre({ home: 66, away: 73 }, 30); r = s.montre({ home: 0, away: 0 }, 3.5); s.m.fini = s.t; r.push(...s.montre({}, 60)); check('FIN DU MATCH appuyé juste après la remise à zéro : le score final reste', !r.length && s.tx.startsWith('66-73'), `${dit(r)}, ${s.tx}`);
  s = new Salle(); s.montre({ home: 66, away: 73 }, 30); s.m.fini = s.t; r = s.montre({ home: 68 }, 3); r.push(...s.montre({ home: 0, away: 0 }, 240), ...s.montre({ home: 2 }, 20)); check('Score final : dernier panier validé, puis plus rien, même au match suivant', s.tx.startsWith('68-73'), `${dit(r)}, ${s.tx}`);
  s = new Salle(); s.montre({ home: 220, away: 196 }, 30); s.m.fini = s.t; r = s.montre({ home: 218, away: 198 }, 12); check('Match fini : le dernier panier était pour l\'autre équipe, les deux scores suivent', s.tx.startsWith('218-198'), `${dit(r)}, ${s.tx}`);
  s = new Salle(); s.montre({ home: 2, away: 1 }, 30); s.m.fini = s.t; r = s.montre({ home: 0, away: 0 }, 5); r.push(...s.montre({ home: 1, away: 0 }, 30), ...s.montre({ home: 3, away: 1 }, 30)); check('Match fini 2-1, tableau remis à zéro puis essayé : le score final reste', !r.length && s.tx.startsWith('2-1'), `${dit(r)}, ${s.tx}`);
  s = new Salle(); s.montre({ home: 0, away: 0 }, 30); s.m.fini = s.t; r = s.montre({}, 20); r.push(...s.montre({ home: 1 }, 5)); check('Match fini 0-0, but validé après coup : noté', s.tx.startsWith('1-0'), `${dit(r)}, ${s.tx}`);
  s = new Salle(); s.montre({ home: 0, away: 0 }, 30); s.m.fini = s.t; s.montre({}, 240); r = s.montre({ home: 1 }, 20); check('… même après un 0-0', s.tx.startsWith('0-0'), `${dit(r)}, ${s.tx}`);
}
// ---------- Quelqu'un devant le chrono ----------
{ // « 4:12 » dont les minutes sont cachées se lit « 12 » : ce n'est pas une nouvelle heure. Le chrono de l'appli continue tout seul en attendant
  const texte = (v, dix) => (dix && v < 60 ? (Math.ceil(v * 10) / 10).toFixed(1) : `${Math.floor(Math.ceil(v) / 60)}:${String(Math.ceil(v) % 60).padStart(2, '0')}`);
  const lecture = (x) => { if (x === '?') return { ok: false, value: null }; const [m, q] = x.split(':'), value = x.includes('.') ? { seconds: Number(x), format: 'tenths' } : q === undefined ? { seconds: Number(x), format: 'ss' } : { seconds: m * 60 + Number(q), format: 'mmss' }; return { ok: true, value }; };
  class Chrono { // vrai : ce que montre le tableau, en secondes ; sens : -1 à rebours, 0 arrêté, 1 comme au foot ; appli(vrai) : l'heure de l'appli, quand rien n'a encore été lu
    constructor(vrai, sens, dix, appli) { Object.assign(this, { T: new Tableau(), t: T0, vrai, sens, dix, appli }); if (!appli) this.voit(5); }
    voit(sec, vu = (x) => x) { let faux = 0, vite = null; const t0 = this.t; for (let i = 0; i < sec * 4; i++, this.t += 250) { this.vrai = Math.max(0, this.vrai + this.sens / 4); const x = vu(texte(this.vrai, this.dix)), r = this.T.lu({ home: { ok: true, value: 10 }, away: { ok: true, value: 8 }, clock: lecture(x) }, this.t, { home: 10, away: 8, period: 1, sec: this.appli && this.appli(this.vrai), joue: !!this.sens, fini: 0, pause: false, fautes: () => null }); if (!r.clock) continue; if (Math.abs(r.clock.seconds - this.vrai) > 1.1) faux++; else if (vite === null) vite = (this.t - t0) / 1000; } return { faux, vite }; }
  }
  const cache = (n, vrai, sens, vu, sec = 20, dix) => { const c = new Chrono(vrai, sens, dix), a = c.voit(sec, vu), b = c.voit(3); check(n, !a.faux && !b.faux && b.vite !== null && b.vite <= 1, `${a.faux} faux, puis repris en ${b.vite} s`); };
  cache('Minutes du chrono cachées : « 4:12 » lu « 12 » ne passe pas à l\'antenne', 257, -1, (x) => x.split(':')[1]); cache('… un 8 à moitié caché : « 8:12 » lu « 3:12 » non plus', 497, -1, (x) => x.replace(/^8/, '3'));
  cache('… ni « 6:47 » lu « 17 », le milieu caché', 412, -1, (x) => '1' + x.slice(-1), 6); cache('… ni « 12:34 » lu « 2:34 », chrono qui monte', 749, 1, (x) => x.slice(1)); cache('… ni « 31.4 » lu « 1.4 », dernière minute', 36.4, -1, (x) => x.slice(1), 5, true); cache('… même chrono arrêté', 252, 0, (x) => x.split(':')[1], 40);
  const saute = (n, de, sens, a, max, sens2 = sens) => { const c = new Chrono(de, sens); c.vrai = a; c.sens = sens2; const r = c.voit(60); check(n, r.vite !== null && r.vite <= max, r.vite === null ? 'jamais' : `en ${r.vite} s`); };
  saute('Nouvelle période : 10:00 passe aussitôt', 0, 0, 600, 1); saute('Temps mort décompté : 1:00 aussi', 257, -1, 60, 1.5); saute('La table corrige 4:12 en 4:15 : aussi', 257, -1, 255, 1, 0); saute('Pause de 2:00 après la sirène : aussi', 0, 0, 120, 1, -1); saute('Le tableau a toujours raison, au bout d\'un moment : 10:00 devenu 1:00', 600, 0, 60, 50, 0);
  { const c = new Chrono(257, -1); c.vrai = 60; const r = c.voit(20, (x) => (x === '1:00' ? '60' : x.split(':')[1])); check('… même quand le tableau écrit « 60 », « 59 », sans « : »', r.vite !== null && r.vite <= 1.5, r.vite === null ? 'jamais' : `en ${r.vite} s`); }
  { const c = new Chrono(63, -1), r = c.voit(10, (x) => (x[0] === '0' ? x.split(':')[1] : x)); check('… et passer de 1:00 à « 59 » ne le gêne pas', !r.faux && Math.abs(c.T.chrono.sec - c.vrai) <= 1.1, `${r.faux} faux, ${c.T.chrono.sec} au lieu de ${c.vrai}`); }
  // Tout premier regard (salle tout juste reconnue, appli tout juste lancée) : rien n'a encore été lu, mais l'appli a sa propre heure
  const regard = (n, vrai, sens, vu, appli) => { const c = new Chrono(vrai, sens, false, appli), a = c.voit(20, vu), b = c.voit(3); check(n, !a.faux && !b.faux && b.vite !== null && b.vite <= 1, `${a.faux} faux, puis repris en ${b.vite} s`); };
  regard('Premier regard, minutes cachées : « 9:15 » lu « 15 » ne passe pas', 555, -1, (x) => x.split(':')[1], (v) => v + 5); regard('… même si l\'appli en est encore à 10:00', 555, -1, (x) => x.split(':')[1], () => 600);
  regard('… ni « 10:00 » lu « 0:00 », avant le coup d\'envoi', 600, 0, (x) => x.slice(1), () => 600); regard('… ni « 8:12 » lu « 3:12 »', 497, -1, (x) => x.replace(/^8/, '3'), (v) => v - 8);
  const pris = (n, vrai, vu, appli, min, max) => { const c = new Chrono(vrai, -1, false, appli), r = c.voit(58, vu); check(n, !r.faux && r.vite !== null && r.vite >= min && r.vite <= max, r.vite === null ? 'jamais' : `en ${r.vite} s`); };
  pris('Dernière minute écrite « 59 », « 58 », sans « : », appli encore à 10:00 : le chrono est pris en 45 secondes', 59, (x) => x.split(':')[1], () => 600, 40, 47); pris('… tout de suite si l\'appli en est au même point', 59, (x) => x.split(':')[1], (v) => v + 1, 0, 1); pris('Appli lancée en plein match, à 4:12, encore à 10:00 : le chrono est pris tout de suite', 252, (x) => x, () => 600, 0, 1);
  { const T = new Tableau(); let vu = null; for (let i = 0; i < 8 && !vu; i++) { const r = T.lu({ clock: lecture('0:12') }, T0 + i * 250, { home: 0, away: 0, period: 1, joue: false, fini: 0, pause: false, fautes: () => null }); vu = r.clock; } check('Appli lancée en plein match : le chrono est pris tout de suite', vu && vu.seconds === 12); }
}
{ // une image par seconde, ou dix : mêmes règles
  for (const fps of [1, 10]) { const m = lance(2, 1, fps), r = m.montre(3, 1, 6), x = m.montre(6, 1, 5); check(`${fps} image${fps > 1 ? 's' : ''} par seconde : une faute notée, un chiffre bizarre ignoré`, m.tx === '3-1' && r.length === 1 && !x.length, dit([...r, ...x])); }
}

// ---------- Tableau de mauvaise qualité, lu trait par trait : une lecture n'est pas toujours tout à fait sûre (conf < 1) ----------
{
  const neuf = (v = 66) => { const s = new Suivi(delaiScore, 7); film(s, [[v, 30]]); return s; }, F = { flou: true };
  let r = film(neuf(), [[68, 6, F]]); check('Lecture pas tout à fait sûre : un panier passe quand même, en trois secondes', vus(r) === '68' && r[0][1] >= 3 && r[0][1] < 4, dit(r));
  r = film(neuf(), [[68, 2.5, F], [66, 3]]); check('… mais pas s\'il disparaît avant', !r.length, dit(r));
  r = film(neuf(), [[68, 1, F], [68, 2]]); check('… et tout de suite dès qu\'elle est sûre', vus(r) === '68' && r[0][1] <= 0.75, dit(r));
  { const s = neuf(); let t = s.t, n = 0; for (let i = 0; i < 10; i++, t += 250) if (s.lu(68, t, { compte: 66, flou: i !== 4 }) !== null) n++; check('… une seule image sûre au milieu ne suffit pas', !n, `${n} fois`); }
  r = film(neuf(), [[86, 15, F], [66, 3]]); check('Un bond pas tout à fait sûr, quinze secondes : rien', !r.length, dit(r));
  r = film(neuf(), [[86, 30, F]]); check('… suivi au bout de vingt', vus(r) === '86' && r[0][1] >= 20 && r[0][1] < 21, dit(r));
  r = film(neuf(), [[65, 15, F], [66, 3]]); check('… pareil pour un point retiré', !r.length, dit(r));
  const p = () => { const s = Object.assign(new Suivi(delaiPeriode, 0), { c: 1 }); film(s, [[1, 5]]); return s; }; r = film(p(), [[2, 6, F]]); check('Période suivante pas tout à fait sûre : trois secondes', vus(r) === '2' && r[0][1] >= 3 && r[0][1] < 4, dit(r)); r = film(p(), [[4, 15, F], [1, 3]]); check('… un saut de 1 à 4 : rien avant vingt', !r.length, dit(r));
  // tout le tableau : la lecture dit elle-même si elle est sûre
  const lus = (l, traits = true) => { const T = new Tableau(), m = { home: 40, away: 38, period: 2, sec: 300, joue: true, fini: 0, pause: false, fautes: (p) => ({ slot: p, home: 2, away: 2 }) }, out = []; let t = T0; for (const [home, conf, sec] of l) for (let i = 0; i < sec * 4; i++, t += 250) { const z = (value, conf = 1) => ({ ok: true, value, conf, traits }), r = T.lu({ home: z(home, conf), away: z(38), period: z(2), homeFouls: z(2), awayFouls: z(2) }, t, m); if (r.home !== undefined) { m.home = r.home; out.push(r.home); } } return out.join(' '); };
  check('Le tableau entier suit la même règle', lus([[40, 1, 30], [42, 0.8, 2], [40, 1, 2]]) === '' && lus([[40, 1, 30], [42, 0.8, 5]]) === '42' && lus([[40, 1, 30], [42, 1, 1]]) === '42', [lus([[40, 1, 30], [42, 0.8, 2], [40, 1, 2]]), lus([[40, 1, 30], [42, 0.8, 5]]), lus([[40, 1, 30], [42, 1, 1]])].join(' / '));
  check('… et un beau tableau, lu par sa couleur, ne change rien à ses habitudes', lus([[40, 1, 30], [42, 0.8, 1]], false) === '42');
}
{
  const f = (x) => { const c = cas(x); return { ...c, traits: true, conf: String(x).includes('~') ? 0.8 : 1 }; }, joue = (l) => { const F = new Fautes(), c = { home: 0, away: 0 }, out = []; let t = T0; for (const [home, away, sec] of l) { const t0 = t; for (let i = 0; i < sec * 4; i++, t += 250) for (const [k, v] of Object.entries(F.lu({ home: f(home), away: f(away) }, t, { lisible: true, joue: true, compte: c }))) { c[k] = v; out.push([`${k === 'home' ? 'dom' : 'ext'} ${v}`, (t - t0) / 1000]); } } return out; };
  let r = joue([[2, 1, 12], ['3~', 1, 6]]).slice(-1); check('Une faute de plus, pas tout à fait sûre : quatre secondes', vus(r) === 'dom 3' && r[0][1] >= 4 && r[0][1] < 5, dit(r));
  r = joue([[2, 1, 12], ['3~', 1, 3], [2, 1, 3]]); check('… et rien si elle disparaît avant', !r.some(([v]) => v === 'dom 3'), dit(r));
  r = joue([[2, 1, 12], ['5~', 1, 15], [2, 1, 3]]); check('Un saut de 2 à 5, quinze secondes : rien', !r.some(([v]) => v === 'dom 5'), dit(r)); r = joue([[2, 1, 12], ['5~', 1, 25]]).slice(-1); check('… suivi au bout de vingt', vus(r) === 'dom 5' && r[0][1] >= 20 && r[0][1] < 21, dit(r));
}
{
  const heure = (l) => { const T = new Tableau(), out = []; let t = T0; for (const [de, conf, sec, sens = -1] of l) { const t0 = t; for (let i = 0; i < sec * 4; i++, t += 250) { const s = Math.floor(de + sens * i / 4), r = T.lu({ home: { ok: true, value: 10 }, away: { ok: true, value: 8 }, clock: { ok: true, traits: true, conf, value: { seconds: s, format: 'mmss' } } }, t, { home: 10, away: 8, period: 1, sec: 600, joue: true, fini: 0, pause: false, fautes: () => null }); if (r.clock) out.push([r.clock.seconds, (t - t0) / 1000]); } } return out; };
  let r = heure([[400, 1, 5], [395, 0.8, 5]]); check('Chrono pas tout à fait sûr, mais à la bonne heure : suivi seconde après seconde', r.filter(([s]) => s <= 394).length >= 16, String(r.length));
  r = heure([[400, 1, 5], [455, 0.8, 2], [393, 1, 2]]); check('… un saut de 6:35 à 7:35 pendant deux secondes : rien', !r.some(([s]) => s > 440), dit(r.filter(([s]) => s > 440))); r = heure([[400, 1, 5], [455, 0.8, 6]]).filter(([s]) => s > 440); check('… suivi au bout de trois', r.length && r[0][1] >= 3 && r[0][1] < 4, dit(r.slice(0, 1)));
}
const ok = results.every(Boolean); console.log(ok ? `\nPRUDENCE OK (${results.length} vérifications)` : '\nPRUDENCE KO'); process.exitCode = ok ? 0 : 1;
