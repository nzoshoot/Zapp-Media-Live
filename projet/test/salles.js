// Une salle réglée, et la caméra qui n'est plus tout à fait au même endroit : un coup, une autre place, quelqu'un devant, un tableau inconnu. Le match continue, sans jamais un faux score.
const fs = require('fs'), path = require('path'), { salle, sleep, VIDE } = require('./salle'), g = require('./gymnase'), { pousse } = require('./camera');
const results = []; const check = (n, c, e = '') => { results.push(!!c); console.log((c ? '✓ ' : '✗ ') + n + (e ? ` — ${e}` : '')); };

(async () => {
  const s = await salle(8971, 4603), { cmd, montre, filme, attend, tient, score } = s, suite = (t) => (t ? `en ${t.toFixed(1)} s` : 'jamais');
  const A = { w: 1280, h: 720, forme: 'gymnase', salle: 3, coins: g.place({ angle: 10, haut: 8, large: 0.52, roulis: 1 }) }, sans = (...bons) => { const faux = s.vus.filter((x) => !bons.includes(x)); s.vus = [score()]; return faux; };
  const fiche = async (id) => (await fetch(`${s.base}/api/profile?id=${id}`)).json(), photos = () => { try { return fs.readdirSync(path.join(s.dir, 'photos-salles')).length; } catch (e) { return 0; } };

  // Le réglage garde la photo de la salle
  filme(A); await cmd('config', { patch: { ocr: { source: 'Cam Tableau', enabled: false, fps: 4 } } }); await s.regle('a');
  let p; for (let i = 0; i < 40 && !(p && p.repere); i++) { await sleep(100); p = await fiche('a'); }
  check('Salle réglée : sa photo est gardée, et la place de chaque chiffre est apprise', p.repere && photos() === 1 && p.zones.every((z) => z.field === 'period' || (z.lignes && z.clarte)), `${photos()} photo, ${p.zones.filter((z) => z.lignes).length} nombres`); // la période attendra le « 2 » : un « 1 » n'a ni barre en haut ni barre en bas
  await cmd('newMatch', { sport: 'basket', profileId: 'a' }); await cmd('config', { patch: { ocr: { enabled: true } } });
  montre({ home: '2' }); let t = await attend(() => score() === '2-0', 8000); check('Le score est lu', t, `${score()} ${suite(t)}`);

  // La caméra reçoit un coup, pendant le match
  montre({ home: '7', clock: '8:41' }); await attend(() => score() === '7-0', 8000); montre({ away: '3', clock: '8:20' }); await attend(() => score() === '7-3', 8000); s.vus = [score()];
  const r = g.hasard(5); let coins = A.coins; const temps = [];
  for (let i = 0; i < 4; i++) { coins = pousse(coins, r, 1); filme({ ...A, coins }, { home: String(9 + 2 * i), clock: `8:1${i}` }); temps.push(await attend(() => score() === `${9 + 2 * i}-3`, 6000)); }
  let faux = sans('7-3', '9-3', '11-3', '13-3', '15-3'); check('Quatre coups dans la caméra : le score continue d’être lu', temps.every(Boolean) && !faux.length, temps.map(suite).join(', ') + (faux.length ? ' · faux : ' + faux : ''));
  await sleep(500); const q = await fiche('a'), d = Math.max(...q.corners.map(([x, y], i) => Math.hypot(x - coins[i][0], y - coins[i][1]))); check('… et la salle est gardée à sa nouvelle place', d < 0.006, `à ${(d * 100).toFixed(2)} % près`);

  // Elle est posée ailleurs
  const A2 = { ...A, coins: g.place({ angle: -14, haut: 12, large: 0.44, cx: 0.45, cy: 0.47, roulis: -1.5 }) };
  filme(A2, { home: '18', clock: '7:30' }); t = await attend(() => score() === '18-3', 10000); faux = sans('15-3', '18-3');
  check('Caméra posée ailleurs : le tableau est retrouvé tout seul', t && !faux.length, suite(t) + (faux.length ? ' · faux : ' + faux : ''));

  // Quelqu'un passe devant, longtemps
  const [x0, x1] = [Math.min(...A2.coins.map((c) => c[0])) - 0.02, Math.max(...A2.coins.map((c) => c[0])) + 0.02];
  filme({ ...A2, devant: [[x0, 0, x1 - x0, 1, [70, 55, 60]]] }, { home: '20', clock: '7:12' }); const calme = await tient(() => score() === '18-3', 5000), cherche = s.S.ocr.status, dit = s.S.ocr.error;
  check('Quelqu’un devant : rien ne bouge', calme, score()); check('… et c’est dit', cherche === 'cherche' && !!dit, `${cherche} : ${dit}`);
  filme(A2, { clock: '7:05' }); t = await attend(() => score() === '20-3', 6000); faux = sans('18-3', '20-3'); check('Il s’en va : la lecture reprend', t && !faux.length && s.S.ocr.status === 'actif', suite(t) + (faux.length ? ' · faux : ' + faux : ''));

  // Un tableau jamais réglé
  filme({ ...A, forme: 'etroit', salle: 9 }, { ...VIDE, home: '44', away: '33', period: '3', clock: '5:55' }); const rien = await tient(() => score() === '20-3', 10000);
  check('Tableau inconnu : rien n’est lu', rien && s.S.config.ocr.profileId === 'a', score()); check('… et l’appli dit quoi faire', s.S.ocr.status === 'cherche' && s.S.ocr.error === 'Score et chrono à la main', s.S.ocr.error);
  filme(A, { ...VIDE, home: '22', away: '3', period: '1', clock: '6:40' }); t = await attend(() => score() === '22-3', 10000); check('Retour dans la salle : la lecture reprend', t, suite(t));

  // Renommée chez soi, OBS fermé : sa photo reste, elle sera reconnue au prochain match
  await s.mock.close(); await attend(() => !s.S.obs.connected, 5000); const f1 = await fiche('a'); await cmd('profileSave', { profile: { ...f1, name: 'Salle Coubertin' } }); await sleep(900); const f2 = await fiche('a');
  check('Renommée sans OBS : elle garde sa photo', f2.name === 'Salle Coubertin' && f2.repere && f2.repere.at === f1.repere.at && photos() === 1, `${f2.name}, ${photos()} photo, ${JSON.stringify(f2.repere || null)}`);

  // Supprimée
  await cmd('profileDelete', { id: 'a' }); await sleep(600); check('Salle supprimée : sa photo aussi, et plus rien n’est choisi', photos() === 0 && s.S.config.ocr.profileId === '' && !s.S.profiles.length, `${photos()} photo, choisie : « ${s.S.config.ocr.profileId} »`);

  const ok = results.every(Boolean); console.log(ok ? `\nSALLES OK (${results.length} vérifications)` : '\nSALLES KO'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
