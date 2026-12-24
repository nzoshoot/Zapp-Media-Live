// Direct sécurisé (lancer, arrêter, alertes, son) et moments forts, de bout en bout avec le faux OBS.
const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process'), WS = require('ws');
const { createMock } = require('./mock-obs');
const results = [], check = (n, ok, d = '') => { results.push(!!ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const dir = process.env.TABLO_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'zapp-dir-'));
  Object.assign(process.env, { TABLO_PORT: '8861', TABLO_OBS_CONFIG: '/nulle', TABLO_HEALTH_MS: '250', TABLO_SILENCE_MS: '1500', TABLO_SETTLE_MS: '400' });
  const replayFile = path.join(dir, 'Replay.mkv'); execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=s=640x360:d=30:r=15', '-f', 'lavfi', '-i', 'sine=d=30', '-preset', 'ultrafast', replayFile]);
  const mock = createMock({ port: 4486, password: 'pw', quiet: true, replayFile }), st = mock.st;
  await require('../src/server').start();
  const base = 'http://localhost:8861', post = (b, h) => fetch(base + '/api/cmd', { method: 'POST', body: JSON.stringify(b), headers: h }).then(async (r) => ({ ok: r.ok, s: r.status, j: await r.json() }));
  let S = null, level, raw = ''; const ws = new WS('ws://localhost:8861/ws'); ws.on('open', () => ws.send('{"type":"hello","role":"app"}'));
  ws.on('message', (m) => { const x = JSON.parse(m); if (x.state) { S = x.state; raw += m; } if (x.type === 'level') level = x.v; });
  const until = async (f, ms = 6000) => { for (const e = Date.now() + ms; Date.now() < e; await sleep(40)) if (f()) return true; return false; };
  const al = () => (S.direct.alert || {}).key || '';
  let r = await post({ cmd: 'liveStart' }); check('OBS fermé : refus clair', !r.ok && /pas ouvert/.test(r.j.error), r.j.error);
  await post({ cmd: 'config', patch: { obs: { host: '127.0.0.1', port: 4486, password: 'pw' } } }); await until(() => S.obs.connected && S.direct.service);
  check('Plateforme affichée, clé de diffusion jamais envoyée', S.direct.service === 'YouTube - RTMPS' && !raw.includes('cle-secrete'), S.direct.service);

  // ----- Lancer, arrêter -----
  st.key = ''; r = await post({ cmd: 'liveStart' });
  check('Pas de clé dans OBS : explication', !r.ok && /Paramètres, puis Stream/.test(r.j.error) && !S.direct.stream && al() === '', r.j.error);
  st.key = 'cle-secrete-test'; const two = await Promise.all([post({ cmd: 'liveStart', record: true }), post({ cmd: 'liveStart' })]); await until(() => S.direct.record && !S.direct.busy);
  check('Direct + enregistrement lancés', two[0].ok && S.direct.stream && S.direct.record && S.bilanLive === 'stream');
  check('Deux téléphones en même temps : un seul départ', !two[1].ok && st.log.filter((l) => l[0] === 'StartStream').length === 2, two[1].j.error);
  await until(() => S.direct.kbps > 0); check('Débit mesuré, rien à signaler', S.direct.net === 'ok' && S.direct.kbps > 0 && !al(), `${S.direct.kbps} kb/s`);

  // ----- Alertes -----
  st.net.lose = 6; check('Images perdues : alerte connexion faible', await until(() => al() === 'faible'), `${S.direct.lost} %`);
  st.net.lose = 0; check('Connexion revenue : l’alerte s’efface', await until(() => !al()));
  st.net.reco = true; check('Coupure : alerte', await until(() => al() === 'coupe')); st.net.reco = false; await until(() => !al());
  st.net.stuck = true; check('Plus rien ne part (même sans message d’OBS) : alerte', await until(() => al() === 'coupe')); st.net.stuck = false; await until(() => !al());
  st.net.slow = 10; check('PC à la peine : alerte', await until(() => al() === 'pc')); st.net.slow = 0; await until(() => !al());
  st.disk = 3000; check('Disque presque plein : alerte', await until(() => al() === 'disque'), S.direct.alert && S.direct.alert.help); st.disk = 0; await until(() => !al());
  st.sound = 0.1; await until(() => S.direct.sound === 'ok' && level > -40); check('Niveau du son en direct sur le téléphone', level === -20, level + ' dB');
  st.sound = 0; check('Silence : alerte « aucun son »', await until(() => al() === 'muet')); st.sound = 0.1; check('Le son revient : l’alerte s’efface', await until(() => !al()));
  st.sound = 1; check('Son saturé : alerte', await until(() => al() === 'sature')); st.sound = 0.1; await until(() => !al(), 12000);
  mock.stopOutput(true); check('Direct coupé sans demande : alerte', await until(() => al() === 'arret'));
  await post({ cmd: 'liveStart' }); check('Relancé : l’alerte s’efface', await until(() => S.direct.stream && !al()));
  r = await post({ cmd: 'liveStop', what: 'stream' }); await sleep(400);
  check('Arrêt demandé : pas d’alerte, l’enregistrement continue', r.ok && !S.direct.stream && S.direct.record && al() === '' && S.bilanLive === 'record');
  await post({ cmd: 'liveStop', what: 'record' }); await sleep(300); check('Enregistrement arrêté', !S.direct.record && !S.bilanLive);
  await post({ cmd: 'liveStart', stream: false, record: true }); await sleep(300); check('Enregistrer sans diffuser', S.direct.record && !S.direct.stream); await post({ cmd: 'liveStop', what: 'record' });

  // ----- Un site web ne peut pas piloter l'appli -----
  r = await post({ cmd: 'score', side: 'home', delta: 1 }, { Origin: 'https://exemple.com' });
  const bad = await new Promise((ok) => { const w = new WS('ws://localhost:8861/ws', { origin: 'https://exemple.com' }); w.on('close', () => ok(true)); setTimeout(() => ok(false), 1500); });
  check('Commandes d’un autre site refusées', r.s === 403 && bad && S.match.home.score === 0); check('Commandes de l’appli acceptées', (await post({ cmd: 'undo' }, { Origin: base })).s !== 403);

  // ----- Moments forts -----
  st.rbActive = true; await post({ cmd: 'newMatch', sport: 'basket' }); await post({ cmd: 'replaySetup' }); await sleep(300);
  if (S.playback.replayBuffer.startedAt > Date.now() - 20000) { console.log('  (le tampon se remplit)'); await sleep(8000); }
  const autos = () => S.clips.filter((c) => c.auto), pt = async (n, side = 'home') => { await post({ cmd: 'score', side, delta: n }); };
  await pt(2); await sleep(900); check('Panier à 2 points : rien', S.clips.length === 0);
  await pt(3); await post({ cmd: 'undo' }); await sleep(900); check('Point annulé : rien', S.clips.length === 0);
  await pt(1); await pt(1); await pt(1); check('3 points : gardé tout seul, à part', await until(() => autos().length === 1), autos()[0] && autos()[0].label);
  await until(() => autos()[0].status !== 'en cours', 40000); check('Clip fabriqué', autos()[0].status === 'prêt' && autos()[0].label === '3 POINTS' && fs.existsSync(path.join(dir, 'clips', autos()[0].file)), autos()[0].file + ' ' + autos()[0].error);
  await post({ cmd: 'clip' }); await until(() => S.clips.length === 2); check('Clip manuel : inchangé, dans « Mes clips »', S.clips[0].label === 'ACTION' && !S.clips[0].auto);
  await post({ cmd: 'period', value: 4 }); await post({ cmd: 'clockSet', seconds: 30 }); await pt(2, 'away'); await sleep(1200);
  check('Action déjà gardée à la main : pas de doublon', autos().length === 1);
  const id = autos()[0].id; await post({ cmd: 'clipKeep', id }); await sleep(200); check('« Garder » : rejoint mes clips', autos().length === 0 && S.clips.some((c) => c.id === id));
  await post({ cmd: 'config', patch: { clips: { auto: false } } }); await sleep(100); check('Désactiver ne touche pas aux clips des replays', S.config.clips.enabled === true && S.config.clips.auto === false);
  const ok = results.every(Boolean); console.log(ok ? `\nDIRECT OK (${results.length} vérifications)` : '\nDIRECT KO'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
