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
for (const [nom, forme] of Object.entries(g.FORMES)) for (const [vue, voir] of [['de face', (t) => t], ['par la caméra', (t, k) => o.warp(g.camera(t, { graine: k + 1, w: 1280, h: 720 }), g.COINS)]]) {
  const t = { juste: 0, faux: 0, rate: 0 }, dit = []; MOMENTS.forEach((e, k) => { const r = juge(voir(g.tableau(e, forme), k), e); t.juste += r.juste; t.faux += r.faux; t.rate += r.rate; dit.push(...r.dit); });
  check(`Tableau « ${nom} » ${vue} : scores, période et chrono trouvés tout seuls`, !t.faux && !t.rate, `${t.juste}/${MOMENTS.length * 4}${dit.length ? ` · ${t.faux} pris pour autre chose · ` + dit.slice(0, 5).join(' · ') : ''}`);
}
{ // sur beaucoup de tableaux « : » clignote : l'image peut tomber au moment où il est éteint
  const dit = []; let bon = 0, n = 0;
  for (const nom of ['gymnase', 'compact', 'ligne', 'etroit', 'penche']) for (const e of [E(0, 0, 1, '10:00'), E(34, 31, 2, '6:47')]) { const forme = g.FORMES[nom], sans = { ...forme, cases: { ...forme.cases, clock: { ...forme.cases.clock, points: undefined } } }, r = juge(o.warp(g.camera(g.tableau(e, sans)), g.COINS), e); n += 4; bon += r.juste; dit.push(...r.dit.map((t) => `${nom} ${t}`)); }
  check('« : » éteint au moment du réglage : le chrono est trouvé quand même', bon === n, `${bon}/${n}${dit.length ? ' · ' + dit.slice(0, 5).join(' · ') : ''}`);
}
{ // quelqu'un devant un score, ou un score pas encore allumé : la période ou une faute ne doit pas prendre sa place
  for (const [cache, reste] of [['home', 'away'], ['away', 'home']]) {
    const faux = [], rates = []; let n = 0;
    for (const [nom, forme] of Object.entries(g.FORMES)) for (const [k, e] of MOMENTS.entries()) for (const plus of forme.cases.homeFouls ? [{}, { homeFouls: '3', awayFouls: '2', homeNum: '12', awayNum: '7' }] : [{}]) {
      if (e.clock === '1:11' || (plus.homeFouls && (e[reste] === '1' || /[.]/.test(e.clock)))) continue; // que des « 1 » : rien ne dit la largeur d'une case, ni si ce n'est pas un reflet ; dernière minute : les numéros des joueurs touchent le chrono
      const l = o.autoDetect(o.warp(g.camera(g.tableau({ ...e, ...plus, [cache]: '' }, forme), { graine: k + 1, w: 1280, h: 720 }), g.COINS)), d = Object.fromEntries(l.filter((f) => f.guess !== 'none').map((f) => [f.guess, f.text])), dit = `${nom} ${e.home}-${e.away} ${e.clock}${plus.homeFouls ? ' avec fautes' : ''}`; n++;
      if (d[cache] !== undefined) faux.push(`${dit} : ${d[cache]} pris pour ${cache}`); for (const x of [reste, 'period', 'clock']) if (d[x] !== e[x].replace(/[:.]/, '')) (d[x] === undefined ? rates : faux).push(`${dit} : ${x} ${d[x] ?? 'absent'}`);
    }
    check(`Score ${cache === 'home' ? 'à domicile' : 'extérieur'} caché : aucun autre nombre ne prend sa place`, !faux.length, `${n - new Set(faux.map((t) => t.split(' : ')[0])).size}/${n} · ${faux.slice(0, 4).join(' · ')}`);
    check('… et les autres sont trouvés comme d’habitude', !rates.length, `${rates.length} oubliés sur ${3 * n} · ${rates.slice(0, 4).join(' · ')}`);
  }
}
{ // sur une photo bien claire, les deux points du chrono ne sont pas un nombre de plus à trier
  const trop = []; let n = 0;
  for (const [nom, forme] of Object.entries(g.FORMES)) for (const [k, e] of MOMENTS.entries()) { n++; const coins = g.place({ angle: 4, haut: 5, large: 0.86, cy: 0.48, format: 4 / 3 }), l = o.autoDetect(o.warp(g.camera(g.tableau(e, forme), { graine: k + 1, w: 1600, h: 1200, coins, lumiere: 1.6 }), coins), { fouls: true }).filter((f) => f.guess === 'none'); if (l.length) trop.push(`${nom} ${e.clock} : ${l.map((f) => f.text).join(' ')}`); }
  check('Photo bien claire : aucun nombre en trop', !trop.length, `${n - trop.length}/${n} · ${trop.slice(0, 5).join(' · ')}`);
}
const ok = results.every(Boolean); console.log(ok ? `\nFORMES OK (${results.length} vérifications)` : '\nFORMES KO'); process.exitCode = ok ? 0 : 1;
