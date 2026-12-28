// D'un match à l'autre, la caméra n'est pas réglée pareil : image plus sombre ou plus claire que le jour du réglage. Un chiffre à moitié éteint en devient
// un autre (« 66 » lu « 1 ») : le seuil doit suivre la lumière des LED, et trop sombre, rien ne doit être lu.
const o = require('../src/ocr'), g = require('./gymnase');
const results = [], check = (n, ok, d = '') => { results.push(!!ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };
const chiffres = (t) => t.replace(/[:.]/, ''), usure = 0.45; // sur un vrai tableau, les traits ne brillent pas tous autant
const E = [{ home: '66', away: '73', clock: '4:12', period: '4', homeFouls: '4', awayFouls: '1' }, { home: '0', away: '0', clock: '10:00', period: '1', homeFouls: '3', awayFouls: '2' }, { home: '104', away: '98', clock: '31.4', period: '4', homeFouls: '4', awayFouls: '5' }, { home: '87', away: '20', clock: '1:35', period: '3', homeFouls: '2', awayFouls: '3' }];
const voir = (e, forme, graine, lumiere) => g.camera(g.tableau(e, { ...forme, usure, graine }), { graine, lumiere });
const tests = [['gymnase', 1.5, 0.9], ['ligne', 1.5, 0.9], ['gymnase', 1.1, 0.6]]; // [forme, lumière du réglage, part à lire] : réglé dans une image trop sombre, un tableau très usé se lit moins, mais jamais faux
for (const [nom, jour, part] of tests) {
  const forme = g.FORMES[nom], regle = voir({ home: '12', away: '9', clock: '7:46', period: '1', homeFouls: '4', awayFouls: '2' }, forme, 3, jour), droit = o.warp(regle, g.COINS);
  const zones = o.autoDetect(droit, { fouls: true }).filter((z) => z.guess !== 'none').map((z) => ({ id: z.guess, field: z.guess, kind: z.guess === 'clock' ? 'clock' : 'score', ...z.zone })), appris = o.apprend(droit, zones);
  for (const z of zones) Object.assign(z, appris[z.id]);
  const n = { juste: 0, rien: 0, faux: 0 }, dit = [], parLumiere = {};
  for (const l of [0.3, 0.4, 0.5, 0.6, 0.7, 0.85, 1, 1.2, 1.4]) E.forEach((e, k) => {
    const r = o.readBoard(voir(e, forme, 10 + k, jour * l), { corners: g.COINS, zones }).results; parLumiere[l] ??= { juste: 0, sur: 0 };
    for (const z of zones) { const x = r[z.id], c = forme.cases[z.id], veut = chiffres(e[z.id] || '').slice(-(c ? c.x.length : 1)); if (!x || !c) continue; parLumiere[l].sur++; const lu = x.off ? '' : x.ok ? x.text : null; if (lu === veut) { n.juste++; parLumiere[l].juste++; } else if (!lu) { n.rien++; if (process.env.VOIR && l >= 0.7) console.log('   ', nom, jour, `×${l}`, z.id, veut, x.text, JSON.stringify({ sombre: x.sombre, conf: x.conf, thr: x.thr && Math.round(x.thr) })); } else { n.faux++; dit.push(`lumière ×${l} ${z.id} ${veut} lu ${lu}`); } }
  });
  check(`Tableau « ${nom} » réglé à ${jour} : jamais un chiffre faux, du très sombre au très clair`, !n.faux, `${n.juste} justes, ${n.rien} non lus, ${n.faux} faux${dit.length ? ' · ' + dit.slice(0, 5).join(' · ') : ''}`);
  const utile = Object.entries(parLumiere).filter(([l]) => l >= 0.7), bon = utile.reduce((s, [, v]) => s + v.juste, 0), sur = utile.reduce((s, [, v]) => s + v.sur, 0);
  check(`Tableau « ${nom} » réglé à ${jour} : un tiers plus sombre ou plus clair, ${part > 0.8 ? 'presque tout' : 'plus de la moitié'} se lit encore`, bon >= part * sur, `${bon}/${sur}`);
}
{ // LED éblouissantes qui bavent, traits usés : la lumière d'à côté ne passe ni pour un trait allumé, ni pour un trait éteint
  let juste = 0, sur = 0; const faux = [];
  for (const nom of ['gymnase', 'serre', 'etroit', 'gauche']) for (const [bave, lumiere] of [[0.5, 1.5], [1, 1.5], [0.5, 2.5]]) for (const u of [0, usure]) E.forEach((e, k) => {
    const f = g.FORMES[nom], cadres = g.cadres(f, e), r = o.readBoard(g.camera(g.tableau(e, { ...f, usure: u, graine: 10 + k }), { graine: k, lumiere, bave }), { corners: g.COINS, zones: cadres }).results;
    for (const z of cadres) { const veut = chiffres(e[z.id]).slice(-f.cases[z.id].x.length), x = r[z.id]; sur++; if (x.ok && x.text === veut) juste++; else if (x.ok) faux.push(`${nom} ×${lumiere} bave ${bave} ${z.id} ${veut} lu ${x.text}`); else if (process.env.VOIR) console.log('   ', nom, `×${lumiere} bave ${bave} usure ${u}`, z.id, veut, x.text); }
  });
  check('LED qui bavent : jamais un chiffre faux', !faux.length, faux.slice(0, 5).join(' · ')); check('LED qui bavent : les nombres se lisent encore', juste >= 0.97 * sur, `${juste}/${sur}`);
}
{ // un câble pend devant le chrono : trop sombre pour compter le jour du réglage, assez clair pour passer le seuil un jour où l'image est plus lumineuse
  const f = g.FORMES.gymnase, vu = (e, lumiere, cable) => o.warp(g.camera(g.tableau(e, { ...f, cable }), { lumiere, graine: 5 }), g.COINS), e0 = { home: '66', away: '30', clock: '10:00', period: '2' }, zones = g.cadres(f, e0), appris = o.apprend(vu(e0, 1.2, 100), zones); for (const z of zones) Object.assign(z, appris[z.id]);
  const T = ['10:00', '9:41', '8:26', '7:03', '6:58', '5:35', '4:12', '3:49', '2:07', '1:30', '0:52', '31.4', '8.4'], lus = T.map((clock, k) => [clock, o.readZones(vu({ home: '66', away: '30', clock, period: '2' }, k % 2 ? 1.6 : 1.7, 100), zones).clock]);
  const faux = lus.filter(([t, r]) => r.ok && r.text !== chiffres(t)), juste = lus.filter(([t, r]) => r.ok && r.text === chiffres(t) && (r.value.format === 'tenths') === t.includes('.')).length;
  check('Un câble devant le chrono, image plus claire qu\'au réglage : le chrono se lit encore, jamais faux', !faux.length && juste >= 0.8 * T.length, // devant un 5 ou un 6 des dizaines, il pourrait passer pour un trait de plus
    `${juste}/${T.length} · ` + lus.filter(([t, r]) => !r.ok || r.text !== chiffres(t)).map(([t, r]) => `${t} lu ${r.text}${r.ok ? '' : ' refusé'}`).join(' · '));
}
{ // tableau éteint, à la mi-temps ou à la fin : les LED éteintes se devinent, ce ne sont pas des 8
  const zones = g.cadres({ cases: g.CASES }, { home: '88', away: '88', period: '8', clock: '88:88' }).map((z) => ({ ...z, clarte: 255 })), lus = [];
  for (const eteint of [0.13, 0.3, 0.45]) for (const lumiere of [1, 1.5, 2]) { const r = o.readBoard(g.camera(g.tableau({}, { eteint }), { lumiere }), { corners: g.COINS, zones }).results; for (const z of zones) if (r[z.id].ok) lus.push(`${eteint} ×${lumiere} ${z.id} ${r[z.id].text}`); }
  check('Tableau éteint : rien n\'est lu, même si ses LED éteintes se voient', !lus.length, lus.slice(0, 6).join(' · '));
}
const ok = results.every(Boolean); console.log(ok ? `\nLUMIÈRE OK (${results.length} vérifications)` : '\nLUMIÈRE KO'); process.exitCode = ok ? 0 : 1;
