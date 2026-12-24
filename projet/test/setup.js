// Lot 1 : connexion OBS sans rien taper, habillage installé en un clic, annuler, détection auto des nombres.
const fs = require('fs'), os = require('os'), path = require('path');
const WS = require('ws');
const { createMock } = require('./mock-obs');
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ' — ' + detail : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tablo-setup-'));
  const obsCfg = path.join(dir, 'obs-config.json');
  // OBS installé mais serveur WebSocket désactivé
  fs.writeFileSync(obsCfg, JSON.stringify({ server_enabled: false, server_port: 4488, auth_required: true, server_password: 'AutoPass42' }));
  process.env.TABLO_OBS_CONFIG = obsCfg;
  process.env.TABLO_DATA = path.join(dir, 'donnees');
  process.env.TABLO_PORT = '8867';
  const { start } = require('../src/server');
  await start();
  const base = 'http://localhost:8867';
  const post = (b) => fetch(base + '/api/cmd', { method: 'POST', body: JSON.stringify(b) }).then(async (r) => ({ ok: r.ok, j: await r.json() }));
  const ws = new WS(base.replace('http', 'ws') + '/ws'); let S = null;
  ws.on('message', (m) => { const x = JSON.parse(m); if (x.state) S = x.state; });
  ws.on('open', () => ws.send(JSON.stringify({ type: 'hello', role: 'app' })));
  await sleep(600);
  check('iPhone vu comme connecté', S.devices.phones === 1);
  check('Serveur OBS désactivé : consigne claire', /Activer le serveur WebSocket/.test(S.obs.error), S.obs.error);

  // L'utilisateur coche « Activer » dans OBS et lance OBS : TABLO se connecte seul
  fs.writeFileSync(obsCfg, JSON.stringify({ server_enabled: true, server_port: 4488, auth_required: true, server_password: 'AutoPass42' }));
  const mock = createMock({ port: 4488, password: 'AutoPass42', quiet: true });
  const t0 = Date.now();
  while (!(S && S.obs.connected) && Date.now() - t0 < 12000) await sleep(200);
  check('Connexion OBS automatique, sans mot de passe à taper', S.obs.connected, `${((Date.now() - t0) / 1000).toFixed(1)} s`);
  await sleep(800);
  check('Habillage pas encore installé', S.obs.overlay.installed === 0 && S.obs.overlay.total === 4, JSON.stringify(S.obs.overlay));

  const r = await post({ cmd: 'installOverlay' });
  await sleep(500);
  check('Installer dans OBS : sans erreur', r.ok, r.j.error);
  check('Habillage ajouté dans les 4 scènes', S.obs.overlay.installed === 4, JSON.stringify(S.obs.overlay));
  const inp = mock.st.inputs['ZAPP LIVE · Habillage'];
  check('Source navigateur sur la bonne adresse', inp && inp.kind === 'browser_source' && inp.settings.url === 'http://localhost:8867/overlay');
  const top = Object.entries(mock.st.scenes).filter(([n]) => !/^(ZAPP LIVE · |TABLO )/.test(n)).every(([, items]) => items[items.length - 1].source === 'ZAPP LIVE · Habillage');
  check('Habillage au premier plan partout', top);
  check('Scènes replay et pub prêtes aussi', !!mock.st.scenes['ZAPP LIVE · Replay'] && !!mock.st.scenes['ZAPP LIVE · Pub']);
  await post({ cmd: 'installOverlay' }); await sleep(300);
  const count = Object.values(mock.st.scenes).flat().filter((x) => x.source === 'ZAPP LIVE · Habillage').length;
  check('Deuxième clic : pas de doublon (4 scènes + la scène replay)', count === 5, `${count} éléments`);
  check('Scènes internes TABLO cachées du compte', S.obs.overlay.total === 4);

  // Annuler
  await post({ cmd: 'score', side: 'home', delta: 3 });
  await post({ cmd: 'score', side: 'home', delta: 2 });
  await sleep(150);
  check('Score à 5', S.match.home.score === 5);
  await post({ cmd: 'clockStart' });
  await post({ cmd: 'undo' }); await sleep(150);
  check('Annuler : retour à 3', S.match.home.score === 3);
  check('Annuler ne stoppe pas le chrono', S.match.clock.running);
  await post({ cmd: 'undo' }); await sleep(150);
  check('Annuler encore : retour à 0', S.match.home.score === 0);
  const u = await post({ cmd: 'undo' });
  check('Plus rien à annuler : message propre', !u.ok && /Rien à annuler/.test(u.j.error));

  // Détection automatique des nombres (photo de test)
  await fetch(base + '/api/ocr/test-image', { method: 'POST', body: JSON.stringify({ dataUrl: 'data:image/jpeg;base64,' + fs.readFileSync(require('./image-tableau').image).toString('base64') }) });
  await post({ cmd: 'config', patch: { ocr: { useTestImage: true } } });
  const corners = [[283, 333], [1530, 465], [1583, 1150], [277, 1085]].map(([x, y]) => [x / 2000, y / 1500]);
  const d = await (await fetch(base + '/api/ocr/autodetect', { method: 'POST', body: JSON.stringify({ corners }) })).json();
  const g = Object.fromEntries((d.found || []).filter((f) => f.guess !== 'none').map((f) => [f.guess, f.text]));
  check('Détection auto : 66 domicile, 73 extérieur', g.home === '66' && g.away === '73', JSON.stringify(g));
  check('Détection auto : période 4 et chrono 0:01', g.period === '4' && g.clock === '001');

  const ok = results.every(Boolean);
  console.log(ok ? `\nINSTALLATION AUTO OK (${results.length} vérifications)` : '\nINSTALLATION AUTO KO');
  await mock.close();
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
