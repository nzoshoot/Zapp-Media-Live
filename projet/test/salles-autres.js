// Plusieurs salles : réglée avant que l'appli garde des photos, préparée chez soi sur une photo, reconnue toute seule, filmée bien plus sombre. Jamais un faux score.
const fs = require('fs'), path = require('path'), { salle, sleep, VIDE } = require('./salle'), g = require('./gymnase'), o = require('../src/ocr'), { pousse } = require('./camera');
const results = []; const check = (n, c, e = '') => { results.push(!!c); console.log((c ? '✓ ' : '✗ ') + n + (e ? ` — ${e}` : '')); };
const cam = (forme, mur, p) => ({ w: 1280, h: 720, forme, salle: mur, coins: g.place(p) });
const C = cam('trois', 11, { angle: 12, haut: 8, large: 0.5, roulis: 1 }), C2 = cam('trois', 11, { angle: -12, haut: 11, large: 0.42, cx: 0.55, cy: 0.47 }), D = cam('ligne', 12, { angle: 6, haut: 8, large: 0.5 }), E = cam('gauche', 21, { angle: 9, haut: 9, large: 0.46, cx: 0.46 }), B = cam('compact', 30, { angle: -8, haut: 8, large: 0.48 });
const nombres = (jpeg, coins) => o.autoDetect(o.warp(o.decodeJpeg(Buffer.from(jpeg)), coins)).filter((f) => f.guess !== 'none').map((f) => ({ id: f.guess, field: f.guess, kind: f.guess === 'clock' ? 'clock' : 'score', ...f.zone, samples: [] }));
const dessin = (tab, { forme, salle, coins, ...plus }) => o.encodeJpeg(g.camera(g.tableau({ ...VIDE, ...tab }, g.FORMES[forme]), { coins, mur: g.mur(salle), ...plus }), 88);
const ancienne = (id, c) => ({ id, name: 'Gymnase ' + id, corners: c.coins, zones: nombres(dessin({}, c), c.coins) }); // le fichier que laissait la version d'avant

(async () => {
  const s = await salle(8973, 4605, [ancienne('c', C), ancienne('d', D)]), { cmd, montre, filme, attend, tient, score } = s, suite = (t) => (t ? `en ${t.toFixed(1)} s` : 'jamais');
  const faux = (...bons) => { const l = s.vus.filter((x) => !bons.includes(x)); s.vus = [score()]; return l; }, dit = (l) => (l.length ? ' · faux : ' + l : ''), la = () => s.S.config.ocr.profileId;
  const fiche = async (id) => (await fetch(`${s.base}/api/profile?id=${id}`)).json(), pret = async (id, f, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (f(await fiche(id))) return (Date.now() - t) / 1000 + 0.01; await sleep(150); } return 0; };

  const nouveau = async (profileId) => { await cmd('newMatch', { sport: 'basket', ...(profileId && { profileId }) }); await attend(() => score() === '0-0', 3000); s.vus = [score()]; };

  // Une salle d'avant : elle se lit comme avant, et prend sa photo toute seule
  filme(C); await cmd('config', { patch: { ocr: { source: 'Cam Tableau', enabled: true, fps: 4 } } }); await cmd('newMatch', { sport: 'basket', profileId: 'c' });
  montre({ home: '2' }); let t = await attend(() => score() === '2-0', 8000); check('Salle réglée avant : le score est lu', t, suite(t));
  t = await pret('c', (p) => p.repere, 6000); check('… et sa photo est prise toute seule', t, suite(t)); s.vus = [score()];
  filme(C2, { home: '4' }); t = await attend(() => score() === '4-0', 10000); let f = faux('2-0', '4-0'); check('… la caméra peut donc changer de place', t && !f.length, suite(t) + dit(f));
  montre({ period: '2', home: '6' }); await attend(() => score() === '6-0', 8000); t = await pret('c', (p) => (p.zones.find((z) => z.field === 'period') || {}).lignes, 12000); check('Deuxième période : la place de son chiffre est apprise aussi', t, suite(t));

  // Une salle d'avant, et la caméra a bougé depuis : surtout ne pas lire à côté
  await nouveau('d'); filme({ ...D, coins: pousse(D.coins, g.hasard(8), 1.4) }, { ...VIDE, home: '23', away: '17', clock: '6:48' });
  const calme = await tient(() => score() === '0-0', 11000); f = faux('0-0'); check('Salle d’avant, caméra déplacée depuis : rien n’est lu à côté', calme && !f.length && la() === 'd', score() + dit(f)); check('… et l’appli dit quoi faire', s.S.ocr.status === 'cherche' && /coins/.test(s.S.ocr.error), `${s.S.ocr.status} : ${s.S.ocr.error}`);

  // Préparée chez soi, sur une photo prise au téléphone : son score ne passe jamais à l'antenne
  const P = { ...E, w: 1600, h: 1200, lumiere: 1.9, coins: [[0.2, 0.3], [0.74, 0.27], [0.76, 0.66], [0.19, 0.63]] }, photo = dessin({ home: '66', away: '73', period: '4', clock: '4:12' }, P), post = (u, b) => fetch(s.base + u, { method: 'POST', body: JSON.stringify(b) }).then((r) => r.json());
  await nouveau(); filme(E, { ...VIDE }); await sleep(300);
  await post('/api/ocr/test-image', { dataUrl: 'data:image/jpeg;base64,' + Buffer.from(photo).toString('base64') }); const { found } = await post('/api/ocr/autodetect', { corners: P.coins });
  await cmd('profileSave', { profile: { id: 'e', name: 'Gymnase e', corners: P.coins, zones: found.filter((x) => x.guess !== 'none').map((x) => ({ id: x.guess, field: x.guess, kind: x.guess === 'clock' ? 'clock' : 'score', ...x.zone, samples: [] })) } });
  await cmd('config', { patch: { ocr: { profileId: 'e', enabled: true } } }); await sleep(5000); montre({ home: '3' }); t = await attend(() => score() === '3-0', 10000); f = faux('0-0', '3-0');
  check('Salle préparée sur une photo : trouvée par la caméra, et lue', t && !f.length && la() === 'e', suite(t) + dit(f));

  // Une photo ratée : un tableau sans inscriptions, pris de trop près dans le noir. Rien n'y dit où il sera dans l'image de la caméra : ses cadres tombent à côté, et « 23 » s'y lit « 27 »
  const R = { forme: 'compact', salle: 30, w: 1600, h: 900, lumiere: 0.25, coins: [[0.004, 0.004], [0.996, 0.004], [0.996, 0.996], [0.004, 0.996]] }, noire = s.vue({ home: '66', away: '73', period: '4', clock: '4:12' }, R);
  await nouveau(); filme(cam('compact', 30, { angle: -3, haut: 4, large: 0.923, cx: 0.428, cy: 0.564 }), { ...VIDE, home: '23', away: '17', clock: '6:48', period: '2' });
  await post('/api/ocr/test-image', { dataUrl: 'data:image/jpeg;base64,' + Buffer.from(noire).toString('base64') }); await cmd('profileSave', { profile: { id: 'r', name: 'Gymnase r', corners: R.coins, zones: nombres(noire, R.coins).map((z) => ({ ...z, color: '', minBrightness: undefined })) } });
  await cmd('newMatch', { sport: 'basket', profileId: 'r' }); const rate = await tient(() => score() === '0-0', 9000); f = faux('0-0'); check('Photo ratée : rien n’est lu à côté', rate && !f.length && la() === 'r', score() + dit(f)); check('… et l’appli dit quoi faire', s.S.ocr.status === 'cherche' && /4 coins/.test(s.S.ocr.error), `${s.S.ocr.status} : ${s.S.ocr.error}`);
  await cmd('config', { patch: { ocr: { useTestImage: false } } }); await s.regle('r'); t = await attend(() => score() === '23-17', 8000); f = faux('0-0', '23-17'); check('… ses 4 coins remis sur l’image de la caméra : elle est lue', t && !f.length, suite(t) + dit(f)); await cmd('profileDelete', { id: 'r' });

  // La salle est reconnue toute seule
  filme(C, { ...VIDE }); t = await attend(() => la() === 'c', 12000); check('Autre salle : reconnue toute seule', t && s.S.ocr.reconnue && s.S.ocr.reconnue.name === 'Gymnase c', `${suite(t)}, ${JSON.stringify(s.S.ocr.reconnue)}`);
  await nouveau(); filme(B, { ...VIDE }); await cmd('config', { patch: { ocr: { source: 'Cam Tableau', useTestImage: false } } }); await s.regle('b'); await pret('b', (p) => p.repere, 4000); check('Une nouvelle salle réglée pendant ce temps ne change pas la salle du match', la() === 'c'); t = await attend(() => la() === 'b', 12000); check('Tableau sans inscriptions : reconnu à ses nombres', t, suite(t));
  s.vus = [score()]; montre({ away: '2' }); t = await attend(() => score() === '0-2', 8000); f = faux('0-0', '0-2'); check('… et lu', t && !f.length, suite(t) + dit(f));

  // Bien plus sombre qu'au réglage
  filme({ ...B, lumiere: 0.6 }, { away: '5', clock: '7:31' }); t = await attend(() => score() === '0-5', 10000); montre({ away: '7', clock: '7:12' }); const t2 = await attend(() => score() === '0-7', 5000); f = faux('0-2', '0-5', '0-7');
  check('Image deux fois plus sombre : la lumière est réapprise', t && t2 && !f.length, `${suite(t)}, puis ${suite(t2)}` + dit(f));

  const ok = results.every(Boolean); console.log(ok ? `\nAUTRES SALLES OK (${results.length} vérifications)` : '\nAUTRES SALLES KO'); await s.mock.close(); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
