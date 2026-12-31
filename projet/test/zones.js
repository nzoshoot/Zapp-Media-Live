// Le cadre suit le nombre : une salle réglée à 0-0 doit encore lire juste à 9, 10, 66 ou 102, et ne jamais prendre un chiffre au nombre d'à côté.
const o = require('../src/ocr'), fs = require('fs'), g = require('./gymnase');
const results = [], check = (n, ok, d = '') => { results.push(!!ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };
const secondes = (t) => (t.includes('.') ? Number(t) : t.split(':').reduce((a, b) => a * 60 + Number(b), 0));
// Règle la salle comme l'assistant (nombres trouvés tout seuls), puis lit d'autres moments du match avec ces mêmes cadres
const regle = (board, opts) => o.autoDetect(board, opts).filter((f) => f.guess !== 'none').map((f) => ({ id: f.guess, field: f.guess, kind: f.guess === 'clock' ? 'clock' : 'score', ...f.zone }));
const lis = (board, zones) => { const r = o.readZones(board, zones), v = (id) => { const x = r[id]; if (!x) return 'absent'; if (!x.ok || x.value === null) return '?'; return id === 'clock' ? Math.round(x.value.seconds * 10) / 10 : x.value; }; return { home: v('home'), away: v('away'), period: v('period'), clock: v('clock') }; };
const E = (home, away, period, clock) => ({ home, away, period, clock }), veut = (e) => ({ home: Number(e.home), away: Number(e.away), period: Number(e.period), clock: secondes(e.clock) });
const texte = (v) => `${v.home}-${v.away} P${v.period} ${v.clock}`;
function serie(zones, etats, voir) { const rates = []; for (const e of etats) { const a = texte(veut(e)), b = texte(lis(voir(e), zones)); if (a !== b) rates.push(`${a} lu ${b}`); } return rates; }

const MATCH = [E(0, 0, 1, '10:00'), E(2, 0, 1, '9:41'), E(9, 7, 1, '6:18'), E(10, 7, 1, '6:02'), E(11, 9, 1, '5:47'), E(12, 10, 1, '5:20'), E(18, 21, 2, '10:00'), E(20, 23, 2, '7:11'), E(31, 34, 2, '1:01'), E(38, 45, 3, '9:59'), E(47, 50, 3, '0:07'), E(59, 61, 4, '10:00'),
  E(66, 73, 4, '3:33'), E(77, 88, 4, '1:00'), E(79, 90, 4, '59.9'), E(89, 99, 4, '31.4'), E(98, 100, 4, '11.1'), E(99, 101, 4, '8.4'), E(100, 102, 4, '0.7'), E(111, 117, 4, '0.0'), E(119, 128, 4, '4:12'), E(105, 130, 4, '12:34')];
const REGLAGES = { 'à 0-0, avant le match': E(0, 0, 1, '10:00'), 'à 8-4': E(8, 4, 2, '7:15'), 'à 12-9': E(12, 9, 1, '0:01'), 'à 66-73': E(66, 73, 4, '0:01'), 'à 1-1, dernière minute': E(1, 1, 3, '8.4'), 'à 102-98': E(102, 98, 4, '59.9') };
for (const [nom, e] of Object.entries(REGLAGES)) {
  const zones = regle(g.tableau(e)), rates = serie(zones, MATCH, (x) => g.tableau(x));
  check(`Salle réglée ${nom} : tout le match est lu juste`, zones.length === 4 && !rates.length, `${zones.length} nombres trouvés, ${MATCH.length - rates.length}/${MATCH.length}${rates.length ? ' · ' + rates.slice(0, 4).join(' · ') : ''}`);
}

// La même chose vue par la caméra, de biais, un peu floue, et qui a bougé d'un rien depuis le réglage
{
  const vue = (e, k = 0) => { const c = g.COINS.map(([x, y], i) => [x + Math.sin(k * 7 + i) * 0.0012, y + Math.cos(k * 5 + i) * 0.0012]); return o.warp(g.camera(g.tableau(e), { graine: k + 1, coins: c }), g.COINS); };
  let k = 0; const zones = regle(vue(REGLAGES['à 0-0, avant le match'])), rates = serie(zones, MATCH, (e) => vue(e, ++k));
  check('Vue de biais par la caméra, réglée à 0-0 : tout le match est lu juste', zones.length === 4 && !rates.length, `${MATCH.length - rates.length}/${MATCH.length}${rates.length ? ' · ' + rates.slice(0, 4).join(' · ') : ''}`);
}

// Cadres dessinés à la main, au plus près des chiffres, comme avant : ce qui passe devant le tableau ne doit rien empêcher
{
  const R = (x0, y0, x1, y1) => ({ x: x0 / 900, y: y0 / 506, w: (x1 - x0) / 900, h: (y1 - y0) / 506 });
  const zones = [{ id: 'home', kind: 'score', ...R(95, 20, 300, 152) }, { id: 'away', kind: 'score', ...R(670, 20, 875, 152) }, { id: 'period', kind: 'score', ...R(405, 35, 492, 143) }, { id: 'clock', kind: 'clock', ...R(325, 238, 676, 370) }];
  for (const [nom, cable] of [['sans rien devant', 0], ['un câble pend devant le chrono', 135], ['un câble plus clair', 170]]) {
    const etats = MATCH.filter((e) => e.clock.includes(':') && e.clock.length < 5), rates = serie(zones, etats, (e) => o.warp(g.camera(g.tableau(e, { cable }), { lumiere: 1.2 }), g.COINS));
    check(`Cadres dessinés à la main, ${nom} : le score et le chrono sont lus`, !rates.length, `${etats.length - rates.length}/${etats.length}${rates.length ? ' · ' + rates.slice(0, 4).join(' · ') : ''}`);
  }
}

// D'autres tableaux, réglés tôt ou tard : un score peut manquer un instant, il ne doit JAMAIS être faux
for (const [nom, forme] of Object.entries(g.BEAUX)) {
  const max = forme.cases.home.x.length > 2 ? 130 : 99, chronos = MATCH.map((e) => e.clock), n = { juste: 0, rien: 0, faux: 0 }, rates = [];
  for (const [home, away, period, clock] of [['0', '0', '1', '10:00'], ['1', '7', '2', '0:01'], ['88', '71', '3', '8.4']]) {
    const zones = g.cadres(forme, { home, away, period, clock });
    for (let s = 0; s <= max; s += 3) { const e = E(s, (s * 37 + 5) % (max + 1), 1 + s % 5, chronos[(s / 3) % chronos.length]), lu = lis(g.tableau(e, forme), zones), v = veut(e);
      for (const c of ['home', 'away', 'period', 'clock']) { const q = lu[c] === v[c] ? 'juste' : lu[c] === '?' ? 'rien' : 'faux'; n[q]++; if (q === 'faux') rates.push(`${c} ${e[c]} lu ${lu[c]}`); } }
  }
  check(`Tableau « ${nom} » : jamais un chiffre faux`, !n.faux, `${n.juste} justes, ${n.rien} non lus, ${n.faux} faux${rates.length ? ' · ' + rates.slice(0, 6).join(' · ') : ''}`);
  check(`Tableau « ${nom} » : au moins 98 lectures sur 100`, n.juste >= 0.98 * (n.juste + n.rien + n.faux));
}

// Les mêmes tableaux à travers une caméra qui tremble : chiffres très serrés (« 10 » ne doit pas devenir un gros « 0 »), mur visible au bord du tableau
for (const [nom, l, flou] of [['gymnase', 960, 3], ['compact', 1280, 1], ['ligne', 1280, 1], ['ligne', 960, 3], ['gauche', 1280, 1], ['etroit', 1280, 1], ['etroit', 960, 3], ['etroit', 640, 2]]) {
  const forme = g.FORMES[nom], n = { juste: 0, rien: 0, faux: 0 }, rates = []; let k = 0;
  for (const [home, away, period, clock] of [['0', '0', '1', '10:00'], ['88', '71', '3', '9:59']]) {
    const zones = g.cadres(forme, { home, away, period, clock });
    for (const [h, a, c] of [[0, 5, '10:00'], [10, 15, '6:18'], [14, 18, '0:01'], [5, 0, '7:14'], [17, 10, '1:11'], [45, 11, '12:34'], [41, 81, '20:00'], [90, 95, '4:44'], [13, 19, '3:13'], [31, 12, '1:31']]) {
      k++; const e = E(h, a, 1 + k % 4, c), coins = g.COINS.map(([x, y], i) => [x + Math.sin(k * 7 + i) * 0.0015, y + Math.cos(k * 5 + i) * 0.0015]);
      const lu = lis(o.warp(g.camera(g.tableau(e, forme), { graine: k, flou, w: l, h: Math.round(l * 9 / 16), coins }), g.COINS), zones), v = veut(e);
      for (const q of ['home', 'away', 'period', 'clock']) { const t = lu[q] === v[q] ? 'juste' : lu[q] === '?' ? 'rien' : 'faux'; n[t]++; if (t === 'faux') rates.push(`${q} ${e[q]} lu ${lu[q]}`); }
    }
  }
  check(`Tableau « ${nom} » filmé en ${l} : jamais un chiffre faux`, !n.faux, `${n.juste} justes, ${n.rien} non lus, ${n.faux} faux${rates.length ? ' · ' + rates.slice(0, 6).join(' · ') : ''}`);
  check(`Tableau « ${nom} » filmé en ${l} : au moins 95 lectures sur 100`, n.juste >= 0.95 * (n.juste + n.rien + n.faux));
}
// La période entre les deux scores, à leur taille. Avant le match elle est éteinte : elle n'a pas de cadre. Puis elle s'allume, contre un score à un chiffre
{
  const rates = []; let n = 0, faux = 0;
  for (let s = 1; s <= 12; s++) {
    const r = g.hasard(s * 97 + 3), al = (a, b) => a + (b - a) * r(), coins = g.place({ angle: al(-18, 18), haut: al(2, 10), large: al(0.42, 0.75) }), mur = g.mur(s % 30), voir = (e, k) => o.warp(o.decodeJpeg(o.encodeJpeg(g.camera(g.tableau(e, g.FORMES.serre), { graine: s * 50 + k, coins: coins.map(([x, y], i) => [x + Math.sin(k * 7 + i) * 0.0006, y + Math.cos(k * 5 + i) * 0.0006]), w: 960, h: 540, mur }), 88)), coins);
    const zones = regle(voir(E(0, 0, '', '10:00'), 0)); for (const [k, [h, p, a]] of [[8, 2, 9], [7, 2, 2], [9, 4, 12], [9, 3, 9], [6, 2, 12], [5, 2, 11], [8, 1, 8], [4, 2, 11]].entries()) { n++; const l = lis(voir(E(h, a, p, '6:47'), k + 1), zones); if (l.home !== h || l.away !== a) { if (l.home !== '?' && l.away !== '?') faux++; rates.push(`${h} | ${p} | ${a} lu ${l.home} et ${l.away}`); } }
  }
  check('La période s\'allume contre un score à un chiffre : « 8 » reste « 8 », jamais « 82 »', !rates.length, `${n - rates.length}/${n}, ${faux} faux${rates.length ? ' · ' + rates.slice(0, 6).join(' · ') : ''}`);
}
// Une salle peut être réglée en plein match, sur n'importe quel chiffre : 9, 7, 4 ou 1 n'allument pas tous leurs traits, leur cadre est plus étroit, et le « 1 » des dizaines tombe à cheval sur son bord
{
  const rates = []; let n = 0;
  for (const [i, a] of [9, 7, 4, 1, 3, 0].entries()) for (const s of [1, 6]) {
    const r = g.hasard(s * 97 + 3), al = (x, y) => x + (y - x) * r(), coins = g.place({ angle: al(-18, 18), haut: al(2, 10), large: al(0.42, 0.75) }), mur = g.mur(s), voir = (e, k) => o.warp(o.decodeJpeg(o.encodeJpeg(g.camera(g.tableau(e, g.FORMES.serre), { graine: s * 50 + k, coins, w: 960, h: 540, mur }), 88)), coins);
    const zones = regle(voir(E(12, a, 2, '6:47'), i)); for (const v of [10, 11, 12, 13, 15, 16, 18, 19, 21, 47]) { n++; const l = lis(voir(E(8, v, 2, '6:47'), v), zones).away; if (l !== v) rates.push(`réglé sur ${a} : ${v} lu ${l}`); }
  }
  check('Salle réglée en plein match, sur n\'importe quel chiffre : les dizaines se lisent ensuite', !rates.length, `${n - rates.length}/${n}${rates.length ? ' · ' + rates.slice(0, 6).join(' · ') : ''}`);
}
const ok = results.every(Boolean); console.log(ok ? `\nCADRES OK (${results.length} vérifications)` : '\nCADRES KO'); process.exitCode = ok ? 0 : 1;
