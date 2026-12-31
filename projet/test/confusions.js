// Au réglage, ne rien confondre : la période placée entre les deux scores, les voyants des temps morts, des fautes aussi grandes que le score.
const o = require('../src/ocr'), g = require('./gymnase');
const results = [], check = (n, ok, d = '') => { results.push(!!ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };
const E = (home, away, period, clock, plus = {}) => ({ home: String(home), away: String(away), period: String(period), clock, ...plus });
// Ce que l'assistant propose, comparé à ce qui est allumé : { juste, faux : pris pour autre chose, rate : pas trouvé }
function juge(board, e) {
  const d = Object.fromEntries(o.autoDetect(board).filter((f) => f.guess !== 'none').map((f) => [f.guess, f.text])), n = { juste: 0, faux: 0, rate: 0 }, dit = [];
  for (const k of ['home', 'away', 'period', 'clock']) { const veut = e[k].replace(/[:.]/, ''), q = d[k] === veut ? 'juste' : d[k] === undefined ? 'rate' : 'faux'; n[q]++; if (q !== 'juste') dit.push(`${e.home}-${e.away} ${e.clock} : ${k} ${d[k] ?? 'absent'}`); }
  return { ...n, dit };
}
{ // la période entre les deux scores, à leur taille et presque contre eux : « 12 », période 2, ce n'est pas « 122 »
  const dit = [], F = g.FORMES.serre; let bon = 0, n = 0;
  const essai = (e, cam, coins, vrais = coins) => { const r = juge(o.warp(o.decodeJpeg(o.encodeJpeg(g.camera(g.tableau(e, F), { ...cam, coins: vrais }), 88)), coins), e); n += 4; bon += r.juste; dit.push(...r.dit.map((t) => `période ${e.period} : ${t}`)); };
  const face = g.place({ angle: 6, haut: 6, large: 0.5 }), mur = g.mur(14); for (const k of [1, 11, 19, 28, 45, 55]) essai(E(12, 9, 2, '6:47'), { graine: k, mur, w: 960, h: 540 }, face, face.map(([x, y], i) => [x + Math.sin(k * 7 + i) * 0.001, y + Math.cos(k * 5 + i) * 0.001]));
  for (const [s, home, period, away] of [[12, 83, 2, 76], [35, 71, 1, 12], [40, 96, 3, 11], [77, 10, 3, 12], [118, 12, 4, 97], [129, 11, 4, 31]]) for (const w of [960, 1280]) {
    const r = g.hasard(s * 131 + 5), al = (a, b) => a + (b - a) * r(), coins = g.place({ angle: al(-22, 22), haut: al(2, 12), large: al(0.38, 0.75), cx: al(0.45, 0.55), cy: al(0.45, 0.55), roulis: al(-2, 2) }); essai(E(home, away, period, '2:20'), { graine: s, mur: g.mur(s % 30), lumiere: 1.45, w, h: w * 9 / 16 }, coins);
  }
  check('Période entre les deux scores, à leur taille : jamais collée à l’un d’eux', bon === n, `${bon}/${n}${dit.length ? ' · ' + dit.slice(0, 6).join(' · ') : ''}`);
}
{ // le match est affiché, et les voyants des temps morts brillent : deux ronds l'un sous l'autre ne sont ni un « 1 », ni une faute, ni la période ; et les vraies fautes sont trouvées quand même
  const dit = []; let bon = 0, n = 0, k = 0; const mur = g.mur(9);
  for (const nom of ['gymnase', 'trois', 'gauche']) for (const voyants of [[2, 1], [2, 2], [3, 3], [3, 2]]) for (const plus of [{ period: '' }, { period: '', homeFouls: '3', awayFouls: '2' }, { homeFouls: '3', awayFouls: '2' }]) {
    const e = { homeFouls: '', awayFouls: '', ...E(34, 31, 2, '6:47'), ...plus }, coins = g.place({ angle: [6, -12, 0, 15, -5][k++ % 5], haut: 5, large: [0.5, 0.62, 0.7][k % 3] }), im = g.camera(g.tableau(e, { ...g.FORMES[nom], tempsMorts: voyants }), { graine: k, coins, mur, w: 1280, h: 720 });
    const l = o.autoDetect(o.warp(o.decodeJpeg(o.encodeJpeg(im, 88)), coins), { fouls: true }).filter((f) => f.guess !== 'none'), lu = Object.fromEntries(l.map((f) => [f.guess, f.text]));
    n++; const mal = ['home', 'away', 'clock', 'period', 'homeFouls', 'awayFouls'].filter((r) => (lu[r] ?? '') !== e[r].replace(':', '')); if (!mal.length) bon++; else dit.push(`${nom}, voyants ${voyants.join(' et ')} : ${mal.map((r) => `${r} ${e[r] || 'éteint'} → ${lu[r] ?? 'absent'}`).join(', ')}`);
  }
  check('Voyants des temps morts allumés : jamais pris pour un nombre, et les vraies fautes sont trouvées', bon === n, `${bon}/${n}${dit.length ? ' · ' + dit.slice(0, 6).join(' · ') : ''}`);
}
{ // sur certains tableaux, les fautes sont aussi grandes que le score : c'est quand même le score du haut, même s'il finit par un « 1 »
  const C = g.CASES, dit = []; let bon = 0, n = 0; const bas = (c) => ({ ...c, y: 376, h: 104, x: c.x.map(([x]) => [x, 58]) }), forme = { ...g.FORMES.gymnase, cases: { ...C, homeFouls: bas(C.homeFouls), awayFouls: bas(C.awayFouls) } };
  for (const [k, [h, a, f, v]] of [[1, 8, 3, 8], [5, 1, 4, 8], [11, 40, 0, 2], [34, 31, 4, 5], [0, 0, 0, 0], [7, 71, 1, 3], [1, 1, 5, 2], [66, 73, 9, 6]].entries()) {
    const e = { ...E(h, a, 1 + k % 4, '6:47'), homeFouls: String(f), awayFouls: String(v) }, coins = g.place({ angle: [6, -12, 0, 15][k % 4], haut: 5, large: k % 2 ? 0.52 : 0.7 }), l = o.autoDetect(o.warp(o.decodeJpeg(o.encodeJpeg(g.camera(g.tableau(e, forme), { graine: k + 1, coins, mur: g.mur(k), w: 1280, h: 720 }), 88)), coins), { fouls: true }), d = Object.fromEntries(l.map((x) => [x.guess, x.text]));
    n++; const mal = ['home', 'away', 'clock', 'period', 'homeFouls', 'awayFouls'].filter((r) => d[r] !== e[r].replace(':', '')); if (!mal.length) bon++; else dit.push(`${h}-${a}, fautes ${f} et ${v} : ${mal.map((r) => `${r} ${d[r] ?? 'absent'}`).join(', ')}`);
  }
  check('Fautes aussi grandes que le score : chacun garde son rôle', bon === n, `${bon}/${n}${dit.length ? ' · ' + dit.join(' · ') : ''}`);
}
const ok = results.every(Boolean); console.log(ok ? `\nCONFUSIONS OK (${results.length} vérifications)` : '\nCONFUSIONS KO'); process.exitCode = ok ? 0 : 1;
