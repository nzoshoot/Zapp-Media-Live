// Les fautes d'équipe lues sur le tableau : trouver les deux bons chiffres, les lire de 0 à 9, et se taire au moindre doute.
const o = require('../src/ocr'), fs = require('fs'), g = require('./gymnase');
const results = [], check = (n, ok, d = '') => { results.push(!!ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };
const MATCH = { home: '66', away: '73', period: '4', clock: '3:33' }, avec = (homeFouls, awayFouls, plus = {}) => ({ ...MATCH, homeFouls: String(homeFouls), awayFouls: String(awayFouls), ...plus });
const vue = (e, k = 0, opts = {}, forme = {}) => o.warp(g.camera(g.tableau(e, forme), { graine: k + 1, coins: g.COINS.map(([x, y], i) => [x + Math.sin(k * 7 + i) * 0.0012, y + Math.cos(k * 5 + i) * 0.0012]), ...opts }), g.COINS);
// Ce que l'assistant propose : { homeFouls: '1', awayFouls: '4', home: '66', ... }
const devine = (board, opts = { fouls: true }) => Object.fromEntries(o.autoDetect(board, opts).filter((f) => f.guess !== 'none').map((f) => [f.guess, f.text]));
const zonesDe = (board) => o.autoDetect(board, { fouls: true }).filter((f) => f.guess !== 'none').map((f) => ({ id: f.guess, field: f.guess, kind: f.guess === 'clock' ? 'clock' : 'score', ...f.zone }));
const lu = (r) => (r.off ? 'éteint' : r.ok ? r.value : '?');

// ---------- Trouver la paire ----------
{
  const rates = []; let n = 0;
  for (let a = 0; a < 10; a++) for (const b of [0, 1, 4, 7]) { n++; const d = devine(vue(avec(a, b), n)); if (d.homeFouls !== String(a) || d.awayFouls !== String(b) || d.home !== '66' || d.away !== '73' || d.period !== '4' || d.clock !== '333') rates.push(`${a}/${b} → ${JSON.stringify(d)}`); }
  check('Les deux chiffres jaunes du bas sont trouvés, et rien d\'autre ne bouge', !rates.length, `${n - rates.length}/${n}${rates.length ? ' · ' + rates.slice(0, 3).join(' · ') : ''}`);
  const d = devine(vue(avec(1, 4)), {}); check('Sans fautes dans le sport : ils ne sont pas proposés', !d.homeFouls && !d.awayFouls && d.period === '4', JSON.stringify(d));
  const e = devine(vue(MATCH)); check('Fautes éteintes : rien n\'est inventé', !e.homeFouls && !e.awayFouls && e.home === '66' && e.period === '4', JSON.stringify(e));
  const j = devine(vue(avec(1, 4, { homeNum: '12' }))); check('Numéro d\'un joueur allumé à côté : on attend, rien n\'est proposé', !j.homeFouls && !j.awayFouls, JSON.stringify(j));
  const p = devine(vue(avec(3, 2, { period: '' }))); check('Période éteinte : une faute n\'est jamais prise pour la période', p.homeFouls === '3' && p.awayFouls === '2' && !p.period, JSON.stringify(p));
  const s = devine(vue({ ...avec(3, 2), home: '5', away: '8' })); check('Petit score, 5 à 8 : le score reste le score', s.home === '5' && s.away === '8' && s.homeFouls === '3' && s.awayFouls === '2', JSON.stringify(s));
}
{ // deux paires de chiffres identiques, fautes et temps morts : impossible de savoir laquelle est la bonne
  const cases = { ...g.CASES, homeTM: { y: 262, h: 86, col: g.JAUNE, x: [[50, 56]] }, awayTM: { y: 262, h: 86, col: g.JAUNE, x: [[794, 56]] } };
  const d = devine(vue(avec(3, 2, { homeTM: '1', awayTM: '2' }), 0, {}, { cases, tempsMorts: [], lettres: false })); check('Deux paires possibles (fautes et temps morts) : aucune n\'est choisie', !d.homeFouls && !d.awayFouls, JSON.stringify(d));
}
{ // la vraie photo si elle est là, et le tableau dessiné : une faute à gauche, quatre à droite
  const base = [[283, 333], [1530, 465], [1583, 1150], [277, 1085]].map(([x, y]) => [x / 2000, y / 1500]), h = g.hasard(11); let bon = 0, n = 0, faux = 0;
  for (const f of require('./image-tableau').toutes) { const img = o.decodeJpeg(fs.readFileSync(f)); for (let k = 0; k < 20; k++) { n++; const d = devine(o.warp(img, base.map(([x, y]) => [x + (h() - 0.5) * 0.02, y + (h() - 0.5) * 0.02]))); if (d.homeFouls === '1' && d.awayFouls === '4' && d.home === '66' && d.period === '4') bon++; else if (d.homeFouls || d.awayFouls) { faux++; console.log('  ', JSON.stringify(d)); } } }
  check('Sur l\'image du vrai tableau, coins posés plus ou moins bien : 1 et 4, jamais autre chose', !faux && bon >= 0.9 * n, `${bon}/${n}, ${faux} fausses`);
}

// ---------- Lire la faute ----------
for (const [nom, a, b] of [['1 et 4', 1, 4], ['0 et 0', 0, 0], ['1 et 1', 1, 1], ['8 et 3', 8, 3]]) {
  const zones = zonesDe(vue(avec(a, b))), rates = []; let n = 0;
  for (let v = 0; v < 11; v++) { const h = v === 10 ? '' : v, w = v === 0 ? '' : 10 - v, r = o.readZones(vue(avec(h, w), v), zones); for (const [id, x] of [['homeFouls', h], ['awayFouls', w]]) { n++; const veut = x === '' ? 'éteint' : Number(x); if (!r[id] || lu(r[id]) !== veut || r[id].near) rates.push(`${id} ${veut} → ${r[id] ? lu(r[id]) + (r[id].near ? ' à côté' : '') : 'pas de zone'}`); } }
  check(`Salle réglée à ${nom} fautes : de 0 à 9 et la case éteinte`, !rates.length, `${n - rates.length}/${n}${rates.length ? ' · ' + rates.slice(0, 5).join(' · ') : ''}`);
}
{ // le numéro d'un joueur s'allume à côté : la faute se lit toujours, et l'appli sait qu'il y a quelqu'un à côté
  const zones = zonesDe(vue(avec(1, 4))), rates = []; let n = 0;
  for (const [h, num, w, num2] of [[2, '12', 4, ''], [2, '7', 4, ''], [2, '10', 4, '4'], [5, '', 3, '15'], [1, '11', 1, '11'], ['', '23', 4, '']]) { n++; const r = o.readZones(vue(avec(h, w, { homeNum: num, awayNum: num2 }), n), zones), t = `${lu(r.homeFouls)}${r.homeFouls.near ? '*' : ''} ${lu(r.awayFouls)}${r.awayFouls.near ? '*' : ''}`, veut = `${h === '' ? 'éteint' : h}${num ? '*' : ''} ${w}${num2 ? '*' : ''}`; if (t !== veut) rates.push(`${veut} → ${t}`); }
  check('Numéro d\'un joueur à côté : la faute reste juste, et c\'est signalé', !rates.length, `${n - rates.length}/${n}${rates.length ? ' · ' + rates.join(' · ') : ''}`);
}
{ // petites images, floues, caméra qui a bougé : jamais un chiffre faux
  const zones = zonesDe(vue(avec(1, 4))), n = { juste: 0, rien: 0, faux: 0 }, rates = []; let k = 0;
  for (const [l, flou] of [[1280, 3], [960, 1], [640, 1], [480, 1]]) for (let v = 0; v < 11; v++) { k++; const h = v === 10 ? '' : v, w = v === 0 ? '' : 10 - v, r = o.readZones(vue(avec(h, w), k, { w: l, h: Math.round(l * 9 / 16), flou }), zones); for (const [id, x] of [['homeFouls', h], ['awayFouls', w]]) { const veut = x === '' ? 'éteint' : Number(x), t = lu(r[id]); if (t === veut) n.juste++; else if (t === '?') n.rien++; else { n.faux++; rates.push(`${l}/${flou} ${id} ${veut} → ${t}`); } } }
  check('Images petites ou floues : jamais une faute fausse', !n.faux, `${n.juste} justes, ${n.rien} non lues, ${n.faux} fausses${rates.length ? ' · ' + rates.slice(0, 5).join(' · ') : ''}`);
  check('Images petites ou floues : au moins 95 lectures sur 100', n.juste >= 0.95 * (n.juste + n.rien + n.faux));
}
{ // ce qui n'est pas un chiffre : un reflet, un câble, un tableau éteint aux LED bien visibles, un cadre dessiné à la main
  const zones = zonesDe(vue(avec(3, 2))), W = 900, H = 506, sur = (e, dessin) => { const t = g.tableau(e); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = dessin(x, y); if (c) { const i = (y * W + x) * 4; for (let j = 0; j < 3; j++) t.data[i + j] = Math.max(t.data[i + j], c[j]); } } return o.warp(g.camera(t), g.COINS); };
  const reflet = o.readZones(sur(avec('', 2), (x, y) => (Math.hypot(x - 70, (y - 425) / 2) < 11 ? [255, 190, 60] : null)), zones); check('Un reflet dans la case n\'est pas une faute', !reflet.homeFouls.ok && !reflet.homeFouls.off, `lu ${lu(reflet.homeFouls)}`);
  const cable = o.readZones(sur(avec('', 2), (x) => (Math.abs(x - 96) < 5 ? [255, 190, 60] : null)), zones); check('Un câble clair qui traverse la case n\'est pas un « 1 »', !cable.homeFouls.ok && !cable.homeFouls.off, `lu ${lu(cable.homeFouls)}`);
  const main = (e, opts) => o.readZones(vue(e, 0, {}, opts), zones.map((z) => (z.field.endsWith('Fouls') ? { ...z, color: null, minBrightness: undefined } : z)));
  const nu = main(avec('', ''), { eteint: 0.3 }); check('Cadre dessiné à la main, LED éteintes bien visibles : la case reste éteinte', nu.homeFouls.off && nu.awayFouls.off, `lu ${lu(nu.homeFouls)} et ${lu(nu.awayFouls)}`);
  const allume = main(avec(5, 3), { eteint: 0.3 }); check('Même cadre, fautes allumées : 5 et 3', lu(allume.homeFouls) === 5 && lu(allume.awayFouls) === 3, `lu ${lu(allume.homeFouls)} et ${lu(allume.awayFouls)}`);
}

{ // un « 1 » tout seul est si fin que rien ne dit son penchant : un cadre tracé un point trop à gauche ne doit pas le faire refuser
  const z = { id: 'homeFouls', field: 'homeFouls', kind: 'score', samples: [], y: 368 / 500, w: 76 / 900, h: 110 / 500, mode: 'segments', color: '', sensitivity: 50, join: 0.04 }, rates = []; let n = 0;
  for (const [bord, chiffre] of [[39, 1], [38, 1], [40, 1], [39, 4], [39, 7], [39, 2]]) for (let k = 1; k <= 12; k++) {
    const coins = g.COINS.map(([x, y], i) => [x + Math.sin(k * 7 + i) * 0.001, y + Math.cos(k * 5 + i) * 0.001]), b = o.warp(o.decodeJpeg(o.encodeJpeg(g.camera(g.tableau(avec(chiffre, 4)), { graine: k, coins, w: 960, h: 540 }), 88)), coins), r = o.readZones(b, [{ ...z, x: bord / 900 }]).homeFouls; n++; if (lu(r) !== chiffre) rates.push(`bord ${bord} image ${k} : ${chiffre} → ${lu(r)}`);
  }
  check('Cadre tracé à la main, à un point près : un « 1 » se lit comme les autres chiffres', rates.length <= 0.03 * n && !rates.some((t) => !/[?]$/.test(t)), `${n - rates.length}/${n}${rates.length ? ' · ' + rates.slice(0, 6).join(' · ') : ''}`);
}

// ---------- En plein match : une salle déjà réglée, sans les fautes ----------
{
  const salle = zonesDe(vue({ home: '0', away: '0', period: '1', clock: '10:00' })), p = o.findFouls(vue(avec(2, 3), 4), salle);
  check('Salle réglée sans les fautes : la paire est trouvée pendant le match', p && p.map((z) => `${z.field} ${z.text}`).join(' ') === 'homeFouls 2 awayFouls 3', JSON.stringify(p && p.map((z) => [z.field, z.text])));
  if (p) { const zones = [...salle, ...p.map((z) => ({ ...z, id: z.field, kind: 'score' }))], r = o.readZones(vue(avec(4, 1), 5), zones); check('Les cadres trouvés servent aussitôt', lu(r.homeFouls) === 4 && lu(r.awayFouls) === 1 && r.home.value === 66 && r.away.value === 73, `${lu(r.homeFouls)} et ${lu(r.awayFouls)}, score ${r.home.value}-${r.away.value}`); }
  check('Fautes éteintes : rien à proposer', !o.findFouls(vue(MATCH), salle));
  check('Le score, à un chiffre de chaque côté, n\'est jamais proposé comme fautes', !o.findFouls(vue({ home: '5', away: '8', period: '1', clock: '9:41' }), salle));
}
const ok = results.every(Boolean); console.log(ok ? `\nLECTURE DES FAUTES OK (${results.length} vérifications)` : '\nLECTURE DES FAUTES KO'); process.exitCode = ok ? 0 : 1;
