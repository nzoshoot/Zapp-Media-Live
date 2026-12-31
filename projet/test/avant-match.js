// Le réglage se fait presque toujours avant le match : 0 à 0, fautes à zéro ou éteintes. C'est le moment où un tableau montre le moins ses chiffres.
// Sur les mauvais tableaux, vus de loin et avec une corde devant : un nombre trouvé doit être le bon, au bon endroit. Un nombre qu'on ne trouve pas se place à la main
const g = require('./gymnase'), ocr = require('../src/ocr'), results = [], check = (n, ok, d = '') => { results.push(ok); console.log((ok ? '✓' : '✗') + ' ' + n + (d ? ' (' + d + ')' : '')); };
const AVANT = { home: '0', away: '0', period: '1', clock: '10:00', homeFouls: '0', awayFouls: '0' }, CAS = { 'tout à zéro': AVANT, 'fautes éteintes': { ...AVANT, homeFouls: '', awayFouls: '' }, 'début du match': { ...AVANT, home: '8', away: '9', clock: '8:32', homeFouls: '1' } };
const OU = Object.fromEntries(g.cadres(g.FORMES.basdegamme, AVANT).map((z) => [z.field, [z.x + z.w / 2, z.y + z.h / 2]])); Object.assign(OU, { homeFouls: OU.homeFouls || [0.165, 0.24], awayFouls: OU.awayFouls || [0.835, 0.24] });
function essaie(large, graine, textes) {
  const cam = g.petiteCamera(large, graine, { textes: {}, dur: graine % 2 }), im = ocr.decodeJpeg(Buffer.from(ocr.encodeJpeg(cam.image(textes, { k: 1 }), 82))), f = ocr.autoDetect(ocr.warp(im, cam.coins), { fouls: true }), r = { n: 0, juste: 0, faux: [], manque: [] };
  for (const [role, t] of Object.entries(textes)) {
    const x = f.find((x) => x.guess === role), c = x && x.zone; if (t) r.n++; else if (x && Math.abs(c.x + c.w / 2 - OU[role][0]) < 0.08) continue; // éteinte, mais trouvée à sa place : c'est bien elle
    if (!x) { if (t) r.manque.push(`${large}/${graine} ${role}`); continue; } const place = Math.abs(c.x + c.w / 2 - OU[role][0]) < 0.08 && Math.abs(c.y + c.h / 2 - OU[role][1]) < 0.1; if (t && place && (x.doute || String(x.text).replace(/[:.]/, '') === t.replace(':', ''))) r.juste++; else r.faux.push(`${large}/${graine} ${role} ${t || 'éteint'} → ${x.text}${place ? '' : ' ailleurs'}`);
  }
  return r;
}
const GRAINES = { 410: [1, 18, 21, 36, 40, 5, 12, 27], 340: [5, 9, 10, 19, 29, 37, 39, 14], 280: [4, 11, 21, 23, 31, 38, 39, 7] }, t0 = Date.now();
for (const [nom, textes] of Object.entries(CAS)) {
  const l = Object.entries(GRAINES).flatMap(([large, q]) => q.map((q) => essaie(Number(large), q, textes))), n = l.reduce((s, r) => s + r.n, 0), juste = l.reduce((s, r) => s + r.juste, 0), faux = l.flatMap((r) => r.faux);
  check(nom + ' : jamais un nombre à la place d’un autre', !faux.length, faux.slice(0, 6).join(', ')); check(nom + ' : presque tout est trouvé', juste >= 0.94 * n, juste + '/' + n + (juste < n ? ', sans ' + l.flatMap((r) => r.manque).slice(0, 8).join(', ') : ''));
}
console.log(results.every(Boolean) ? 'AVANT LE MATCH OK (' + results.length + ' vérifications)' : 'AVANT LE MATCH KO', Math.round((Date.now() - t0) / 1000) + ' s'); process.exit(results.every(Boolean) ? 0 : 1);
