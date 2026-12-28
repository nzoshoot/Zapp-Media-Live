// Ce qui est peint tout près d'un nombre (VISITEURS juste au-dessus du chrono) ne doit jamais changer un chiffre, et des chiffres qui ne tombent
// pas où ils devraient (la caméra a bougé) ne se lisent pas : rien plutôt que faux.
// Vu sur un vrai tableau : la dernière lettre touchait le dernier chiffre du chrono, et « 6:47 » était lu « 6:41 ».
const o = require('../src/ocr'), g = require('./gymnase');
const results = [], check = (n, ok, d = '') => { results.push(!!ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };
const secondes = (t) => (t.includes('.') ? Number(t) : t.split(':').reduce((a, b) => a * 60 + Number(b), 0));
const [W, H] = [g.LARGE, g.HAUT], C = g.CASES;
// Des lettres peintes au-dessus (haut) ou au-dessous d'une case, à « vide » pixels des chiffres : des barres debout, comme I, T, H, E
function peint(tab, cases, haut, vide, col) {
  const bloc = (x0, y0, x1, y1) => { for (let y = Math.max(0, Math.round(y0)); y < Math.min(H, y1); y++) for (let x = Math.max(0, Math.round(x0)); x < Math.min(W, x1); x++) { const i = (y * W + x) * 4; for (let c = 0; c < 3; c++) tab.data[i + c] = col[c]; } };
  for (const [x, w, y, h] of cases) for (let k = 0; k < 3; k++) { const a = x + 4 + k * w * 0.42, y0 = haut ? y - vide - 34 : y + h + vide, y1 = haut ? y - vide : y + h + vide + 34; bloc(a, y0, a + 7, y1); if (k % 2) bloc(a, haut ? y0 : y1 - 7, a + 22, haut ? y0 + 7 : y1); }
  return tab;
}
const caseDe = (n, i) => [...C[n].x[i], C[n].y, C[n].h], regle = (b) => o.autoDetect(b).filter((f) => f.guess !== 'none').map((f) => ({ id: f.guess, field: f.guess, kind: f.guess === 'clock' ? 'clock' : 'score', ...f.zone }));
const vu = (tab, plus = {}) => o.warp(g.camera(tab, { graine: 3, flou: 1, grain: 8, lumiere: 1.15, w: 960, h: 540, ...plus }), g.COINS), compte = () => ({ juste: 0, rien: 0, faux: 0 }), dit = (n, r) => `${n.juste} justes, ${n.rien} non lus, ${n.faux} faux${r.length ? ' · ' + r.slice(0, 6).join(' · ') : ''}`;
const valeur = (x) => (!x || !x.ok || x.value === null ? '?' : x.value.seconds ?? x.value), note = (n, rates, nom, lu, veut) => { const q = lu === veut ? 'juste' : lu === '?' ? 'rien' : 'faux'; n[q]++; if (q === 'faux') rates.push(`${nom} ${veut} lu ${lu}`); };

const lignes = (b, zones) => Object.fromEntries(Object.entries(o.apprend(b, zones)).filter(([, r]) => r.lignes).map(([id, r]) => [id, r.lignes]));
const avec = (zones, l) => zones.map((z) => (l[z.id] ? { ...z, lignes: l[z.id] } : z));
const CHRONOS = ['6:47', '0:01', '9:59', '10:00', '3:33', '4:12', '12:34', '20:08', '7:17', '1:26'];
{
  const nom = 'blanc bleuté', col = [214, 226, 236]; // un blanc de peinture sous des lampes froides
  const n = compte(), m = compte(), rates = [];
  for (const [haut, vide] of [[true, 4], [true, 10], [false, 4], [false, 12]]) CHRONOS.forEach((t, i) => {
    const voir = (chrono) => vu(peint(g.tableau({ home: '66', away: '73', period: '4', clock: chrono }, { lettres: false }), [caseDe('clock', 2), caseDe('clock', 3)], haut, vide, col)), b0 = voir(CHRONOS[(i + 5) % CHRONOS.length]), zones = regle(b0); if (!zones.some((z) => z.id === 'clock')) return; // l'assistant ne l'a pas proposé : rien ne sera lu
    const b = voir(t), ou = `(${haut ? 'au-dessus' : 'au-dessous'}, à ${vide})`; note(n, rates, ou, valeur(o.readZones(b, zones).clock), secondes(t)); note(m, rates, ou + ' lignes connues', valeur(o.readZones(b, avec(zones, { ...lignes(voir('20:08'), zones), ...lignes(b0, zones) })).clock), secondes(t));
  });
  check(`Chrono contre un mot ${nom} : jamais un chiffre faux`, !n.faux && !m.faux && n.juste + n.rien > 15, dit(n, rates));
  check(`Chrono contre un mot ${nom}, une fois les lignes retenues : au moins 95 lectures sur 100`, m.juste >= 0.95 * (m.juste + m.rien + m.faux), dit(m, []));
}
{ // un nombre d'un seul chiffre n'a pas de voisin pour comparer : la période, et le score avant 10
  const n = compte(), rates = [];
  for (const [haut, vide] of [[true, 4], [true, 10], [false, 7]]) for (let v = 0; v < 10; v++) {
    const voir = (p, mot) => { const t = g.tableau({ home: '0', away: String((p + 3) % 10), period: String(p), clock: '10:00' }, { lettres: false }); return vu(mot ? peint(peint(t, [caseDe('period', 0)], haut, vide, C.period.col), [caseDe('away', 2)], haut, vide, C.away.col) : t); };
    const zones = regle(voir((v + 4) % 10, false)), r = o.readZones(voir(v, true), zones); for (const [id, x] of [['period', v], ['away', (v + 3) % 10]]) if (r[id]) note(n, rates, id, valeur(r[id]), x);
  }
  check('Un seul chiffre soudé à un mot de sa couleur : jamais un chiffre faux', !n.faux, dit(n, rates));
}

// ---------- L'appli retient où tombent les chiffres ----------
const E = (home, away, period, clock, plus = {}) => ({ home: String(home), away: String(away), period: String(period), clock, ...plus });
{
  const e = E(66, 30, 2, '10:00'), zones = regle(vu(g.tableau(e))), l = lignes(vu(g.tableau(e)), zones), ecart = (id) => (l[id] ? Math.max(Math.abs(l[id][0] - (C[id].y - 1) / H), Math.abs(l[id][1] - (C[id].y + C[id].h - 1) / H)) : 9);
  check('Les lignes du haut et du bas des chiffres sont retenues, à 1,5 % du tableau près', ['home', 'away', 'period', 'clock'].every((id) => ecart(id) < 0.015), JSON.stringify(Object.fromEntries(Object.entries(l).map(([k, v]) => [k, v.map((x) => Math.round(x * H))]))));
  const un = lignes(vu(g.tableau(E(1, 47, 4, '7:14'))), zones); check('1, 4 et 7 n\'ont pas de barre en haut ou en bas : rien n\'est retenu sur eux seuls', !un.home && !un.away && !un.period && !un.clock, JSON.stringify(un));
  const flou = lignes(vu(peint(g.tableau(E(66, 30, 2, '10:00'), { lettres: false }), [caseDe('period', 0)], true, 4, C.period.col)), zones); check('Un chiffre soudé à un mot : rien n\'est retenu', !flou.period, JSON.stringify(flou));
}
{ // la caméra a bougé vers le haut ou vers le bas : juste tant que c'est infime, rien ensuite, jamais faux
  const e0 = E(66, 30, 2, '10:00'), zones = regle(vu(g.tableau(e0))), sures = avec(zones, lignes(vu(g.tableau(e0)), zones)), etats = [E(77, 41, 1, '7:47'), E(28, 35, 3, '5:26'), E(8, 14, 4, '9:59'), E(103, 90, 5, '0:38')], petit = compte(), grand = compte(), rates = [];
  for (const dy of [-0.045, -0.035, -0.025, -0.018, -0.004, 0, 0.004, 0.018, 0.025, 0.035, 0.045]) for (const e of etats) {
    const img = g.camera(g.tableau(e), { graine: 3, flou: 1, grain: 8, lumiere: 1.15, w: 960, h: 540 }), r = o.readZones(o.warp(img, g.COINS.map(([x, y]) => [x, y + dy * 0.62])), sures), veut = { home: +e.home, away: +e.away, period: +e.period, clock: secondes(e.clock) };
    for (const id of ['home', 'away', 'period', 'clock']) note(Math.abs(dy) < 0.01 ? petit : grand, rates, `${id} (${dy})`, valeur(r[id]), veut[id]);
  }
  check('Caméra qui a bougé en hauteur : jamais un chiffre faux', !petit.faux && !grand.faux, dit(grand, rates)); check('Caméra qui n\'a presque pas bougé : tout est lu', petit.juste === 48, dit(petit, []));
}
{ // les lignes connues, un mot de la même couleur collé au chiffre ne compte plus
  const n = compte(), rates = [];
  for (const [haut, vide] of [[true, 7], [false, 10]]) for (let v = 0; v < 10; v++) {
    const nu = (p) => g.tableau(E(0, (p + 3) % 10, p, '10:00'), { lettres: false }), mot = (p) => vu(peint(peint(nu(p), [caseDe('period', 0)], haut, vide, C.period.col), [caseDe('away', 2)], haut, vide, C.away.col)), z0 = regle(vu(nu(0))), sures = avec(z0, { ...lignes(vu(nu(0)), z0), ...lignes(vu(nu(5)), z0) });
    const r = o.readZones(mot(v), sures); for (const [id, x] of [['period', v], ['away', (v + 3) % 10]]) note(n, rates, id, valeur(r[id]), x);
  }
  check('Lignes connues : un seul chiffre contre un mot de sa couleur est lu juste', !n.faux && n.juste >= 0.9 * 40, dit(n, rates));
}
const ok = results.every(Boolean); console.log(ok ? `\nLETTRAGE OK (${results.length} vérifications)` : '\nLETTRAGE KO'); process.exitCode = ok ? 0 : 1;
