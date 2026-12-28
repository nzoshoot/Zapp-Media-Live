// La preuve par les nombres : retrouvés sans rien savoir de la salle, tombent-ils pile là où elle dit qu'ils sont ? Oui : c'est bien ce tableau, bien placé, et sa lumière est apprise.
const o = require('../src/ocr'), g = require('./gymnase'), { MATCH, AVANT, photo, ailleurs, jour, pousse } = require('./camera');
const results = []; const check = (n, c, e = '') => { results.push(!!c); console.log((c ? '✓ ' : '✗ ') + n + (e ? ` — ${e}` : '')); };
const noms = Object.keys(g.FORMES), trois = ['home', 'away', 'clock'];
// une salle réglée par l'assistant, à 0-0
const salles = noms.map((nom, k) => { const c = ailleurs(g.hasard(900 + k)), b = o.warp(photo(nom, AVANT, c, k, { graine: k }), c), z = o.autoDetect(b).filter((f) => f.guess !== 'none').map((f) => ({ id: f.guess, field: f.guess, kind: f.guess === 'clock' ? 'clock' : 'score', ...f.zone, samples: [] })), a = o.apprend(b, z); for (const q of z) Object.assign(q, a[q.id]); return z; });
const lus = (b, zones, e) => { const l = o.readZones(b, zones); return trois.map((f) => { const z = zones.find((x) => x.field === f), r = l[z.id]; return !r.ok ? 'rate' : r.text === e[f].replace(/[:.]/, '') ? 'juste' : 'faux'; }); };

const place = { place: true }, teintes = (nom) => trois.map((f) => g.FORMES[nom].cases[f].col), memes = (a, b) => teintes(a).every((c, i) => c === teintes(b)[i]);
const t = { n: 0, oui: 0, autre: 0, colle: 0, faux: 0, pousse: 0, pfaux: 0, couleur: 0 };
for (let k = 0; k < noms.length; k++) for (let i = 0; i < 3; i++) {
  const r = g.hasard(6000 + k * 50 + i), c = ailleurs(r), e = MATCH[(i + k) % 5], im = photo(noms[k], e, c, k, { ...jour(r), graine: i }), b = o.warp(im, c), vus = o.nombres(b);
  for (let s = 0; s < noms.length; s++) { const p = o.preuve(b, salles[s], { vus }); if (s === k) { t.n++; if (p) t.oui++; } else { t.autre++; if (p) { t.colle++; if (!memes(noms[s], noms[k])) t.couleur++; if (lus(b, salles[s], e).includes('faux')) t.faux++; } } }
  const b2 = o.warp(im, pousse(c, r, 1.5)); if (o.preuve(b2, salles[k])) { t.pousse++; if (lus(b2, salles[k], e).includes('faux')) t.pfaux++; } // les coins ne sont plus au bon endroit
}
// Une salle réglée par l'ancienne version, et la caméra a glissé sur le côté depuis : les cadres tombent un chiffre plus loin, « 27 » se lit « 2 »
{ const n = { oui: 0, faux: 0, n: 0, dit: [] }; for (let k = 0; k < noms.length; k++) for (const [i, [home, away, clock]] of [['23', '27', '1:58'], ['31', '34', '9:33'], ['66', '73', '4:12'], ['88', '71', '45.3']].entries()) { const c = ailleurs(g.hasard(8300 + k * 10 + i)), e = { ...MATCH[0], home, away, clock }, im = photo(noms[k], e, c, k, { graine: i }), z = salles[k].find((z) => z.field === 'home'), pas = 0.62 * z.h * g.HAUT / g.LARGE, L = (a, b, f) => a.map((v, j) => v + (b[j] - v) * f); // pas : la largeur d'un chiffre, en part du tableau
  for (let s = -14; s <= 14; s += 2) { const f = s / 10 * pas, d = [L(c[0], c[1], f), L(c[0], c[1], 1 + f), L(c[3], c[2], 1 + f), L(c[3], c[2], f)], b = o.warp(im, d), p = o.preuve(b, salles[k]); n.n++; if (!p) continue; n.oui++; const faux = lus(b, salles[k].map((q) => ({ ...q, ...p[q.id] })), e).slice(0, 2).includes('faux'); if (faux) { n.faux++; n.dit.push(`${noms[k]} ${home}-${away} à ${s / 10}`); } } }
  check('Cadres décalés d’un chiffre : jamais prouvé avec un score faux', !n.faux && n.oui >= 4 * noms.length, `prouvé ${n.oui}/${n.n}, ${n.faux} faux · ${n.dit.slice(0, 12).join(' · ')}`); }
check('Bonne salle, bien placée : les nombres le prouvent', t.oui >= 0.95 * t.n, `${t.oui}/${t.n}`);
check('Autre salle : jamais prouvé avec un nombre faux', !t.faux && t.colle < 0.2 * t.autre, `${t.colle}/${t.autre} (mêmes tableaux), ${t.faux} faux`);
check('Chiffres d’une autre couleur : ce n’est pas cette salle', !t.couleur, `${t.couleur} prises pour une autre`);
check('Coins décalés : jamais prouvé avec un nombre faux', !t.pfaux, `${t.pousse} prouvés, ${t.pfaux} faux`);

// L'image est bien plus sombre qu'au réglage : la lumière est réapprise, et tout se relit
for (const force of [0.45, 0.35]) {
  const n = { p: 0, n: 0, juste: 0, faux: 0, avant: 0 };
  for (let k = 0; k < noms.length; k++) for (let i = 0; i < 2; i++) {
    const r = g.hasard(7000 + k * 50 + i), c = ailleurs(r), plus = { lumiere: 1.5 * force, flou: 1, graine: i }, vue = (e, j) => o.warp(photo(noms[k], e, c, k, { ...plus, graine: j }), c), p = o.preuve(vue(MATCH[i], i), salles[k]); n.n++; if (!p) continue; n.p++;
    for (let j = 0; j < 2; j++) { const e = MATCH[(i + j + 1) % 5], b = vue(e, 9 + j); for (const x of lus(b, salles[k].map((z) => ({ ...z, ...p[z.id] })), e)) n[x] = (n[x] || 0) + 1; n.avant += lus(b, salles[k], e).filter((x) => x === 'juste').length; }
  }
  check(`Image à ${Math.round(force * 100)} % de la lumière du réglage : réapprise`, n.p >= 0.8 * n.n && n.juste >= 0.95 * 6 * n.p && !n.faux, `prouvé ${n.p}/${n.n}, puis ${n.juste}/${6 * n.p} justes (${n.avant} sans réapprendre), ${n.faux} faux`);
}
// Une tête devant le milieu du chrono. On sait déjà où est le tableau : le score suffit pour réapprendre la lumière. Sinon il faut les trois
{ const n = { oui: 0, tout: 0, faux: 0, n: 0 }; for (const nom of ['gymnase', 'trois', 'compact']) for (let i = 0; i < 3; i++) { const k = noms.indexOf(nom), r = g.hasard(8000 + k * 10 + i), c = ailleurs(r), q = g.FORMES[nom].cases.clock.x, L = c[2][0] - c[3][0], x = c[3][0] + (q[1][0] - 20) / g.LARGE * L, e = MATCH[i], b = o.warp(photo(nom, e, c, k, { devant: [[x, c[3][1] - 0.5 * (c[3][1] - c[0][1]), (q[2][0] + q[2][1] - q[1][0] + 40) / g.LARGE * L, 0.5 * (c[3][1] - c[0][1]), [30, 30, 32]]], graine: i }), c), p = o.preuve(b, salles[k], place); n.n++; if (p) { n.oui++; n.faux += lus(b, salles[k].map((z) => ({ ...z, ...p[z.id] })), e).slice(0, 2).filter((x) => x !== 'juste').length; } if (o.preuve(b, salles[k])) n.tout++; } check('Chrono caché : le score suffit', n.oui >= n.n - 1 && !n.tout && !n.faux, `prouvé ${n.oui}/${n.n}, ${n.tout} quand on ne sait pas où il est`); }
{ let n = 0, oui = 0; for (const [home, away] of [['12', '19'], ['113', '107'], ['16', '100'], ['1', '11']]) { const k = noms.indexOf('gauche'), c = ailleurs(g.hasard(8100 + n)), b = o.warp(photo('gauche', { ...MATCH[0], home, away }, c, k, { graine: n }), c); n++; if (o.preuve(b, salles[k])) oui++; } check('Scores calés à gauche, qui commencent par un 1 : prouvé', oui === n, `${oui}/${n}`); }
// Réglée sur une photo de la dernière minute : le chrono y montrait des dixièmes, « 45.3 », un peu plus à gauche. Le bord droit de son cadre ne dit donc rien de sa place
{ let n = 0, oui = 0; for (const nom of noms) { const k = noms.indexOf(nom), c = ailleurs(g.hasard(8200 + k)), b = o.warp(photo(nom, { ...MATCH[0], clock: '45.3' }, c, k, { graine: k }), c), z = o.autoDetect(b).filter((f) => trois.includes(f.guess)).map((f) => ({ id: f.guess, field: f.guess, kind: f.guess === 'clock' ? 'clock' : 'score', ...f.zone, samples: [] })), a = o.apprend(b, z), l = o.readZones(b, z); for (const q of z) Object.assign(q, a[q.id], q.id === 'clock' && l.clock.ok && l.clock.value.format === 'tenths' && { dixiemes: true }); for (const i of nom === 'gauche' ? [] : [1, 2]) { const c = ailleurs(g.hasard(8250 + 10 * k + i)); n++; if (o.preuve(o.warp(photo(nom, MATCH[i], c, k, { graine: i }), c), z)) oui++; } } check('Réglée pendant la dernière minute (45.3) : prouvé aussi', oui >= n - 1, `${oui}/${n}`); }
// Cadres dessinés à la main (mode expert) : l'appli ne sait pas les retrouver seule, leurs chiffres doivent au moins se lire
{ const c = g.COINS, b = o.warp(photo('compact', MATCH[1], c, 1), c), main = salles[noms.indexOf('compact')].map(({ id, field, kind, x, y, w, h }) => ({ id, field, kind, x, y, w, h, color: '', join: 0.04, samples: [] })), vide = o.warp(photo('ligne', MATCH[1], c, 1), c); check('Cadres dessinés à la main : prouvé si tout se lit', o.preuve(b, main) && !o.preuve(vide, main)); }
const ok = results.every(Boolean); console.log(ok ? `\nPREUVE OK (${results.length} vérifications)` : '\nPREUVE KO'); process.exit(ok ? 0 : 1);
