'use strict';
// Essai D : la couleur des équipes, choisie en préparant un match sur le Stream Deck. L'appli, l'antenne et les touches changent ensemble.
// Avec une appli plus ancienne (APPLI=<dossier>), les mêmes touches passent par la fiche de l'équipe.
const zlib = require('zlib'), { APPLI } = require('./ou'), { equipe } = require('../src/touches'), ANCIENNE = !require('fs').existsSync(APPLI + '/src/couleurs.js');
function pixel(png, x, y) { // la couleur d'un point d'une touche
  let p = 8, w = 0, n = 4; const L = []; while (p < png.length) { const t = png.readUInt32BE(p), nom = png.toString('latin1', p + 4, p + 8), d = png.subarray(p + 8, p + 8 + t); if (nom === 'IHDR') { w = d.readUInt32BE(0); n = { 2: 3, 6: 4 }[d[9]]; } if (nom === 'IDAT') L.push(d); p += 12 + t; }
  const b = zlib.inflateSync(Buffer.concat(L)), l = w * n + 1, X = x * w / 144 | 0, Y = y * w / 144 | 0; let haut = Buffer.alloc(l), r = null;
  for (let j = 0; j <= Y; j++) { r = Buffer.from(b.subarray(j * l, j * l + l)); for (let i = 1; i < l; i++) { const g = i > n ? r[i - n] : 0, u = haut[i], v = i > n ? haut[i - n] : 0, a = g + u - v, q = [0, g, u, (g + u) >> 1, Math.abs(a - g) <= Math.abs(a - u) && Math.abs(a - g) <= Math.abs(a - v) ? g : Math.abs(a - u) <= Math.abs(a - v) ? u : v][r[0]]; r[i] = (r[i] + q) & 255; } haut = r; }
  return [...r.subarray(1 + X * n, 1 + X * n + 3)];
}
const loin = (a, h) => Math.max(...[1, 3, 5].map((i, k) => Math.abs(a[k] - parseInt(h.slice(i, i + 2), 16))));
require('./outils').essai(ANCIENNE ? 'vd-ancienne' : 'vd', Number(process.env.BASE || 9293), {}, async ({ D, E, voit, dit, garde, dodo }) => {
  const eq = (id) => E().teams.find((t) => t.id === id), teinte = (i, h) => D.touches[i] && loin(pixel(D.touches[i], 20, 3), equipe(h)[0]) <= 6, suit = (n, i, h) => voit(n, () => teinte(i, h), 2500);
  const C = ['Blanc', 'Gris', 'Noir', 'Rouge', 'Bordeaux', 'Orange', 'Jaune', 'Vert', 'Sapin', 'Turquoise', 'Ciel', 'Bleu', 'Marine', 'Violet', 'Rose'], touche = (nom) => 8 + C.indexOf(nom), CLUB = 23, avant = { ...eq('t1') };
  await D.appuie(29); await dodo(200); await D.appuie(2); await dodo(200); await D.appuie(8 + Object.keys(E().sports).indexOf('basket')); await dodo(200); await D.appuie(8); await dodo(200); await D.appuie(8);
  await suit('C’EST PRÊT : l’équipe à domicile à ses couleurs', 10, '#C8102E'); await suit('et l’équipe extérieure', 12, '#0B6E4F'); await suit('COULEUR, juste en dessous, à la couleur de l’équipe', 18, '#C8102E'); await suit('et de l’autre côté', 20, '#0B6E4F'); await garde('C’est prêt');
  await D.appuie(18); await suit('COULEUR ouvre les quinze teintes', touche('Turquoise'), '#14B8B0'); await voit('la couleur exacte du club est au bout, cochée', () => loin(pixel(D.touches[CLUB], 72, 5), '#FFD43B') <= 6 && loin(pixel(D.touches[CLUB], 20, 16), equipe('#C8102E')[0]) <= 12); await suit('les deux équipes restent en vue', 4, '#0B6E4F'); const repere = D.touches[2]; await D.appuie(4); await voit('un repère bleu dit quelle équipe on change', () => loin(pixel(D.touches[2], 20, 3), '#3C86FF') <= 6 && !D.touches[2].equals(repere)); await D.appuie(3); await dodo(200); await garde('Couleurs, domicile');
  let t0 = Date.now(); await D.appuie(touche('Blanc')); await voit('BLANC : l’équipe change dans l’appli', () => eq('t1').color.toUpperCase() === '#FFFFFF'); await suit('la touche de l’équipe devient blanche, sur C’EST PRÊT', 10, '#FFFFFF'); dit(Date.now() - t0 < 1500, 'en moins d’une seconde et demie', Date.now() - t0 + ' ms');
  dit(E().match.home.color.toUpperCase() === '#FFFFFF', 'l’antenne aussi', E().match.home.color); await garde('Domicile en blanc');
  dit(eq('t1').name === avant.name && eq('t1').short === avant.short && eq('t1').logo === avant.logo && (eq('t1').place || '') === (avant.place || ''), 'le nom, le logo et la salle ne bougent pas');
  await D.poste('teamSave', { team: { ...eq('t2'), color: '#6B2FB8' } }); await suit('changée sur le téléphone : la touche suit toute seule', 12, '#6B2FB8');
  await D.appuie(20); await dodo(250); await D.appuie(touche('Gris')); await voit('extérieur en gris', () => eq('t2').color.toUpperCase() === '#9AA3B2'); await D.poste('teamSave', { team: { ...eq('t2'), color: '#F2F4F8' } });
  await suit('deux couleurs trop proches : la touche jaune prévient', 19, '#FFDB57'); await garde('Trop proches'); await D.appuie(19); await suit('elle ouvre les couleurs de l’équipe extérieure', touche('Marine'), '#12265C'); await garde('Couleurs, extérieur');
  await D.appuie(3); await dodo(250); await D.appuie(touche('Violet')); await voit('toucher l’autre équipe change de côté', () => eq('t1').color.toUpperCase() === '#6B2FB8'); await dodo(200); dit(!teinte(19, '#FFDB57'), 'plus d’alerte');
  if (!ANCIENNE) { await D.appuie(18); await dodo(250); await D.appuie(CLUB); await voit('CLUB : la couleur exacte revient', () => eq('t1').color.toUpperCase() === '#C8102E'); await suit('et sur la touche', 10, '#C8102E'); }
  const c1 = eq('t1').color; await D.appuie(18); await dodo(250); await D.appuie(0); await dodo(250); dit(teinte(10, c1) && eq('t1').color === c1, 'RETOUR ne change rien');
  await D.appuie(20); await dodo(250); await D.appuie(touche('Orange')); await voit('extérieur en orange', () => eq('t2').color.toUpperCase() === '#FF7A1A'); await dodo(200); await D.appuie(13); await voit('COMMENCER : nouveau match à ces couleurs', () => E().match.home.score === 0 && E().match.home.teamId === 't1' && E().match.away.color.toUpperCase() === '#FF7A1A'); await suit('le score du DIRECT est à la nouvelle couleur', 14, '#FF7A1A'); await garde('Direct');
  await D.poste('teamSave', { team: { ...eq('t2'), color: '#1FA54A' } }); await suit('changée pendant le match : les touches suivent', 21, '#1FA54A');
});
