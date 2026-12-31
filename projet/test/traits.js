// Les tableaux de mauvaise qualité : grosses LED délavées, éteintes bien visibles, une corde devant, une petite caméra loin et de biais.
// Tout trouver, tout lire, et au moindre doute ne rien dire. node test/traits.js [1 à 4 : une partie seulement]
const o = require('../src/ocr'), g = require('./gymnase'), fs = require('fs'), path = require('path');
const results = [], check = (n, ok, d = '') => { results.push(!!ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); }, partie = Number(process.argv[2]) || 0, si = (n, f) => { if (!partie || partie === n) f(); };
const E = (home, away, period, clock, homeFouls = '0', awayFouls = '0') => ({ home, away, period, clock, homeFouls, awayFouls }), ROLES = ['home', 'away', 'clock', 'period', 'homeFouls', 'awayFouls'], nu = (t) => String(t).replace(/[:.]/, '');
const vue = (im, coins) => o.warp(o.decodeJpeg(Buffer.from(o.encodeJpeg(im, 80))), coins);
const zonesDe = (l) => l.filter((f) => f.guess !== 'none').map((f) => ({ id: f.guess, field: f.guess, kind: f.guess === 'clock' ? 'clock' : 'score', ...f.zone }));
const regle = (cam, e = E('14', '21', '1', '9:45')) => o.autoDetect(vue(cam.image(e), cam.coins), { fouls: true });
// ce qui est lu : { juste, faux : [...], rien }. Une case éteinte veut dire « 0 faute » seulement quand les deux s'éteignent ensemble (voir suivi.js) ; ailleurs, elle ne dit rien
function compte(lu, e, n = { juste: 0, rien: 0, faux: [] }, k = '') { const zero = lu.homeFouls && lu.awayFouls && lu.homeFouls.off && lu.awayFouls.off; for (const [id, r] of Object.entries(lu)) { const veut = nu(e[id]), t = r.off ? (veut && !(zero && /Fouls/.test(id)) ? null : '') : r.ok ? r.text : null; if (t === null) n.rien++; else if (t === veut) n.juste++; else n.faux.push(`${k} ${id} ${t} au lieu de ${veut}`); } return n; }

// ---------- Tout trouver ----------
si(1, () => {
  for (const [large, graines] of [[410, [2, 3, 5, 6]], [340, [1, 2, 3, 6]], [280, [1, 3, 5, 7]]]) {
    const rates = []; for (const q of graines) { const cam = g.petiteCamera(large, q), e = [E('14', '21', '1', '9:45'), E('66', '73', '4', '4:12', '4', '1'), E('8', '0', '1', '6:47', '2', '0'), E('102', '98', '3', '10:00', '3', '5')][q % 4], l = regle(cam, e), d = Object.fromEntries(l.filter((f) => f.guess !== 'none').map((f) => [f.guess, f.text])); for (const r of ROLES) if (d[r] !== nu(e[r])) rates.push(`${q} : ${r} ${d[r]} au lieu de ${nu(e[r])}`); }
    check(`Un tableau de mauvaise qualité, large de ${large} points dans l'image : ses 6 nombres sont trouvés, chacun à sa place`, !rates.length, rates.join(' · '));
  }
});

// ---------- Tout lire, image après image ----------
si(2, () => {
  const n = { juste: 0, rien: 0, faux: [] }, r = g.hasard(5);
  for (const [large, q] of [[410, 2], [340, 3], [280, 5]]) { const cam = g.petiteCamera(large, q, { dur: 1 }), zones = zonesDe(regle(cam)); let s = [14, 21], f = [0, 0], t = 585;
    for (let k = 0; k < 40; k++) { s = s.map((v) => (v + (r() * 3 | 0)) % 130); if (k % 8 === 7) f = f.map((v) => (v + 1) % 6); t = (t + 540 - (r() * 90 | 0)) % 600; const e = E(String(s[0]), String(s[1]), String(1 + (k / 10 | 0)), `${t / 60 | 0}:${String(t % 60).padStart(2, '0')}`, ...f.map(String)); compte(o.readZones(vue(cam.image(e, { k: k + 2, jour: 0.85 + r() * 0.27 }), cam.coins), zones), e, n, `${large}/${k}`); } }
  const tout = n.juste + n.rien + n.faux.length; check('Pendant le match, aucun nombre faux', !n.faux.length && n.juste > 600, `${n.juste} justes, ${n.faux.length} faux${n.faux.length ? ' : ' + n.faux.slice(0, 5).join(' · ') : ''}`);
  check('… et plus de 95 % sont lus à chaque image', n.juste > 0.95 * tout, `${(n.juste / tout * 100).toFixed(1)} %`);
  const cam = g.petiteCamera(410, 3), zones = zonesDe(regle(cam)), voit = (e, k) => { const l = o.readZones(vue(cam.image(e, { k }), cam.coins), zones); return Object.fromEntries(Object.entries(l).map(([id, r]) => [id, r.off ? 0 : r.ok ? (id === 'clock' ? r.value.seconds : r.value) : null])); };
  const rates = []; for (const [k, [e, veut]] of [[E('0', '0', '1', '10:00'), [0, 0, 600, 1, 0, 0]], [E('104', '98', '4', '0:38', '5', '4'), [104, 98, 38, 4, 5, 4]], [E('88', '71', '4', '31.4', '4', '4'), [88, 71, 31.4, 4, 4, 4]], [E('9', '10', '2', '0:08', '', ''), [9, 10, 8, 2, 0, 0]], [E('111', '11', '1', '1:11', '1', '1'), [111, 11, 71, 1, 1, 1]], [E('77', '7', '4', '7:47', '1', '4'), [77, 7, 467, 4, 1, 4]]].entries()) { const l = voit(e, k + 3); ROLES.forEach((x, i) => { if (l[x] !== veut[i]) rates.push(`${JSON.stringify(e)} ${x} ${l[x]}`); }); }
  check('Début de match, moins d\'une minute, dixièmes, cases éteintes, que des 1 : tout est lu', !rates.length, rates.join(' · '));
});

// ---------- Au moindre doute, rien ----------
si(3, () => {
  const cam = g.petiteCamera(410, 2), zones = zonesDe(regle(cam)), e = E('58', '102', '3', '8:46', '4', '2'), lit = (plus, coins = cam.coins, x = e) => compte(o.readZones(vue(cam.image(x, { k: 9, ...plus }), coins), zones), x), [tl, tr, br, bl] = cam.vrais, au = (x, y, l, h) => { const X = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), p = X(X(tl, tr, x), X(bl, br, x), y); return [p[0] - l / 2, p[1] - h / 2, l, h]; };
  const libre = lit({}); check('Rien devant : tout est lu', libre.juste === 6, JSON.stringify(libre));
  const faux = []; let vus = 0; for (let x = 0.04; x < 1; x += 0.06) for (const y of [0.3, 0.75]) for (const [l, col] of [[0.09, [60, 45, 38]], [0.16, [150, 120, 100]]]) { const n = lit({ devant: [[...au(x, y, l, 0.3), col]] }); vus += n.juste; faux.push(...n.faux.map((t) => `${x.toFixed(2)},${y} ${t}`)); }
  check('Quelqu\'un passe devant, n\'importe où : jamais un nombre faux', !faux.length && vus > 150, `${vus} justes, ${faux.length} faux${faux.length ? ' : ' + faux.slice(0, 6).join(' · ') : ''}`);
  const nuit = lit({ jour: 0.12 }), eteint = compte(o.readZones(vue(cam.image({}, { k: 4 }), cam.coins), zones), E('', '', '', '', '', '')); check('Presque plus de lumière, ou tableau éteint : aucun score', !nuit.faux.length && !Object.values(eteint.faux).length, JSON.stringify([nuit, eteint]));
  const bouge = []; for (const [dx, dy] of [[0.05, 0], [-0.05, 0], [0, 0.06], [0, -0.06], [0.1, 0.03], [-0.12, 0], [0.03, 0.12]]) bouge.push(...lit({}, cam.coins.map(([x, y]) => [x + dx, y + dy])).faux); check('La caméra a bougé : rien n\'est lu de travers', !bouge.length, bouge.join(' · '));
  const huit = compte(o.readZones(vue(cam.image(E('888', '888', '8', '88:88', '8', '8'), { k: 5 }), cam.coins), zones), E('', '', '', '', '', '')); check('Que des 8 partout, l\'essai des voyants : ce n\'est pas un score', !huit.faux.length, huit.faux.join(' · '));
});

// ---------- Un cadre posé à la main ----------
si(4, () => {
  const F = g.FORMES.basdegamme, boite = (r, t) => { const c = F.cases[r], s = nu(t).padStart(c.x.length), l = c.x.filter((_, i) => s[i] !== ' '), x0 = l[0][0], x1 = l[l.length - 1][0] + l[l.length - 1][1]; return { x: x0 / 900, y: c.y / 382, w: (x1 - x0) / 900, h: c.h / 382 }; };
  const r = g.hasard(9), rates = []; let n = 0; for (const [large, q] of [[410, 2], [340, 1], [280, 7]]) { const cam = g.petiteCamera(large, q, { dur: 1 }), e = E('66', '105', '1', '4:17', '3', '4'), b = vue(cam.image(e), cam.coins);
    for (const role of ROLES) for (let k = 0; k < 2; k++) { const v = boite(role, e[role]), m = () => (0.05 + r() * 0.3) * v.h, X = 382 / 900, a = m() * X, c = m(), d = { x: v.x - a, y: v.y - c, w: v.w + a + m() * X, h: v.h + c + m() }, p = o.cadre(b, d, role); n++; if (!p.ok || p.text !== nu(e[role])) rates.push(`${large} ${role} ${p.text || 'rien'}`); } }
  check('Un cadre dessiné à la main, à peu près : le bon nombre y est lu', !rates.length, `${n - rates.length}/${n} ${rates.slice(0, 6).join(' · ')}`);
  const cam = g.petiteCamera(410, 2), e = E('66', '105', '2', '4:17', '', ''), b = vue(cam.image(e), cam.coins), rien = [[0.05, 0.42, 0.33, 0.16], [0.4, 0.75, 0.2, 0.2], [0.58, 0.42, 0.36, 0.16], [0.3, 0.55, 0.1, 0.2]].map(([x, y, w, h]) => o.cadre(b, { x, y, w, h }, 'home')).filter((p) => p.ok); check('Sur une inscription ou dans le vide : rien n\'est inventé', !rien.length, rien.map((p) => p.text).join(' '));
  // les fautes sont encore éteintes au réglage : le cadre attend, et apprend pendant le match
  const cf = o.cadre(b, { ...boite('homeFouls', '0') }, 'homeFouls'), z = { id: 'f', field: 'homeFouls', kind: 'score', ...cf.zone }; check('Une case éteinte : le cadre est gardé, sans rien lire', !cf.ok && z.mode === 'traits' && Math.abs(z.x - boite('homeFouls', '0').x) < 0.01, JSON.stringify({ ok: cf.ok, x: z.x }));
  let vus = [], k = 20; for (const f of ['', '1', '1', '1', '2', '2', '3']) { const im = vue(cam.image({ ...e, homeFouls: f }, { k: k++ }), cam.coins), l = o.readZones(im, [z]).f; vus.push(l.off ? '0' : l.ok ? l.text : '-'); if (!z.grille) { const c = o.cadre(im, z, z.field); if (c.ok) z.grille = c.zone.grille; } } check('… puis elle s\'allume : elle est lue', vus.slice(2).join('') === '11223', vus.join(' '));
  // Tu dis ce que le tableau affiche : la grille se pose dessus, même là où je n'arrivais pas à lire. Et si ce n'est pas ça, je le dis
  { const rates = [], suite = [], refus = []; let n = 0, lus = 0, tot = 0; for (const [large, q] of [[340, 9], [280, 7], [280, 14]]) { const cam = g.petiteCamera(large, q, { dur: 1 }), e = E('28', '109', '4', '9:45', '3', '6'), b = vue(cam.image(e), cam.coins), zones = [];
    for (const role of ROLES) { const v = boite(role, e[role]), m = () => (0.05 + r() * 0.25) * v.h, X = 382 / 900, a = m() * X, c = m(), d = { x: v.x - a, y: v.y - c, w: v.w + a + m() * X, h: v.h + c + m() }, p = o.cadre(b, d, role, [], e[role]); n++; if (!p.ok || p.text !== nu(e[role]) || !p.zone.grille) rates.push(`${large} ${role} ${p.text || 'rien'}`); else zones.push({ id: role, field: role, kind: role === 'clock' ? 'clock' : 'score', ...p.zone });
      const faux = { home: '61', away: '472', period: '1', clock: '1:20', homeFouls: '1', awayFouls: '1' }[role], f = o.cadre(b, d, role, [], faux); if (f.ok || !f.refus) refus.push(`${large} ${role} ${faux} pour ${e[role]}`); }
    for (const [k, x] of [E('30', '111', '4', '9:21', '3', '6'), E('56', '120', '4', '8:07', '4', '6'), E('77', '134', '4', '6:38', '5', '7')].entries()) { const c = { juste: 0, rien: 0, faux: [] }; compte(o.readZones(vue(cam.image(x, { k: 3 + k }), cam.coins), zones), x, c, large); suite.push(...c.faux); lus += c.juste; tot += zones.length; } }
    check('Tu tapes ce que le tableau affiche : le cadre se cale dessus', !rates.length, `${n - rates.length}/${n} ${rates.join(' · ')}`); check('… et la suite du match se lit, sans rien de faux', !suite.length && lus > 0.85 * tot, `${lus}/${tot} ${suite.slice(0, 6).join(' · ')}`); check('… mais un nombre qui n\'est pas là est refusé', !refus.length, refus.join(' · ')); }
  { // la grille posée sur « 12 » penchait un peu : au bout, la barre du haut d'un « 3 » passait pour celle d'un « 7 »
    const faux = []; let lus = 0; for (const [large, q] of [[340, 14], [340, 1], [410, 6], [280, 5]]) { const cam = g.petiteCamera(large, q, { dur: 1 }), r = g.hasard(q * 7 + large), un = E('12', '64', '2', '9:42', '5', '4'), b = vue(cam.image(un, { k: 2 }), cam.coins), z = ['home', 'away'].map((role) => { const v = boite(role, un[role]), m = () => (0.05 + r() * 0.25) * v.h, X = 382 / 900, a = m() * X, c = m(); return { id: role, field: role, kind: 'score', ...o.cadre(b, { x: v.x - a, y: v.y - c, w: v.w + a + m() * X, h: v.h + c + m() }, role, [], un[role]).zone }; });
      ['43', '33', '73', '47', '13'].forEach((t, k) => { const l = o.readZones(vue(cam.image(E(t, t, '2', '8:31', '5', '4'), { k: 5 + k, jour: 0.88 + r() * 0.24 }), cam.coins), z); for (const f of ['home', 'away']) if (l[f].ok) { lus++; if (l[f].text !== t) faux.push(`${large}/${q} ${f} ${t} lu ${l[f].text}`); } }); }
    check('Réglé sur « 12 », il affiche « 43 » : jamais « 47 »', !faux.length && lus > 30, `${lus}/40 lus ${faux.join(' · ')}`); }
  { const p = o.cadre(b, boite('homeFouls', '0'), 'homeFouls', [], '0'); check('Compteur éteint, tu tapes « 0 » : le cadre est gardé, il attend', !p.ok && !p.refus && p.eteint === true && !p.zone.grille, JSON.stringify({ ok: p.ok, eteint: p.eteint, refus: p.refus })); }
  { // réglé sur un seul chiffre, puis le tableau en montre trois : il est lu en entier, ou pas du tout
    const bons = [], faux = []; for (const [large, q] of [[340, 21], [410, 2], [280, 5]]) { const cam = g.petiteCamera(large, q, { dur: 1 }), un = E('7', '4', '1', '9:38', '5', '0'), z = ['home', 'away', 'clock'].map((role) => ({ id: role, field: role, kind: role === 'clock' ? 'clock' : 'score', ...o.cadre(vue(cam.image(un, { k: 2 }), cam.coins), boite(role, un[role]), role, [], un[role]).zone }));
      for (const [k, [h, a]] of [['108', '113'], ['117', '128'], ['100', '111']].entries()) { const l = o.readZones(vue(cam.image(E(h, a, '4', '2:17', '5', '4'), { k: 6 + k }), cam.coins), z); for (const [f, v] of [['home', h], ['away', a]]) if (l[f].ok) (l[f].text === v ? bons : faux).push(`${large} ${v} lu ${l[f].text}`); } }
    check('Réglé sur « 4 », il affiche « 113 » : jamais « 13 »', !faux.length && bons.length > 9, `${bons.length}/18 lus ${faux.join(' · ')}`); }
  // déplacer un cadre : c'est l'autre nombre qui est lu
  const p = o.cadre(b, boite('away', '105'), 'home'); check('Le cadre dit où regarder, et le rôle reste celui choisi', p.ok && p.text === '105');
});

// ---------- Les beaux tableaux gardent leur lecture par la couleur ----------
si(1, () => {
  const rates = []; for (const nom of ['gymnase', 'compact', 'trois', 'etroit']) { const coins = g.place({ angle: 12, haut: 9, large: 0.5, roulis: 1 }), e = E('58', '71', '2', '6:42', '3', '1'), l = o.autoDetect(vue(g.camera(g.tableau(e, g.FORMES[nom]), { coins, mur: g.mur(3) }), coins), { fouls: true }).filter((f) => f.guess !== 'none'); for (const f of l) if (f.zone.color === undefined || f.text !== nu(e[f.guess])) rates.push(`${nom} ${f.guess} ${f.text} ${f.zone.mode}`); if (l.length < 4) rates.push(nom + ' incomplet'); }
  check('Un beau tableau garde ses cadres par la couleur', !rates.length, rates.join(' · '));
  // l'ancien lecteur tombe parfois juste au réglage, puis se trompe pendant tout le match : une image un peu abîmée suffit à le voir
  const hasard = []; for (const [large, q, dur, e] of [[280, 1002, 0, E('41', '46', '1', '6:05', '2', '3')], [280, 1022, 1, E('35', '49', '3', '7:16', '0', '2')], [410, 1030, 1, E('33', '44', '3', '0:26', '4', '1')], [410, 1015, 1, E('23', '36', '3', '1:48', '2', '3')]]) for (const f of regle(g.petiteCamera(large, q, { dur }), e)) if (f.guess !== 'none' && (f.zone.mode !== 'traits' || f.text !== nu(e[f.guess]))) hasard.push(`${q} ${f.guess} ${f.text} ${f.zone.mode || 'couleur'}`);
  check('Lu par chance avec la couleur, sur un tableau de mauvaise qualité : c\'est quand même trait par trait', !hasard.length, hasard.join(' · '));
  // les fautes sont aussi grandes que le score, et la couleur ne voit le score qu'à moitié : elle prendrait les fautes pour lui
  const pris = []; for (const k of [0, 1]) for (const [h, a] of [['60', '88'], ['48', '66']]) { const cam = g.petiteCamera(520, 26, { dur: 0.25 }), l = o.autoDetect(vue(cam.image(E(h, a, '1', '1:41'), { k }), cam.coins), { fouls: true }), d = Object.fromEntries(l.map((f) => [f.guess, f.text])); if (d.home !== h || d.away !== a) pris.push(`${h}-${a} lu ${d.home}-${d.away}`); }
  check('Des fautes aussi grandes que le score ne passent jamais pour lui', !pris.length, pris.join(' · '));
});

// ---------- La vraie photo ----------
si(4, () => {
  const f = path.join(__dirname, 'tableau-cordes.jpg'); if (!fs.existsSync(f)) return console.log('- La vraie photo n\'est pas ici : passé');
  const img = o.decodeJpeg(fs.readFileSync(f)), coins = [[188.75, 191.25], [593.75, 129.5], [604.5, 304.5], [193, 359.5]].map(([x, y]) => [x / img.w, y / img.h]), e = E('14', '21', '1', '9:45'), b = o.warp(img, coins), l = o.autoDetect(b, { fouls: true }), d = Object.fromEntries(l.filter((f) => f.guess !== 'none').map((f) => [f.guess, f.text]));
  check('La vraie photo : 14, 21, 9:45, période 1, fautes 0 et 0', ROLES.every((r) => d[r] === nu(e[r])), JSON.stringify(d)); const n = compte(o.readZones(b, zonesDe(l)), e); check('… et tout est relu', n.juste === 6, JSON.stringify(n));
});
const ok = results.every(Boolean); console.log(ok ? `\nTABLEAUX DE MAUVAISE QUALITÉ OK (${results.length} vérifications)` : '\nTABLEAUX DE MAUVAISE QUALITÉ KO'); process.exitCode = ok ? 0 : 1;
