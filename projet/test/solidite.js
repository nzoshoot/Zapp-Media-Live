// Solidité : chaque panne trouvée à la relecture de la 3.0, rejouée avec le faux OBS (OBS occupé, double appui, disque bloqué, Wi-Fi coupé…).
const fs = require('fs'), os = require('os'), path = require('path'), net = require('net'), { execFileSync, spawn, spawnSync } = require('child_process'), WS = require('ws');
const { createMock } = require('./mock-obs');
const results = [], check = (n, ok, d = '') => { results.push(!!ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 9000) => { for (const e = Date.now() + ms; Date.now() < e; await sleep(40)) { try { if (await f()) return true; } catch (e2) { /* pas encore */ } } return false; };
const REPLAY = 'ZAPP LIVE · Replay', MEDIA = 'ZAPP LIVE · Média replay';
(async () => {
  const dir = process.env.TABLO_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'zapp-sol-'));
  Object.assign(process.env, { TABLO_PORT: '8891', TABLO_OBS_CONFIG: '/nulle' });
  const replayFile = path.join(dir, 'Replay.mkv'), muet = path.join(dir, 'Muet.mkv');
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=s=320x180:d=30:r=10', '-f', 'lavfi', '-i', 'sine=d=30', '-preset', 'ultrafast', replayFile]);
  execFileSync('ffmpeg', ['-v', 'error', '-i', replayFile, '-an', '-c', 'copy', muet]);
  fs.mkdirSync(path.join(dir, 'pubs'), { recursive: true }); fs.copyFileSync(replayFile, path.join(dir, 'pubs', 'a.mkv'));
  fs.writeFileSync(path.join(dir, 'pubs.json'), JSON.stringify([{ id: 'a', name: 'Pub', type: 'video', file: 'a.mkv' }]));
  const mock = createMock({ port: 4581, password: '', quiet: true, replayFile, adMs: 1200 }), st = mock.st, count = (t) => st.log.filter((l) => l[0] === t).length;
  await require('../src/server').start();
  const post = (b) => fetch('http://localhost:8891/api/cmd', { method: 'POST', body: JSON.stringify(b) }).then(async (r) => ({ ok: r.ok, j: await r.json() }));
  let S = null; const acks = []; const ws = new WS('ws://localhost:8891/ws'); ws.on('message', (m) => { const x = JSON.parse(m); if (x.state) S = x.state; if (x.type === 'ack') acks.push(x.msgId); });
  await post({ cmd: 'config', patch: { obs: { host: '127.0.0.1', port: 4581, password: '' }, replay: { normalSeconds: 3, slowSeconds: 2, slowSpeed: 75, wipe: 1 }, clips: { enabled: false } } });
  await until(() => S.obs.connected && S.playback.replayBuffer.active); st.fadeMs = 300;
  const clock = () => { const c = S.match.clock; return c.running ? Math.max(0, c.seconds - (Date.now() - c.at) / 1000) : c.seconds; };

  // ----- Match, sans OBS -----
  await post({ cmd: 'newMatch', sport: 'basket' }); await post({ cmd: 'score', side: 'home', delta: 1 });
  await post({ cmd: 'teamText', side: 'home', name: 'Lions' }); await post({ cmd: 'banner', sponsorId: 'x', seconds: 60 }); await post({ cmd: 'ocrPause', paused: true }); await post({ cmd: 'undo' }); await sleep(80);
  check('Annuler un point ne touche à rien d’autre', S.match.home.score === 0 && S.match.home.name === 'Lions' && S.match.banner.sponsorId === 'x' && S.match.ocrPaused);
  await post({ cmd: 'clockSet', seconds: 300 }); await post({ cmd: 'clockStart' }); await post({ cmd: 'clockSet', seconds: 301, keepRunning: true }); await sleep(300); await post({ cmd: 'clockStop' }); await sleep(300); await post({ cmd: 'undo' }); await sleep(80);
  check('Annuler un réglage du chrono arrêté depuis : il reste arrêté', !S.match.clock.running && Math.abs(S.match.clock.seconds - 299.7) < 0.15, S.match.clock.seconds.toFixed(2));
  await Promise.all([post({ cmd: 'nextPeriod', to: 2 }), post({ cmd: 'nextPeriod', to: 2 })]); await sleep(80); const p2 = S.match.period; await post({ cmd: 'undo' }); await sleep(80);
  check('Période suivante touchée deux fois : une seule période', p2 === 2 && S.match.period === 1, `${p2}, puis ${S.match.period} après « Annuler »`);
  await post({ cmd: 'interviewShow', name: 'Ana Diaz' }); await sleep(80); const on = !!S.interview; await post({ cmd: 'overlay', mode: 'full', label: 'FIN DU MATCH' }); await sleep(80); const off = !S.interview;
  await post({ cmd: 'overlay', mode: 'bar' }); await post({ cmd: 'interviewShow', name: 'Ana Diaz' }); await post({ cmd: 'nextPeriod' }); await sleep(80);
  check('Écran plein ou nouvelle période : l’interview s’efface', on && off && !S.interview);
  await post({ cmd: 'clockSet', seconds: 0.6 }); await post({ cmd: 'clockStart' }); const zero = await until(() => !S.match.clock.running && S.match.clock.seconds === 0, 2000);
  await post({ cmd: 'clockSet', seconds: 600, keepRunning: true }); await sleep(500); check('Chrono arrivé à 0:00 : vraiment arrêté, il ne repart pas tout seul', zero && clock() === 600, String(clock()));
  await post({ cmd: 'clockStart' }); await sleep(1500); const at = clock();
  ws.send(JSON.stringify({ type: 'cmd', cmd: 'clockStop', ago: 1000, msgId: 'x-1' })); await until(() => !S.match.clock.running, 1000);
  check('Stop touché pendant une coupure : le chrono revient à l’instant du toucher', Math.abs(S.match.clock.seconds - at - 1) < 0.2, `${(S.match.clock.seconds - at).toFixed(2)} s rendues`);
  const h = S.match.home.score; for (let i = 0; i < 2; i++) ws.send(JSON.stringify({ type: 'cmd', cmd: 'score', side: 'home', delta: 1, msgId: 'x-2' })); await sleep(200);
  check('Même action reçue deux fois : comptée une fois, réponse à chaque fois', S.match.home.score === h + 1 && acks.join() === 'x-1,x-2,x-2', acks.join());
  await post({ cmd: 'period', value: 'abc' }); await post({ cmd: 'score', side: 'nulle', delta: 1 }); await post({ cmd: 'period', value: 1e9 }); await sleep(80); check('Valeurs absurdes : ignorées ou bornées', S.match.period === 20);

  // ----- Antenne -----
  st.inputs['Caméra 1'] = { kind: 'dshow_input', settings: {} }; const dev = (await (await fetch('http://localhost:8891/api/cameras')).json()).devices;
  { const r = await post({ cmd: 'cameraSet', i: 0, src: 'dev:' + dev[0].id, label: 'Cam Link 4K' }); check('Une source OBS s’appelle déjà « Caméra 1 » : la caméra s’installe quand même', r.ok && !!st.scenes['Caméra 1 (2)'], r.j.error); }
  st.current = 'Plan large'; const cam = async (n) => { await post({ cmd: 'scene', name: n }); };
  await cam('Cam 2 — Banc'); await sleep(100); await post({ cmd: 'replay' });
  check('Caméra changée juste avant REPLAY : le replay passe', S.playback.kind === 'replay' && st.current === REPLAY, `${S.playback.phase || 'annulé'}, ${st.current}`);
  let r = await post({ cmd: 'clip' }); check('« Clip » pendant un replay : refus expliqué', !r.ok, r.j.error);
  await until(() => !S.playback.kind, 15000); const saves = count('SaveReplayBuffer'), file = st.inputs[MEDIA].settings.local_file, back = st.current; await sleep(700);
  await post({ cmd: 'replay', slow: true }); const cur = st.media[MEDIA].cursor;
  check('Ralenti juste après le replay : la même action, pas la page de transition', back === 'Cam 2 — Banc' && count('SaveReplayBuffer') === saves && st.inputs[MEDIA].settings.local_file === file && Math.abs(cur - (30000 - 2000 - 975)) < 2 && S.playback.kind === 'replay', `curseur ${cur}`);
  await until(() => !S.playback.kind, 15000); const n0 = S.clips.length, t0 = Date.now(), rename = fs.renameSync; let locked = 0;
  fs.renameSync = (a, b) => { if (/clips\.json$/.test(b) && locked < 2) { locked++; throw Object.assign(new Error('EPERM: fichier tenu par l’antivirus'), { code: 'EPERM', syscall: 'rename' }); } return rename(a, b); };
  await Promise.all([post({ cmd: 'clip' }), post({ cmd: 'clip' })]); const waited = (Date.now() - t0) / 1000; await sleep(200);
  check('« Clip » touché deux fois juste après un replay : un seul clip, que du direct', S.clips.length === n0 + 1 && waited > 3.5 && S.clips[0].seconds >= 4 && S.clips[0].seconds <= 5, `attendu ${waited.toFixed(1)} s, clip de ${S.clips[0].seconds} s`);
  await sleep(1000); await post({ cmd: 'clip' }); await sleep(100);
  check('Fichier bloqué un instant : tous les clips se terminent', await until(() => S.clips.length === n0 + 2 && S.clips.every((c) => c.status === 'prêt'), 20000) && locked === 2 && new Set(S.clips.map((c) => c.file)).size === S.clips.length, S.clips.map((c) => c.status).join(', '));
  fs.renameSync = rename; check('Leur liste est bien enregistrée', await until(() => JSON.parse(fs.readFileSync(path.join(dir, 'clips.json'))).filter((c) => c.status === 'prêt').length === n0 + 2, 5000));
  st.replayFile = muet; await post({ cmd: 'clip' }); await sleep(100); { const c = S.clips[0], ok = await until(() => S.clips[0].status === 'prêt', 15000), len = ok && /Duration: 00:00:([\d.]+)/.exec(spawnSync('ffmpeg', ['-i', path.join(dir, 'clips', c.file)]).stderr); st.replayFile = '';
    check('OBS n’enregistre aucun son : le clip se termine, à la bonne durée', ok && !!len && Math.abs(Number(len[1]) - c.seconds) < 0.5, ok ? `${len && len[1]} s pour ${c.seconds} s` : S.clips[0].status); }
  await cam('Plan large'); await sleep(400); await post({ cmd: 'adPlay', id: 'a' }); const ad = st.current; st.refuse = { GetCurrentProgramScene: 1 }; await until(() => !S.playback.kind, 6000);
  check('OBS refuse une demande en fin de pub : retour à la caméra quand même', ad === 'ZAPP LIVE · Pub' && st.current === 'Plan large' && st.refuse.GetCurrentProgramScene === 0, st.current);
  st.current = REPLAY; await post({ cmd: 'playbackStop' }); await sleep(100); check('Stop sort toujours d’une scène restée à l’antenne', st.current === 'Plan large', st.current);
  const sc = st.scenes[REPLAY]; delete st.scenes[REPLAY]; delete st.inputs[MEDIA]; await sleep(3500); r = await post({ cmd: 'replay' });
  check('Autre collection de scènes ouverte dans OBS : les scènes sont recréées', r.ok && !!sc && st.current === REPLAY, r.j.error); await post({ cmd: 'playbackStop' }); await until(() => !S.playback.kind);

  // ----- Fichiers et lancement -----
  const d2 = fs.mkdtempSync(path.join(os.tmpdir(), 'zapp-sol2-')), team = (n) => ({ id: n, name: n, short: n.slice(0, 3), color: '#2E7BFF', logo: '' });
  fs.writeFileSync(path.join(d2, 'equipes.json'), Buffer.alloc(300)); fs.writeFileSync(path.join(d2, 'equipes.json.bak'), JSON.stringify([team('Lions'), team('Ours')]));
  const run = () => { const c = spawn(process.execPath, [path.join(__dirname, '..', 'src', 'main.js')], { env: { ...process.env, TABLO_PORT: '8893', TABLO_DATA: d2, TABLO_NO_BROWSER: '1' } }); c.out = ''; c.stdout.on('data', (x) => { c.out += x; }); c.stderr.on('data', (x) => { c.out += x; }); c.on('exit', (x) => { c.code = x; }); return c; };
  const a = run(); let S2 = null; await until(() => /ZAPP MEDIA LIVE/.test(a.out), 15000); const w2 = new WS('ws://localhost:8893/ws'); w2.on('message', (m) => { const x = JSON.parse(m); if (x.state) S2 = x.state; }); await until(() => S2);
  check('Fichier des équipes abîmé par une coupure de courant : la copie est reprise', S2.teams.length === 2, `${S2.teams.length} équipes`);
  const b2 = run(); check('Appli lancée deux fois : message clair, la première continue', await until(() => b2.code === 3, 8000) && /déjà lancé/.test(b2.out) && a.code === undefined, `code ${b2.code}`); w2.close(); a.kill();

  // ----- Wi-Fi coupé sans prévenir : vraie page, relais entre elle et l'appli -----
  let dead = false; const socks = new Set();
  const relay = net.createServer((c) => { c.on('error', () => {}); socks.add(c); if (dead) return c.pause(); const s = net.connect(8891, '127.0.0.1'); s.on('error', () => c.destroy()); c.on('data', (x) => { if (!c.dead) s.write(x); }); s.on('data', (x) => { if (!c.dead) c.write(x); }); c.on('close', () => s.destroy()); s.on('close', () => { if (!c.dead) c.destroy(); }); }).listen(8895);
  const br = await require('playwright').chromium.launch(), p = await br.newPage(); await p.goto('http://localhost:8895/pc'); await p.waitForFunction(() => window.TABLO && TABLO.connected);
  await p.evaluate(() => { window.msgs = []; addEventListener('tablo-error', (e) => msgs.push(e.detail)); }); const s0 = S.match.home.score;
  dead = true; for (const c of socks) c.dead = true; const t1 = Date.now(); await p.evaluate(() => { TABLO.cmd('score', { side: 'home', delta: 1 }); TABLO.cmd('scene', { name: 'Mi-temps' }); });
  const seen = await until(() => p.evaluate(() => !TABLO.connected), 9000), after = (Date.now() - t1) / 1000, wait = await p.evaluate(() => TABLO.pending), msgs = await p.evaluate(() => msgs);
  check('Wi-Fi coupé sans prévenir : vu en quelques secondes, action gardée', seen && after < 6.5 && wait === 1, `${after.toFixed(1)} s, ${wait} en attente`);
  check('Action qui ne se rattrape pas : message', msgs.length === 1 && /vérifie/.test(msgs[0]), msgs[0]);
  dead = false; for (const c of socks) if (c.dead) c.destroy(); check('Au retour, le point est compté, une seule fois', await until(() => S.match.home.score === s0 + 1, 9000)); await sleep(600);
  check('Plus rien en attente', S.match.home.score === s0 + 1 && await p.evaluate(() => TABLO.pending === 0 && TABLO.connected)); await br.close(); relay.close();

  const ok = results.every(Boolean); console.log(ok ? `\nSOLIDITÉ OK (${results.length} vérifications)` : '\nSOLIDITÉ KO'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
