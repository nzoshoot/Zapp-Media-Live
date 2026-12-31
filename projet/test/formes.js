// Chaque salle a son tableau : l'assistant doit trouver tout seul qui est qui (scores, chrono, période, fautes), quelle que soit la forme, et quel que soit
// le moment du réglage : avant le match à 0-0, en plein match, ou dans la dernière minute.
const o = require('../src/ocr'), g = require('./gymnase');
const results = [], check = (n, ok, d = '') => { results.push(!!ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };
const E = (home, away, period, clock, plus = {}) => ({ home: String(home), away: String(away), period: String(period), clock, ...plus });
const MOMENTS = [E(0, 0, 1, '10:00'), E(2, 0, 1, '9:41'), E(1, 7, 1, '8:15'), E(12, 9, 1, '6:47'), E(11, 21, 2, '1:11'), E(34, 31, 2, '0:01'), E(47, 58, 3, '10:00'), E(88, 71, 4, '31.4'), E(77, 74, 4, '8.4'), E(66, 73, 4, '3:33')];
// Ce que l'assistant propose, comparé à ce qui est allumé : { juste, faux : pris pour autre chose, rate : pas trouvé }
function juge(board, e) {
  const d = Object.fromEntries(o.autoDetect(board).filter((f) => f.guess !== 'none').map((f) => [f.guess, f.text])), n = { juste: 0, faux: 0, rate: 0 }, dit = [];
  for (const k of ['home', 'away', 'period', 'clock']) { const veut = e[k].replace(/[:.]/, ''), q = d[k] === veut ? 'juste' : d[k] === undefined ? 'rate' : 'faux'; n[q]++; if (q !== 'juste') dit.push(`${e.home}-${e.away} ${e.clock} : ${k} ${d[k] ?? 'absent'}`); }
  return { ...n, dit };
}
for (const [nom, forme] of Object.entries(g.BEAUX)) for (const [vue, voir] of [['de face', (t) => t], ['par la caméra', (t, k) => o.warp(g.camera(t, { graine: k + 1, w: 1280, h: 720 }), g.COINS)]]) {
  const t = { juste: 0, faux: 0, rate: 0 }, dit = []; MOMENTS.forEach((e, k) => { const r = juge(voir(g.tableau(e, forme), k), e); t.juste += r.juste; t.faux += r.faux; t.rate += r.rate; dit.push(...r.dit); });
  check(`Tableau « ${nom} » ${vue} : scores, période et chrono trouvés tout seuls`, !t.faux && !t.rate, `${t.juste}/${MOMENTS.length * 4}${dit.length ? ` · ${t.faux} pris pour autre chose · ` + dit.slice(0, 5).join(' · ') : ''}`);
}
{ // sur beaucoup de tableaux « : » clignote : l'image peut tomber au moment où il est éteint
  const dit = []; let bon = 0, n = 0;
  for (const nom of ['gymnase', 'compact', 'ligne', 'etroit', 'penche']) for (const e of [E(0, 0, 1, '10:00'), E(34, 31, 2, '6:47')]) { const forme = g.FORMES[nom], sans = { ...forme, cases: { ...forme.cases, clock: { ...forme.cases.clock, points: undefined } } }, r = juge(o.warp(g.camera(g.tableau(e, sans)), g.COINS), e); n += 4; bon += r.juste; dit.push(...r.dit.map((t) => `${nom} ${t}`)); }
  check('« : » éteint au moment du réglage : le chrono est trouvé quand même', bon === n, `${bon}/${n}${dit.length ? ' · ' + dit.slice(0, 5).join(' · ') : ''}`);
}
{ // sur une photo bien claire, les deux points du chrono ne sont pas un nombre de plus à trier
  const trop = []; let n = 0;
  for (const [nom, forme] of Object.entries(g.BEAUX)) for (const [k, e] of MOMENTS.entries()) { n++; const coins = g.place({ angle: 4, haut: 5, large: 0.86, cy: 0.48, format: 4 / 3 }), l = o.autoDetect(o.warp(g.camera(g.tableau(e, forme), { graine: k + 1, w: 1600, h: 1200, coins, lumiere: 1.6 }), coins), { fouls: true }).filter((f) => f.guess === 'none'); if (l.length) trop.push(`${nom} ${e.clock} : ${l.map((f) => f.text).join(' ')}`); }
  check('Photo bien claire : aucun nombre en trop', !trop.length, `${n - trop.length}/${n} · ${trop.slice(0, 5).join(' · ')}`);
}
{ // le tableau n'est pas encore allumé, seuls les voyants des temps morts brillent : ce ne sont pas des nombres, même « pas sûrs »
  const trop = []; let n = 0; const eteint = { home: '', away: '', period: '', clock: '', homeFouls: '', awayFouls: '' };
  for (const nom of Object.keys(g.BEAUX)) for (const k of nom === 'gymnase' ? [6, 7, 16] : [1, 2, 3]) { n++; const coins = g.COINS.map(([x, y], i) => [x + Math.sin(k * 7 + i) * 0.001, y + Math.cos(k * 5 + i) * 0.001]), l = o.autoDetect(o.warp(o.decodeJpeg(o.encodeJpeg(g.camera(g.tableau(eteint, g.FORMES[nom]), { graine: k, coins }), 88)), g.COINS), { fouls: k % 2 === 0 }); if (l.length) trop.push(`${nom} : ${l.map((f) => `${f.guess} ${f.text}`).join(', ')}`); }
  check('Tableau éteint : rien n’est trouvé, pas même un voyant', !trop.length, `${n - trop.length}/${n}${trop.length ? ' · ' + trop.slice(0, 5).join(' · ') : ''}`);
}
const ok = results.every(Boolean); console.log(ok ? `\nFORMES OK (${results.length} vérifications)` : '\nFORMES KO'); process.exitCode = ok ? 0 : 1;
