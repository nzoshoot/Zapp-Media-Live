// Les 3 caméras et les interviews, de bout en bout avec le faux OBS.
const fs = require('fs'), os = require('os'), path = require('path');
const WS = require('ws');
const { createMock } = require('./mock-obs');
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ' — ' + detail : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const mock = createMock({ port: 4498, password: 'pw', quiet: true });
  process.env.TABLO_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'tablo-cam-'));
  process.env.TABLO_PORT = '8823';
  const { start } = require('../src/server'); await start();
  const base = 'http://localhost:8823', st = mock.st;
  const post = (b) => fetch(base + '/api/cmd', { method: 'POST', body: JSON.stringify(b) }).then(async (r) => ({ ok: r.ok, j: await r.json() }));
  const ws = new WS('ws://localhost:8823/ws'); let S = null; ws.on('message', (m) => { const x = JSON.parse(m); if (x.state) S = x.state; });
  st.inputs['Cam 1 Sony'].settings.video_device_id = 'Cam Link 4K:\\\\?\\usb#1';
  await post({ cmd: 'config', patch: { obs: { host: '127.0.0.1', port: 4498, password: 'pw' } } }); await sleep(1200);
  const cams = () => S.config.cameras, src = (sc) => (st.scenes[sc] || []).map((x) => x.source);
  check('3 boutons, vides au départ', cams().length === 3 && cams().every((c) => !c.scene));
  const ch = await (await fetch(base + '/api/cameras')).json();
  check('Caméras branchées trouvées', ch.devices.length === 2 && ch.devices[0].name === 'Cam Link 4K', ch.devices.map((d) => d.name).join(', '));
  check('Sources et scènes d’OBS proposées, jamais celles de l’appli', ch.inputs.includes('Cam Tableau') && ch.scenes.includes('Plan large') && ![...ch.inputs, ...ch.scenes].some((n) => /^ZAPP/.test(n)));

  await post({ cmd: 'cameraSet', i: 0, src: 'scene:Plan large', name: 'Large' }); await sleep(200);
  check('CAM 1 : scène existante, laissée telle quelle', cams()[0].scene === 'Plan large' && !cams()[0].made && !src('Plan large').length);
  const before = Object.keys(st.inputs).length;
  let r = await post({ cmd: 'cameraSet', i: 1, src: 'dev:' + ch.devices[0].id, label: 'Cam Link 4K' }); await sleep(200);
  check('CAM 2 : caméra déjà ouverte dans OBS, source reprise', r.ok && src('Caméra 2')[0] === 'Cam 1 Sony' && Object.keys(st.inputs).filter((n) => /Cam Link/.test(n)).length === 0, src('Caméra 2').join(' + '));
  check('Habillage posé au premier plan', src('Caméra 2').slice(-1)[0] === 'ZAPP LIVE · Habillage' && Object.keys(st.inputs).length <= before + 1);
  r = await post({ cmd: 'cameraSet', i: 2, src: 'dev:' + ch.devices[1].id, label: 'USB Video', name: 'Banc' }); await sleep(200);
  check('CAM 3 : nouvelle caméra créée dans OBS', r.ok && src('Caméra 3')[0] === 'USB Video' && st.inputs['USB Video'].settings.video_device_id === ch.devices[1].id);
  await post({ cmd: 'cameraSet', i: 2, src: 'input:Cam Tableau' }); await sleep(200);
  check('Changer de caméra : l’ancienne image est remplacée, sans doublon', src('Caméra 3').join('+') === 'Cam Tableau+ZAPP LIVE · Habillage', src('Caméra 3').join(' + '));
  await post({ cmd: 'cameraSet', i: 2, name: 'Tribune' }); await sleep(150);
  check('Renommer ne touche pas à OBS', cams()[2].name === 'Tribune' && cams()[2].scene === 'Caméra 3' && src('Caméra 3').length === 2);
  for (const c of [0, 1, 2]) { await post({ cmd: 'scene', name: cams()[c].scene }); }
  check('Bascule entre les 3 caméras', st.history.slice(-3).join('>') === 'Plan large>Caméra 2>Caméra 3', st.history.slice(-3).join(' > '));
  await post({ cmd: 'cameraSet', i: 1, src: '' }); await sleep(150);
  check('Retirer une caméra ne supprime rien dans OBS', !cams()[1].scene && !!st.scenes['Caméra 2']);
  await post({ cmd: 'cameraSet', i: 1, src: 'dev:' + ch.devices[1].id, label: 'USB Video' }); await sleep(200);
  check('Jamais dans une scène qui existe déjà', cams()[1].scene === 'Caméra 2 (2)', cams()[1].scene);

  // ----- Changement de côté, aperçu, son -----
  const av = cams().map((c) => c.scene); await post({ cmd: 'cameraSet', i: 1, name: 'Dom' }); await post({ cmd: 'cameraSwap' }); await sleep(150);
  check('CAM 2 et CAM 3 inversées, noms inchangés', cams()[1].scene === av[2] && cams()[2].scene === av[1] && cams()[0].scene === av[0] && cams()[1].name === 'Dom' && cams()[2].name === 'Tribune');
  let shots = []; st.onShot = (q, ok) => { shots.push(q.sourceName + ' ' + q.imageWidth); setTimeout(() => ok(Buffer.from([0xff, 0xd8, shots.length])), 30); };
  const vue = (k) => fetch(base + '/api/vue/' + k);
  const four = await Promise.all([vue('direct'), vue('direct'), vue('direct'), vue('1')]);
  check('Aperçu : 3 téléphones, une seule capture par image', four.every((r) => r.ok && r.headers.get('content-type') === 'image/jpeg') && shots.length === 2 && shots.includes(cams()[1].scene + ' 256'), shots.join(', '));
  st.onShot = null; check('Aperçu : seulement l’antenne et les 3 caméras', (await vue('Mi-temps')).status === 404 && (await vue('3')).status === 404);
  check('Son : entrée ouverte reconnue', S.mic === 'ok');
  for (const i of Object.values(st.inputs)) i.muted = true; mock.emit('InputMuteStateChanged', {}); await sleep(200);
  check('Son : toutes les entrées coupées, signalé', S.mic === 'coupé');
  st.liveMs = 600000; mock.output(['rtmp_output']); await sleep(200);
  check('Durée du direct reprise d’OBS', S.bilanLive === 'stream' && Math.abs(Date.now() - S.liveSince - 600000) < 2000);
  mock.output([]); await sleep(200); check('Direct arrêté', !S.bilanLive && S.liveSince === 0);

  // ----- Nouvelle période, selon le sport -----
  const np = async (sport, n) => { await post({ cmd: 'sport', sport }); await post({ cmd: 'period', value: n }); await sleep(60); const label = S.nextPeriod; await post({ cmd: 'nextPeriod' }); await sleep(80); return `${label} ${S.match.clock.seconds}`; };
  const want = { 'basket 1': '2e quart-temps 600', 'basket 4': 'Prolongation 300', 'foot 1': '2e mi-temps 2700', 'foot 2': 'Prolongation 5400', 'foot 3': 'Prolongation 2 6300', 'hand 1': '2e mi-temps 1800', 'rugby 1': '2e mi-temps 2400', 'hockey 1': '2e période 1200', 'waterpolo 3': '4e quart-temps 480', 'volley 1': 'Set 2 0' };
  const got = {}; for (const k of Object.keys(want)) { const [sp, n] = k.split(' '); got[k] = await np(sp, Number(n)); }
  const diff = Object.keys(want).filter((k) => got[k] !== want[k]);
  check('Nouvelle période : bon nom et bon chrono dans 10 cas', !diff.length, diff.map((k) => `${k} → ${got[k]}`).join(', '));
  await post({ cmd: 'sport', sport: 'basket' }); await post({ cmd: 'period', value: 1 }); await post({ cmd: 'clockSet', seconds: 12 }); await post({ cmd: 'nextPeriod' }); await post({ cmd: 'undo' }); await sleep(80);
  check('« Annuler » rend la période et le chrono', S.match.period === 1 && S.match.clock.seconds === 12);

  // ----- Interview -----
  r = await post({ cmd: 'interviewShow', name: '  ' });
  check('Sans nom : refus clair', !r.ok && /nom/.test(r.j.error));
  await post({ cmd: 'interviewSave', name: 'Léo Martin', role: 'Capitaine' }); await sleep(100);
  check('Personne préparée, rien à l’antenne', S.people.length === 1 && !S.interview);
  await post({ cmd: 'overlay', mode: 'full', label: 'MI-TEMPS' });
  await post({ cmd: 'interviewShow', name: 'Camille Durand', role: 'Coach' }); await sleep(100);
  check('Nom à l’antenne, écran plein retiré', S.interview.name === 'Camille Durand' && S.match.overlay.mode === 'bar' && S.people.length === 2);
  await post({ cmd: 'score', side: 'home', delta: 2 }); await post({ cmd: 'undo' }); await sleep(100);
  check('« Annuler » un point ne touche pas à l’interview', !!S.interview && S.match.home.score === 0);
  await post({ cmd: 'interviewShow', name: 'camille durand', role: 'Entraîneure' }); await sleep(100);
  check('Même personne : pas de doublon', S.people.length === 2 && S.interview.role === 'Entraîneure');
  await post({ cmd: 'interviewHide' }); await sleep(100);
  check('Nom retiré', !S.interview);
  // ----- La barre du score se cache pendant l'interview, et revient -----
  const b = await require('playwright').chromium.launch(), ov = [];
  for (const u of ['/overlay', '/overlay/vertical']) { const p = await b.newPage({ viewport: u.endsWith('l') ? { width: 1080, height: 1920 } : { width: 1920, height: 1080 } }); await p.goto(base + u); ov.push(p); }
  const vis = async (id) => (await Promise.all(ov.map((p) => p.evaluate((i) => Number(getComputedStyle(document.getElementById(i)).opacity), id)))).join();
  const shot = async (n) => { if (process.env.SHOTS) await ov[0].screenshot({ path: path.join(process.env.SHOTS, n + '.png'), omitBackground: false }); };
  await post({ cmd: 'score', side: 'home', delta: 2 }); await post({ cmd: 'clockStart' }); await sleep(900);
  check('Avant : score visible, pas de nom', await vis('bar') === '1,1' && await vis('itw') === '0,0'); await shot('itw-1-avant');
  await post({ cmd: 'interviewShow', name: 'Camille Durand', role: 'Coach' }); await sleep(900);
  const c0 = await ov[0].textContent('#clock');
  check('Interview : le score et le temps disparaissent, le nom arrive', await vis('bar') === '0,0' && await vis('itw') === '1,1'); await shot('itw-2-pendant');
  await post({ cmd: 'score', side: 'home', delta: 3 }); await post({ cmd: 'period', delta: 1 }); await sleep(1500);
  check('Un point ou une période pendant l’interview ne fait pas revenir la barre', await vis('bar') === '0,0');
  await post({ cmd: 'interviewHide' }); await sleep(900);
  check('Interview retirée : la barre revient, score à jour', await vis('bar') === '1,1' && await vis('itw') === '0,0' && (await ov[0].textContent('#tHome .score')) === '5', c0 + ' puis ' + await ov[0].textContent('#clock')); await shot('itw-3-apres');
  await post({ cmd: 'overlay', mode: 'hidden' }); await post({ cmd: 'interviewShow', name: 'Camille Durand' }); await post({ cmd: 'interviewHide' }); await sleep(900);
  check('Score masqué exprès avant : il le reste après', await vis('bar') === '0,0');
  await post({ cmd: 'overlay', mode: 'full', label: 'MI-TEMPS' }); await post({ cmd: 'interviewShow', name: 'Camille Durand' }); await sleep(900);
  const f = await vis('full') + await vis('bar'); await post({ cmd: 'interviewHide' }); await sleep(900);
  check('Lancée depuis l’écran mi-temps : puis retour au score', f === '0,00,0' && await vis('bar') === '1,1');
  await post({ cmd: 'interviewShow', name: 'Camille Durand' }); await post({ cmd: 'newMatch', sport: 'basket' }); await sleep(900);
  check('Nouveau match : interview retirée, score visible', !S.interview && await vis('bar') === '1,1');
  await b.close();
  const ok = results.every(Boolean);
  console.log(ok ? `\nCAMÉRAS ET INTERVIEWS OK (${results.length} vérifications)` : '\nCAMÉRAS ET INTERVIEWS KO');
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
