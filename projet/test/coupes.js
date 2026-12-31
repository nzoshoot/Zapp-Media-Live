// Un cadre tracé vite coupe souvent un chiffre (« 81 » devient « 31 », « 42 » devient « 4 »), et un simple clic ne tombe que sur l'un d'eux : le nombre doit être pris en entier, ou pas du tout. Et le cadre rendu doit le contenir.
// Les beaux tableaux passent à part, dans coupes-beaux.js : chacun prend du temps
const SERIE = process.env.SERIE || 'de mauvaise qualité';
const o = require('../src/ocr'), g = require('./gymnase');
const results = [], check = (n, ok, d = '') => { results.push(!!ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };
const ROLES = ['home', 'away', 'clock', 'period', 'homeFouls', 'awayFouls'], nu = (t) => String(t || '').replace(/\D/g, ''), tout = (r) => { let x; do x = r.next(); while (!x.done); return x.value; }, entre = (v, a, b) => Math.max(a, Math.min(b, v));
const EN_FACE = { home: 'away', away: 'home', homeFouls: 'awayFouls', awayFouls: 'homeFouls' }, h = g.hasard(77), d = (m) => Math.floor(h() * m), etat = (i) => ({ home: String(d(i % 3 ? 100 : 12)), away: String(d(i % 3 ? 120 : 12)), period: String(1 + d(4)), clock: `${d(10)}:${String(d(60)).padStart(2, '0')}`, homeFouls: String(d(6)), awayFouls: String(d(6)) });
// Comme la page : un cadre de la taille de celui d'en face, ou d'après les autres, autour de l'endroit touché
const gabarit = (cad, r, [x, y], ra) => { const f = cad[EN_FACE[r]], l = Object.values(cad).map((z) => z.h).sort((a, b) => a - b), H = f ? f.h : l[l.length >> 1] || 0.3, w = f ? f.w : H * ({ home: 1.7, away: 1.7, clock: 3.2 }[r] || 1) / ra; return { x: entre(x - w / 2, 0, 1 - w), y: entre(y - H / 2, 0, 1 - H), w, h: H }; };
const SERIES = { 'de mauvaise qualité': [g.FORMES.basdegamme, 382, (e, i) => { const c = g.petiteCamera(i % 2 ? 410 : 350, i, { dur: i % 2 }); return o.warp(c.image(e, { k: 3 }), c.coins); }], 'beau': [g.FORMES.gymnase, 506, (e, i) => o.warp(g.camera(g.tableau(e, { ...g.FORMES.gymnase, graine: i }), { graine: i, lumiere: 1.5, w: 1280, h: 720 }), g.COINS)] };
for (const [nom, [F, haut, voir]] of Object.entries(SERIES).filter(([n]) => n === SERIE)) {
  const T = { trace: { juste: 0, rien: 0, dit: [] }, touche: { juste: 0, rien: 0, dit: [] }, tape: { juste: 0, rien: 0, dit: [] } }, avale = [], voisin = []; let petit = 0;
  for (let i = 1; i <= (SERIE === 'beau' ? 6 : 8); i++) {
    const e = etat(i), b = voir(e, i), ra = b.w / b.h, cad = {}; for (const f of o.autoDetect(b, { fouls: true })) if (f.guess !== 'none' && !f.doute) cad[f.guess] = f.zone;
    const note = (t, r, q, comment, vrai) => { const ok = q.ok && q.text === nu(e[r]); if (ok) t.juste++; else if (!q.ok) t.rien++; else t.dit.push(`#${i} ${r} ${e[r]} ${comment} → ${q.text}`); if (ok && (q.zone.x > vrai[0] || q.zone.x + q.zone.w < vrai[1])) petit++; };
    for (const r of ROLES) {
      const { x, y, h: H } = F.cases[r], s = nu(e[r]).padStart(x.length), l = x.map((c, k) => [...c, k]).filter((c) => s[c[2]] !== ' ' && s[c[2]] !== undefined), sans = Object.fromEntries(Object.entries(cad).filter(([k]) => k !== r)), zones = Object.entries(sans).filter(([, z]) => z.grille).map(([field, z]) => ({ ...z, field }));
      const x0 = l[0][0], x1 = l[l.length - 1][0] + l[l.length - 1][1], vrai = [(l[0][0] + (s[l[0][2]] === '1' ? 0.6 * l[0][1] : 0) + 0.12 * H) / 900, (x1 - 0.12 * H) / 900] /* un dixième de chiffre dehors ne gêne pas : le cadre reste où tu l'as posé */, Z = (a, b) => ({ x: a / 900, y: (y - 0.2 * H) / haut, w: (b - a) / 900, h: 1.4 * H / haut });
      for (const [c, z] of [['coupé à gauche', Z(x0 + (0.25 + 0.1 * (i % 4)) * l[0][1], x1 + 0.2 * H)], ['coupé à droite', Z(x0 - 0.2 * H, x1 - (0.25 + 0.1 * (i % 4)) * l[l.length - 1][1])]]) { note(T.trace, r, tout(o.cale(b, z, r, zones)), c, vrai); if (i % 2) continue; const t = nu(e[r]), bout = c.endsWith('gauche') ? t.slice(1) : t.slice(0, -1);
        note(T.tape, r, tout(o.cale(b, z, r, zones, e[r])), `${c}, tapé`, vrai); if (bout && r !== 'clock' && tout(o.cale(b, z, r, zones, bout)).ok) avale.push(`#${i} ${r} ${e[r]} ${c} : « ${bout} » accepté`); }
      for (const [a, w, k] of l) { const p = [(a + w / 2) / 900, (y + H / 2) / haut]; note(T.touche, r, tout(o.cale(b, gabarit(sans, r, p, ra), r, zones, '', p)), `touché au chiffre ${k + 1}`, vrai); }
      const loin = [r === 'away' ? x0 - 0.9 * H : x1 + 0.9 * H, y + H / 2]; if (r !== 'clock' && Object.entries(F.cases).every(([k, c]) => k === r || c.x.every(([a, w]) => a > loin[0] + 0.5 * c.h || a + w < loin[0] - 0.5 * c.h || Math.abs(c.y + c.h / 2 - loin[1]) > c.h))) { const p = [loin[0] / 900, loin[1] / haut], q = tout(o.cale(b, gabarit(sans, r, p, ra), r, zones, '', p)); if (q.ok && q.text === nu(e[r])) voisin.push(`#${i} à côté de ${r} ${e[r]} → ${q.text}`); }
    }
  }
  for (const [t, quoi, part] of [[T.trace, 'un cadre qui coupe un chiffre', 0.9], [T.tape, 'un cadre qui coupe un chiffre, et tu tapes le nombre', 0.9], [T.touche, 'un clic sur un seul chiffre', 0.8]]) { const n = t.juste + t.rien + t.dit.length; check(`Tableau ${nom}, ${quoi} : jamais un nombre incomplet`, !t.dit.length, t.dit.length + ' faux' + (t.dit.length ? ' · ' + t.dit.slice(0, 6).join(' · ') : '')); check('… et il est pris en entier', t.juste >= part * n, `${t.juste}/${n}`); }
  check('… et le cadre rendu le contient tout entier', !petit, `${petit} trop petits`);
  check('… si tu ne tapes que le morceau visible, je le refuse', !avale.length, avale.slice(0, 5).join(' · ')); check('… et un clic à côté d\'un nombre ne prend pas ce nombre', !voisin.length, voisin.slice(0, 5).join(' · '));
}
const ko = results.filter((r) => !r).length; console.log(ko ? `\nNOMBRES COUPÉS, TABLEAU ${SERIE.toUpperCase()} KO (${ko})` : `\nNOMBRES COUPÉS, TABLEAU ${SERIE.toUpperCase()} OK (${results.length} vérifications)`); process.exitCode = ko ? 1 : 0;
