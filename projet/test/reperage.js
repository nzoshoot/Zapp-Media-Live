// Retrouver le tableau : d'un match à l'autre, la caméra n'est jamais posée au même endroit, et pendant le match elle peut recevoir un coup.
// L'appli compare l'image avec la photo prise au réglage de la salle. Mieux vaut « pas trouvé » qu'une mauvaise place : des cadres décalés liraient n'importe quoi.
const g = require('./gymnase'), rep = require('../src/reperage'), c = require('./camera'), { MATCH, photo, ecart, ailleurs, reglee, lit, jour, tout } = c;
const results = [], check = (n, ok, d = '') => { results.push(!!ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };
function essais(noms, parSalle, graine) { // chaque salle, la caméra posée ailleurs, un autre jour
  const t = { n: 0, trouve: 0, pire: 0, loin: 0, juste: 0, faux: 0, rate: 0, dit: [] };
  noms.forEach((nom, k) => { const s = reglee(nom, graine + k, g.place({ angle: -8 + 5 * k, large: 0.5 }));
    for (let i = 0; i < parSalle; i++) {
      const r = g.hasard(graine * 1000 + k * 100 + i), c = ailleurs(r), e = MATCH[(i + k) % MATCH.length], im = photo(nom, e, c, graine + k, { ...jour(r), graine: i + 50 }), x = tout(rep.cherche(s.modele, rep.vue(im))); t.n++; if (!x) { t.dit.push(`${nom} ${i} pas trouvé`); continue; }
      const d = ecart(x.coins, c); t.trouve++; t.pire = Math.max(t.pire, d); if (d > 1) { t.loin++; t.dit.push(`${nom} ${i} à ${d.toFixed(1)} %`); } const l = lit(im, x.coins, s, e); for (const q of ['juste', 'faux', 'rate']) t[q] += l[q]; if (l.faux) t.dit.push(`${nom} ${i} lu faux`);
    } });
  return t;
}
{
  const t = essais(['gymnase', 'penche', 'trois', 'gymnase'], 6, 11), dit = `${t.trouve}/${t.n}, au pire à ${t.pire.toFixed(2)} % · ${t.juste} nombres justes, ${t.rate} non lus, ${t.faux} faux · ${t.dit.join(' · ')}`;
  check('Caméra posée ailleurs dans la salle : le tableau est retrouvé, au bon endroit', t.trouve === t.n && t.pire < 0.6, dit);
  check('… et tous ses nombres se lisent', !t.faux && t.juste >= 0.97 * 4 * t.n, dit);
}
{ // banderole, rideau, tableau suspendu loin du mur
  let n = 0, pire = 0; const dit = []; for (const [k, nom] of [[0, 'gymnase'], [5, 'penche'], [6, 'trois'], [7, 'gauche']]) { const s = reglee(nom, k, ailleurs(g.hasard(900 + k)));
    for (let i = 0; i < 8; i++) { const r = g.hasard(5000 + k * 100 + i), c = ailleurs(r), im = photo(nom, MATCH[(k + i) % 5], c, 40 + k, { ...jour(r), graine: i }), x = tout(rep.cherche(s.modele, rep.vue(im))), d = x ? ecart(x.coins, c) : 99; n++; if (d < 0.6) pire = Math.max(pire, d); else dit.push(`${nom} ${i} ${x ? `à ${d.toFixed(1)} %` : 'pas trouvé'}`); } }
  check('Autour du tableau, tout a changé : retrouvé quand même', !dit.length, `${n - dit.length}/${n}, au pire à ${pire.toFixed(2)} % ${dit.join(' · ')}`);
}
{
  const t = essais(['compact', 'serre', 'ligne', 'etroit'], 6, 23), dit = `${t.trouve}/${t.n}, au pire à ${t.pire.toFixed(2)} % · ${t.juste} nombres justes, ${t.rate} non lus, ${t.faux} faux · ${t.dit.join(' · ')}`;
  check('Tableau sans aucune inscription : retrouvé presque toujours, au bon endroit', t.trouve >= 0.8 * t.n && t.pire < 1, dit); check('… jamais lu faux', !t.faux, dit);
}
{ // salle préparée chez soi : la photo du téléphone est prise en gros plan, la caméra du match est tout au fond de la salle
  const dit = []; let n = 0, pire = 0; for (const [k, nom] of ['gymnase', 'penche', 'trois', 'compact', 'etroit'].entries()) {
    const gros = g.place({ angle: -8 + 4 * k, haut: 6, large: 0.94, cy: 0.48, format: 4 / 3 }), m = rep.modele(photo(nom, MATCH[4], gros, 70 + k, { w: 1200, h: 900 }), gros, g.cadres(g.FORMES[nom], MATCH[4])), c = g.place({ angle: 12 - 6 * k, haut: 9, large: 0.18 + 0.01 * k, cx: 0.34 + 0.08 * k, cy: 0.35 });
    const x = tout(rep.cherche(m, rep.vue(photo(nom, MATCH[k], c, 70 + k, { ...jour(g.hasard(700 + k)), w: 1920, h: 1080 })))), d = x ? ecart(x.coins, c) : 99; n++; if (d < 1) pire = Math.max(pire, d); else dit.push(`${nom} ${x ? `à ${d.toFixed(1)} %` : 'pas trouvé'}`); }
  check('Photo prise de tout près, caméra au fond de la salle : retrouvé aussi', !dit.length, `${n - dit.length}/${n}, au pire à ${pire.toFixed(2)} % ${dit.join(' · ')}`);
}
{ // un mur clair et coloré ressemble à une LED allumée : le bord du tableau ne doit pas paraître plus épais dans le direct que sur la photo du réglage
  const dit = []; let n = 0, pire = 0; for (const [k, nom] of ['compact', 'serre', 'etroit'].entries()) for (const mur of [3, 7, 14, 16, 20, 30]) {
    const r = g.hasard(mur * 41 + k), s = reglee(nom, mur, g.place({ angle: -14 + 28 * r(), haut: 5 + 8 * r(), large: 0.4 + 0.3 * r(), roulis: 1 })); let c = s.coins;
    for (let i = 0; i < 3; i++) { const x = rep.suit(s.modele, rep.vue(photo(nom, MATCH[i], s.coins, mur, { ...jour(r), parallaxe: [0, 0], graine: i }), 480), c, !i), d = x ? ecart(x.coins, s.coins) : 99; n++; if (x) { c = x.coins; pire = Math.max(pire, d); } if (d > 0.6) dit.push(`${nom} mur ${mur} ${x ? `à ${d.toFixed(1)} %` : 'perdu'}`); } }
  check('Caméra fixe, tableau sans inscriptions : il est suivi sans jamais glisser, quel que soit le mur', !dit.length, `${n - dit.length}/${n}, au pire à ${pire.toFixed(2)} % ${dit.join(' · ')}`);
}
{ // la moitié gauche du tableau colle, la droite est à côté : une place trouvée doit être bonne partout avant d'être crue
  const s = reglee('penche', 5, ailleurs(g.hasard(905))), dit = []; for (const [i, faux] of [[1, [[0.181, 0.026], [0.958, 0.022], [0.894, 0.888], [0.207, 0.739]]], [3, [[0.28, 0.315], [0.713, 0.249], [0.689, 0.657], [0.304, 0.734]]]]) {
    const r = g.hasard(5500 + i), c = ailleurs(r), x = rep.suit(s.modele, rep.vue(photo('penche', MATCH[i % 5], c, 45, { ...jour(r), graine: i }), 480), faux, true); if (x && ecart(x.coins, c) > 1) dit.push(`à ${ecart(x.coins, c).toFixed(1)} %`); }
  check('Une place à moitié fausse n’est jamais confirmée', !dit.length, dit.join(' · '));
}
const SALLES = c.quatre();
{ // un autre tableau, à la même place ou ailleurs : ce n'est pas lui
  let n = 0; const dit = []; for (const s of SALLES.slice(0, 2)) for (const a of ['compact', 'ligne', 'serre']) { const im = photo(a, MATCH[0], s.coins, 60 + n, { graine: n }); n++; if (rep.suit(s.modele, rep.vue(im, 480), s.coins) || tout(rep.cherche(s.modele, rep.vue(im)))) dit.push(`${a} pris pour ${s.nom}`); }
  check('Un autre tableau : pas reconnu', !dit.length, `${n - dit.length}/${n} ${dit.join(' · ')}`);
}
{ // pendant qu'il cherche, le direct continue : chronos, boutons, téléphone
  const s = SALLES[0], v = rep.vue(photo('gymnase', MATCH[0], ailleurs(g.hasard(3)), s.salle)), temps = []; let r, t = process.hrtime.bigint(); const gen = rep.cherche(s.modele, v); do { r = gen.next(); const u = process.hrtime.bigint(); temps.push(Number(u - t) / 1e6); t = u; } while (!r.done);
  const total = temps.reduce((a, b) => a + b, 0), long = Math.max(...temps); check('La recherche se fait par petits morceaux', temps.length >= 20 && long < Math.max(60, total / 5), `${temps.length} morceaux, le plus long ${long.toFixed(0)} ms sur ${total.toFixed(0)}`);
}
const ok = results.every(Boolean); console.log(ok ? `\nREPÉRAGE OK (${results.length} vérifications)` : '\nREPÉRAGE KO'); process.exitCode = ok ? 0 : 1;
