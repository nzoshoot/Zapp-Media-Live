// Au moment du réglage, un score est caché ou pas encore allumé : la période, une faute ou le numéro d'un joueur ne doit pas prendre sa place, et les autres nombres sont trouvés comme d'habitude.
const o = require('../src/ocr'), g = require('./gymnase');
const results = [], check = (n, ok, d = '') => { results.push(!!ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };
const E = (home, away, period, clock, plus = {}) => ({ home: String(home), away: String(away), period: String(period), clock, ...plus });
const MOMENTS = [E(0, 0, 1, '10:00'), E(2, 0, 1, '9:41'), E(1, 7, 1, '8:15'), E(12, 9, 1, '6:47'), E(11, 21, 2, '1:11'), E(34, 31, 2, '0:01'), E(47, 58, 3, '10:00'), E(88, 71, 4, '31.4'), E(77, 74, 4, '8.4'), E(66, 73, 4, '3:33')];
{ // quelqu'un devant un score, ou un score pas encore allumé : la période ou une faute ne doit pas prendre sa place
  for (const [cache, reste] of [['home', 'away'], ['away', 'home']]) {
    const faux = [], rates = []; let n = 0;
    for (const [nom, forme] of Object.entries(g.BEAUX)) for (const [k, e] of MOMENTS.entries()) for (const plus of forme.cases.homeFouls ? [{}, { homeFouls: '3', awayFouls: '2', homeNum: '12', awayNum: '7' }] : [{}]) {
      if (e.clock === '1:11' || (plus.homeFouls && (e[reste] === '1' || /[.]/.test(e.clock)))) continue; // que des « 1 » : rien ne dit la largeur d'une case, ni si ce n'est pas un reflet ; dernière minute : les numéros des joueurs touchent le chrono
      const l = o.autoDetect(o.warp(g.camera(g.tableau({ ...e, ...plus, [cache]: '' }, forme), { graine: k + 1, w: 1280, h: 720 }), g.COINS)), d = Object.fromEntries(l.filter((f) => f.guess !== 'none').map((f) => [f.guess, f.text])), dit = `${nom} ${e.home}-${e.away} ${e.clock}${plus.homeFouls ? ' avec fautes' : ''}`; n++;
      if (d[cache] !== undefined) faux.push(`${dit} : ${d[cache]} pris pour ${cache}`); for (const x of [reste, 'period', 'clock']) if (d[x] !== e[x].replace(/[:.]/, '')) (d[x] === undefined ? rates : faux).push(`${dit} : ${x} ${d[x] ?? 'absent'}`);
    }
    check(`Score ${cache === 'home' ? 'à domicile' : 'extérieur'} caché : aucun autre nombre ne prend sa place`, !faux.length, `${n - new Set(faux.map((t) => t.split(' : ')[0])).size}/${n} · ${faux.slice(0, 4).join(' · ')}`);
    check('… et les autres sont trouvés comme d’habitude', !rates.length, `${rates.length} oubliés sur ${3 * n} · ${rates.slice(0, 4).join(' · ')}`);
  }
}
const ok = results.every(Boolean); console.log(ok ? `\nFORMES CACHÉES OK (${results.length} vérifications)` : '\nFORMES CACHÉES KO'); process.exitCode = ok ? 0 : 1;
