// Un cadre dessiné à la main sur un beau tableau : il est lu trait par trait, lui aussi. Le bon nombre est celui qui explique toute la lumière du cadre : un « 0 » très net n'est pas un « 1 » suivi d'un « 7 ».
const o = require('../src/ocr'), g = require('./gymnase');
const results = [], check = (n, ok, d = '') => { results.push(!!ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };
const E = (home, away, period, clock, homeFouls = '0', awayFouls = '0') => ({ home, away, period, clock, homeFouls, awayFouls }), nu = (t) => String(t).replace(/[:.]/, '');
const M = [E('0', '0', '1', '10:00'), E('2', '0', '1', '9:41'), E('1', '7', '1', '8:15'), E('12', '9', '1', '6:47'), E('34', '31', '2', '0:01'), E('47', '58', '3', '10:00'), E('88', '71', '4', '31.4'), E('66', '73', '4', '3:33')], r = g.hasard(21), rates = [], faux = []; let n = 0;
for (const [i, nom] of ['gymnase', 'compact', 'serre', 'ligne', 'etroit', 'penche', 'trois', 'gauche'].entries()) for (const face of [true, false]) for (const e of M.filter((_, k) => k % 2 === (i + face) % 2)) {
  const F = g.FORMES[nom], t = g.tableau(e, F), b = face ? t : o.warp(g.camera(t, { graine: n + 1, w: 1280, h: 720 }), g.COINS);
  for (const c of g.cadres(F, e)) { const role = c.id, X = t.h / t.w * c.h, m = () => (r() * 0.3 - 0.05) * X, a = m(), h = m() * t.w / t.h, d = { x: c.x - a, y: c.y - h, w: c.w + a + m(), h: c.h + h + m() * t.w / t.h }, p = o.cadre(b, d, role); n++; if (!p.ok) rates.push(`${nom} ${face ? 'de face' : ''} ${role} ${e[role]}`); else if (p.text !== nu(e[role])) faux.push(`${nom} ${face ? 'de face' : ''} ${role} ${p.text} au lieu de ${nu(e[role])}`); }
}
check('Un cadre dessiné à la main sur un beau tableau : jamais un nombre faux', !faux.length, `${faux.length} sur ${n} · ${faux.slice(0, 6).join(' · ')}`); check('… et presque toujours le bon', rates.length + faux.length < 0.03 * n, `${n - rates.length - faux.length}/${n} · ${rates.slice(0, 6).join(' · ')}`);
const ok = results.every(Boolean); console.log(ok ? `\nCADRES SUR LES BEAUX TABLEAUX OK (${results.length} vérifications)` : '\nCADRES SUR LES BEAUX TABLEAUX KO'); process.exitCode = ok ? 0 : 1;
