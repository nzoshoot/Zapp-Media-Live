// La veille des caméras : une image figée ou noire se voit tout de suite, même hors antenne. Et jamais de fausse alerte :
// ni sur un terrain vide filmé sur pied, ni dans une salle sombre, ni sur une photo choisie comme caméra.
const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
process.env.TABLO_CAM_MS = '200'; process.env.TABLO_HEALTH_MS = '250'; const PAS = 200;
const { salle, sleep } = require('./salle'), { Toile } = require('../src/formes'), { pixels, estNoire } = require('../src/veille');
const results = [], check = (n, ok, d = '') => { results.push(!!ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };

// ----- Ce que donnent de vraies caméras, en 160 × 90 -----
const W = 160, H = 90, image = (f) => { const t = new Toile(W, H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const [r, g, b, a = 255] = f(x, y), i = (y * W + x) * 4; t.px[i] = r; t.px[i + 1] = g; t.px[i + 2] = b; t.px[i + 3] = a; } return t.png(); };
const grain = (v, k) => Math.max(0, Math.min(255, Math.round(v + (Math.random() - 0.5) * 2 * k)));
const parquet = (x, y) => (y < 34 ? [70 + y, 84 + y, 104 + y] : Math.abs(x - 80) < 1 || Math.abs(y - 60) < 1 ? [226, 230, 236] : [188 - y / 3, 142 - y / 3, 92 - y / 4]);
const serie = (n, f) => Array.from({ length: n }, () => image(f));
const VUES = {
  // terrain vide, caméra sur pied : rien ne bouge, sauf un point sur trente, d'un seul niveau : le grain d'un capteur très propre
  vide: serie(24, (x, y) => { const c = parquet(x, y); return Math.random() < 0.03 ? c.map((v) => v + 1) : c; }),
  sombre: serie(24, (x, y) => (Math.hypot(x - 40, y - 20) < 7 ? [190, 180, 150] : [grain(20, 5), grain(22, 5), grain(28, 5)])), // la salle avant l'ouverture : une seule lampe
  noire: serie(24, () => [grain(9, 8), grain(9, 8), grain(11, 8)]), // bouchon sur l'objectif : du noir, avec le grain du capteur
};
const FIGEE = image(parquet), LOGO = image((x, y) => (Math.abs(x - 80) < 34 && Math.abs(y - 45) < 13 ? [40, 90, 220] : [235, 235, 235]));

(async () => {
  // ----- Lire une image d'OBS -----
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zapp-veille-')), brut = path.join(dir, 'a.rgba'), ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);
  ff('-f', 'lavfi', '-i', 'testsrc2=s=160x90:d=1', '-frames:v', '1', '-pix_fmt', 'rgba', '-f', 'rawvideo', brut); const modele = fs.readFileSync(brut), faux = [];
  for (const filtre of ['none', 'sub', 'up', 'avg', 'paeth', 'mixed']) for (const pix of ['rgba', 'rgb24']) {
    const f = path.join(dir, `${filtre}-${pix}.png`); ff('-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', '160x90', '-i', brut, '-frames:v', '1', '-pix_fmt', pix, '-pred', filtre, f);
    const p = pixels(fs.readFileSync(f)); let ok = p && p.w === 160 && p.h === 90; if (ok) for (let i = 0; i < 160 * 90 && ok; i++) for (let k = 0; k < 3; k++) if (p.px[i * p.n + k] !== modele[i * 4 + k]) ok = false;
    if (!ok) faux.push(filtre + ' ' + pix);
  }
  check('Image d’OBS lue au point près, quel que soit son codage', !faux.length, faux.join(', '));
  const jpg = path.join(dir, 'a.jpg'); ff('-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', '160x90', '-i', brut, '-frames:v', '1', jpg);
  check('Autre chose qu’une image d’OBS : rien, sans casser', [fs.readFileSync(jpg), Buffer.alloc(0), FIGEE.subarray(0, 200), Buffer.from('bonjour')].every((b) => pixels(b) === null));
  check('Noire : un bouchon sur l’objectif, ou rien du tout', estNoire(pixels(VUES.noire[0])) && estNoire(pixels(image(() => [255, 255, 255, 0]))));
  check('Pas noire : une salle sombre avec une seule lampe, un tableau allumé dans la nuit', !estNoire(pixels(VUES.sombre[0])) && !estNoire(pixels(image((x, y) => (x > 60 && x < 100 && y > 40 && y < 55 ? [255, 60, 20] : [4, 4, 6])))));

  // ----- L'appli, avec trois caméras -----
  const s = await salle(9001, 4631), st = s.mock.st, cmd = s.cmd; let encours = 0, ensemble = 0, lent = 4; const prises = [];
  const montre = {}; let k = 0; // ce que donne chaque source : 'vide', 'figee', 'noire', 'sombre', 'logo', 'rien' (OBS n'a aucune image à rendre), 'absente'
  st.onShot = (q, cb) => {
    encours++; ensemble = Math.max(ensemble, encours); if (q.imageFormat === 'png') prises.push({ n: q.sourceName, t: Date.now() });
    setTimeout(() => { encours--; const m = montre[q.sourceName] || 'vide'; if (m === 'rien' || m === 'absente') return cb(null, m === 'rien' ? 702 : 600); cb(q.imageFormat !== 'png' ? Buffer.from([0xff, 0xd8, ++k & 255]) : m === 'figee' ? FIGEE : m === 'logo' ? LOGO : VUES[m][++k % 24]); }, lent);
  };
  st.scenes['Plan large'].push({ id: 901, source: 'Cam 1 Sony', enabled: true }); st.inputs['Cam 1 Sony'].settings.video_device_id = 'x';
  const ch = await (await fetch(s.base + '/api/cameras')).json();
  await cmd('cameraSet', { i: 0, src: 'scene:Plan large' }); await cmd('cameraSet', { i: 1, src: 'dev:' + ch.devices[0].id, label: 'Cam Link 4K' }); await cmd('cameraSet', { i: 2, src: 'input:Cam Tableau' });
  const S = () => s.S, C2 = 'Cam Link 4K', C3 = 'Cam Tableau', etats = () => S().veille.cams.map((c) => c.etat || '-').join(' '), al = () => S().direct.alert || {}, dit = () => `${al().level || ''} ${al().text || ''} / ${al().help || ''}`;
  const devient = (e, ms = 6000) => s.attend(() => etats() === e, ms);
  prises.length = 0; await sleep(5 * PAS); check('Ni téléphone ouvert ni direct : rien n’est demandé à OBS', prises.length === 0, `${prises.length} prise(s)`);
  s.ws.send('{"type":"hello","role":"app"}'); check('Un téléphone s’ouvre : les trois caméras sont regardées', await devient('ok ok ok'), etats());
  check('La caméra d’une scène à toi est trouvée dans la scène', prises.some((p) => p.n === 'Cam 1 Sony') && !prises.some((p) => /Plan large|Habillage/.test(p.n)), [...new Set(prises.map((p) => p.n))].join(', '));
  check('Terrain vide, caméra sur pied : jamais dite figée', await s.tient(() => etats() === 'ok ok ok', 20 * PAS), etats());
  montre[C2] = 'sombre'; check('Salle sombre : jamais dite noire', await s.tient(() => etats() === 'ok ok ok', 12 * PAS), etats()); montre[C2] = 'vide';

  // ----- Figée, noire : avant le direct, la vignette le dit ; pendant, une alerte -----
  montre[C2] = 'figee'; await sleep(2 * PAS); montre[C2] = 'vide'; check('Un simple hoquet de deux images : rien', await s.tient(() => etats() === 'ok ok ok', 8 * PAS), etats());
  montre[C2] = 'figee'; let t = await devient('ok figee ok'); check('CAM 2 se fige hors antenne : vu', t && t < 12 * PAS / 1000, `${t.toFixed(1)} s ici, pour une mesure toutes les ${PAS} ms`);
  check('Avec l’heure du début', Math.abs(S().veille.cams[1].depuis - Date.now()) < 3000 && !S().veille.cams[0].depuis);
  check('Avant le direct : pas d’alerte', !al().key);
  st.key = 'x'; await cmd('scene', { name: S().config.cameras[0].scene }); await cmd('liveStart', { stream: true }); await s.attend(() => al().key, 5000);
  check('En direct : alerte orange, sans affoler', dit() === 'warn CAM 2 est figée / Vérifie sa batterie et son câble avant de la mettre à l’antenne.', dit());
  await cmd('scene', { name: S().config.cameras[1].scene }); await s.attend(() => al().level === 'ko', 5000);
  check('Mise à l’antenne : alerte rouge, et où aller', dit() === 'ko CAM 2 est figée à l’antenne / Passe sur CAM 1, puis vérifie sa batterie et son câble.', dit());
  await cmd('scene', { name: S().config.cameras[0].scene }); await s.attend(() => al().level === 'warn', 5000);
  montre[C2] = 'vide'; t = await devient('ok ok ok'); check('Elle revient : l’alerte s’efface', t && await s.attend(() => !al().key, 3000), dit());
  montre[C3] = 'noire'; await devient('ok ok noire'); check('Bouchon ou caméra éteinte : noire', /^warn CAM 3 est noire \//.test(dit()), dit()); montre[C3] = 'vide'; await devient('ok ok ok');
  montre[C3] = 'rien'; check('Aucune image rendue par OBS (câble absent au démarrage) : noire aussi', await devient('ok ok noire'), etats()); montre[C3] = 'vide'; await devient('ok ok ok');
  montre[C2] = montre[C3] = 'figee'; await devient('ok figee figee'); check('Deux d’un coup : une seule alerte', dit() === 'warn CAM 2 et CAM 3 sont figées / Vérifie leurs batteries, leurs câbles et le boîtier USB du PC.', dit());
  const cle = al().key; montre[C3] = 'noire'; await devient('ok figee noire'); check('L’une figée, l’autre noire : dit simplement, et redit même si la première alerte était fermée', /^warn CAM 2 et CAM 3 n’ont plus d’image \//.test(dit()) && al().key !== cle, dit());
  montre['Cam 1 Sony'] = 'figee'; await devient('figee figee noire'); check('Toutes les trois : on le dit', dit() === 'ko CAM 1 est figée à l’antenne / Plus aucune caméra n’envoie d’image : vérifie les câbles et le boîtier USB du PC.', dit());
  montre['Cam 1 Sony'] = montre[C3] = 'vide'; await devient('ok figee ok');
  st.net.reco = true; await s.attend(() => al().key === 'coupe', 5000); check('Le plus grave d’abord, mais rien n’est perdu : le téléphone reçoit toute la liste', S().direct.alerts.map((a) => a.level).join(' ') === 'ko warn' && S().direct.alerts[1].text === 'CAM 2 est figée', S().direct.alerts.map((a) => a.text).join(' | ')); st.net.reco = false; await s.attend(() => al().key !== 'coupe', 5000);
  await cmd('cameraSwap'); check('CAM 2 et CAM 3 échangées à la mi-temps : l’alerte suit la caméra', await devient('ok ok figee') && await s.attend(() => /^CAM 3 est figée/.test(al().text), 3000), dit()); await cmd('cameraSwap'); montre[C2] = 'vide'; await devient('ok ok ok');

  // ----- Ce qui a le droit de ne pas bouger, ou de s'éteindre -----
  st.inputs.Affiche = { kind: 'image_source', settings: {} }; montre.Affiche = 'logo'; await cmd('cameraSet', { i: 2, src: 'input:Affiche' }); await s.attend(() => S().veille.cams[2].etat === '', 3000);
  check('Une photo choisie comme caméra n’est jamais dite figée', await s.tient(() => S().veille.cams[2].etat === '', 10 * PAS) && !prises.some((p) => p.n === 'Affiche'), etats());
  st.inputs.Film = { kind: 'ffmpeg_source', settings: { local_file: 'C:\\film.mp4' } }; montre.Film = 'figee'; await cmd('cameraSet', { i: 2, src: 'input:Film' }); check('Une vidéo du PC non plus', await s.tient(() => S().veille.cams[2].etat !== 'figee', 8 * PAS), etats());
  st.inputs.Page = { kind: 'browser_source', settings: { url: 'https://exemple.fr' } }; montre.Page = 'logo'; await cmd('cameraSet', { i: 2, src: 'input:Page' }); check('Une page web qui n’a jamais bougé non plus', await s.tient(() => S().veille.cams[2].etat !== 'figee', 10 * PAS), etats());
  montre.Page = 'vide'; await sleep(8 * PAS); montre.Page = 'figee'; check('Mais un téléphone qui filme à travers une page web, si', await devient('ok ok figee'), etats());
  await cmd('cameraSet', { i: 2, src: 'input:Cam Tableau' }); st.inputs[C2].settings.deactivate_when_not_showing = true; s.mock.emit('InputSettingsChanged', { inputName: C2 }); await sleep(3 * PAS); prises.length = 0; montre[C2] = 'rien';
  check('Caméra qu’OBS éteint exprès hors antenne : ni réveillée, ni dite noire', await s.tient(() => S().veille.cams[1].etat === '', 10 * PAS) && !prises.some((p) => p.n === C2), etats());
  montre[C2] = 'figee'; await cmd('scene', { name: S().config.cameras[1].scene }); check('À l’antenne, elle est regardée comme les autres', await devient('ok figee ok'), etats());
  delete st.inputs[C2].settings.deactivate_when_not_showing; s.mock.emit('InputSettingsChanged', { inputName: C2 }); montre[C2] = 'vide'; await cmd('scene', { name: S().config.cameras[0].scene }); await devient('ok ok ok');
  montre[C3] = 'absente'; check('Source effacée dans OBS pendant le direct : pas de plantage, pas d’alerte inventée', await s.tient(() => !al().key, 10 * PAS), etats()); montre[C3] = 'vide'; check('Elle revient : de nouveau regardée', await devient('ok ok ok'), etats());

  // ----- Un faux contact -----
  let fois = 0, avant = ''; const compte = (m) => { const x = JSON.parse(m); if (!x.state) return; const e = x.state.veille.cams[1].etat; if (e === 'figee' && avant !== e) fois++; avant = e; }; s.ws.on('message', compte);
  for (let i = 0; i < 8; i++) { montre[C2] = 'figee'; await sleep(6 * PAS); delete montre[C2]; await sleep(5 * PAS); } check('Un câble qui fait faux contact : prévenu, sans clignoter à chaque coupure', fois >= 1 && fois <= 3, `${fois} alerte(s) pour 8 coupures`);
  t = await devient('ok ok ok', 12000); check('… et rassuré seulement quand elle tient bon', t, etats()); s.ws.off('message', compte);

  // ----- OBS d'abord -----
  ensemble = 0; prises.length = 0; let t0 = Date.now(); while (Date.now() - t0 < 10 * PAS) { await Promise.all(['direct', '0', '1', '2'].map((x) => fetch(s.base + '/api/vue/' + x).then((r) => r.arrayBuffer()))); await sleep(30); }
  const parCam = prises.filter((p) => p.n === C2), ecart = Math.min(...parCam.slice(1).map((p, i) => p.t - parCam[i].t)); check('Jamais deux prises à la fois dans OBS, même quand un téléphone regarde', ensemble === 1, `${ensemble} à la fois`);
  check('Une caméra hors antenne n’est pas regardée plus souvent que prévu', parCam.length > 3 && ecart > PAS * 0.8, `${parCam.length} fois en ${10 * PAS} ms, ${ecart} ms au plus court`);
  lent = 150; await sleep(6 * PAS); prises.length = 0; await sleep(3000); check('OBS à la peine : la veille s’espace d’elle-même', prises.length >= 1 && prises.length <= 4, `${prises.length} prises en 3 s, au lieu d’une trentaine`); lent = 4;
  await cmd('liveStop', { what: 'stream' }); await s.attend(() => !S().direct.stream, 4000);

  // ----- OBS fermé -----
  await s.mock.close(); await s.attend(() => !S().obs.connected, 5000); check('OBS fermé : plus rien à dire sur les caméras', !S().veille.cams.some((c) => c.etat) && !al().key, etats());
  const ok = results.every(Boolean); console.log(ok ? `\nVEILLE DES CAMÉRAS OK (${results.length} vérifications)` : '\nVEILLE DES CAMÉRAS KO'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
