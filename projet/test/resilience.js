// Reprise automatique après un plantage + clips verticaux automatiques + signature.
// Lance TABLO avec son « gardien », provoque un vrai plantage en plein replay et vérifie
// que tout repart tout seul : score, chrono, scène OBS, clips.
const fs = require('fs'), os = require('os'), path = require('path');
const { spawn, spawnSync } = require('child_process');
const WS = require('ws');
const { createMock } = require('./mock-obs');
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ' — ' + detail : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await sleep(150); } return false; };

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tablo-reprise-'));
  const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
  // un vrai fichier « replay » de 30 s, comme celui qu'OBS enregistre
  const replayFile = path.join(dir, 'Replay test.mkv');
  if (hasFfmpeg) spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=30:d=30', '-f', 'lavfi', '-i', 'sine=d=30', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', '-shortest', replayFile]);
  const mock = createMock({ port: 4499, password: 'Rep42', quiet: true, replayFile, replayMs: 30000 });
  const obsCfg = path.join(dir, 'obs.json');
  fs.writeFileSync(obsCfg, JSON.stringify({ server_enabled: true, server_port: 4499, auth_required: true, server_password: 'Rep42' }));
  const env = { ...process.env, TABLO_WATCHDOG: '1', TABLO_NO_BROWSER: '1', TABLO_PORT: '8847', TABLO_DATA: path.join(dir, 'donnees'), TABLO_OBS_CONFIG: obsCfg, TABLO_HEARTBEAT_MS: '1500' };
  const guard = spawn(process.execPath, [path.join(__dirname, '..', 'src', 'main.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; guard.stdout.on('data', (d) => { log += d; }); guard.stderr.on('data', (d) => { log += d; });
  const base = 'http://localhost:8847';
  const info = () => fetch(base + '/api/info').then((r) => r.json()).catch(() => null);
  const post = (b) => fetch(base + '/api/cmd', { method: 'POST', body: JSON.stringify(b) }).then(async (r) => ({ ok: r.ok, j: await r.json() })).catch((e) => ({ ok: false, j: { error: e.message } }));
  let S = null, ws = null;
  const connectWs = () => { ws = new WS(base.replace('http', 'ws') + '/ws'); ws.on('message', (m) => { const x = JSON.parse(m); if (x.state) S = x.state; }); ws.on('error', () => {}); ws.on('close', () => setTimeout(connectWs, 300)); };
  try {
    let i0 = null; await until(async () => (i0 = await info()) && i0.pid, 10000);
    for (let k = 0; k < 40 && !(i0 && i0.pid); k++) { await sleep(250); i0 = await info(); }
    check('TABLO démarre sous son gardien', !!(i0 && i0.pid));
    connectWs();
    await until(() => S && S.obs.connected);
    check('OBS connecté', S && S.obs.connected);

    // ---------- Signature ----------
    await post({ cmd: 'config', patch: { signature: '@mon.compte' } });
    await post({ cmd: 'newMatch', sport: 'basket' });
    await post({ cmd: 'score', side: 'home', value: 12 }); await post({ cmd: 'score', side: 'away', value: 9 });
    await post({ cmd: 'clockStart' });
    await sleep(400);
    check('Signature enregistrée', S.config.signature === '@mon.compte');
    check('Ancienne signature « Réalisé par TABLO » plus imposée', S.config.signature !== 'Réalisé par TABLO');

    // ---------- Clips ----------
    check('ffmpeg trouvé pour fabriquer les clips', S.clipsReady === hasFfmpeg, hasFfmpeg ? 'oui' : 'absent de cette machine');
    const r1 = await post({ cmd: 'replay', slow: false });
    check('Replay lancé', r1.ok, r1.j.error);
    await until(() => S.clips.length > 0, 5000);
    check('Un clip est créé automatiquement pour le replay', S.clips.length === 1 && S.clips[0].label === 'REPLAY', S.clips[0] && S.clips[0].file);
    if (hasFfmpeg) {
      await until(() => S.clips[0].status !== 'en cours', 60000);
      const c = S.clips[0];
      check('Clip fabriqué', c.status === 'prêt', c.error);
      const f = path.join(env.TABLO_DATA, 'clips', c.file);
      const pr = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration', '-of', 'csv=p=0', f]).stdout.toString().trim().split('\n');
      check('Format vertical 1080 × 1920', pr[0] === '1080,1920', pr[0]);
      const dur = Number(pr[1]);
      check('Durée = durée du replay (8 s au basket)', Math.abs(dur - 8) < 0.6, dur.toFixed(2) + ' s');
      check('Nom du fichier lisible (équipes + score)', /LOC-12-9-VIS_replay\.mp4$/.test(c.file), c.file);
      check('Chrono lisible sur le clip', /· \d+:\d\d$/.test(c.meta), c.meta);
      check('Miniature créée', fs.existsSync(path.join(env.TABLO_DATA, 'clips', c.thumb)));
      const rg = await fetch(`${base}/clips/${encodeURIComponent(c.file)}`, { headers: { Range: 'bytes=0-99' } });
      check('Lecture vidéo par morceaux (iPhone)', rg.status === 206 && (await rg.arrayBuffer()).byteLength === 100, String(rg.status));
      await until(() => !S.playback.kind, 20000);
      const r2 = await post({ cmd: 'clip' });
      check('« ✂ Clip » sans passer à l’antenne', r2.ok && S.playback.kind !== 'replay', r2.j.error);
      await until(() => S.clips.length === 2 && S.clips[0].status !== 'en cours', 60000);
      check('Deuxième clip fabriqué', S.clips[0].status === 'prêt' && S.clips[0].label === 'ACTION', S.clips[0].error);
      await post({ cmd: 'clipDelete', id: S.clips[0].id }); await sleep(300);
      check('Supprimer un clip', S.clips.length === 1);
      // carte « score final » (avec un nom piégeux : apostrophe, deux-points, virgule, %)
      await post({ cmd: 'score', side: 'home', value: 12 });
      await post({ cmd: 'finalCard' });
      await until(() => S.clips[0] && S.clips[0].type === 'image' && S.clips[0].status !== 'en cours', 30000);
      const fc = S.clips[0];
      check('Carte « score final » fabriquée', fc.status === 'prêt', fc.error);
      const fp = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', path.join(env.TABLO_DATA, 'clips', fc.file)]).stdout.toString().trim();
      check('Carte au format story 1080 × 1920', fp === '1080,1920', fp);
      await post({ cmd: 'clipDelete', id: fc.id }); await sleep(300);
      // noms et @ avec caractères spéciaux : le clip doit quand même se fabriquer
      await post({ cmd: 'config', patch: { signature: "@l'équipe:100%,ok" } });
      await post({ cmd: 'finalCard' });
      await until(() => S.clips[0] && S.clips[0].type === 'image' && S.clips[0].status !== 'en cours', 30000);
      check('Caractères spéciaux dans le @ acceptés', S.clips[0].status === 'prêt', S.clips[0].error);
      await post({ cmd: 'clipDelete', id: S.clips[0].id });
      await post({ cmd: 'config', patch: { signature: '@mon.compte' } }); await sleep(300);
      // résumé du match : les replays du match puis la carte de fin, en une vidéo
      const rr = await post({ cmd: 'recap' });
      check('Résumé du match demandé', rr.ok, rr.j.error);
      await until(() => { const x = S.clips.find((c) => c.label === 'RÉSUMÉ'); return x && x.status !== 'en cours'; }, 90000);
      const rc = S.clips.find((c) => c.label === 'RÉSUMÉ');
      check('Résumé fabriqué', rc && rc.status === 'prêt', rc && rc.error);
      check('Carte « score final » fabriquée avec le résumé', S.clips.some((c) => c.type === 'image' && c.status === 'prêt'));
      const rp = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height,codec_type:format=duration', '-of', 'csv=p=0', path.join(env.TABLO_DATA, 'clips', rc.file)]).stdout.toString().trim();
      check('Résumé vertical, avec le son', /1080,1920/.test(rp) && /audio/.test(rp), rp.replace(/\n/g, ' | '));
      const rd = Number(rp.split('\n').pop());
      check('Résumé = action (7 s max) + carte (4 s)', Math.abs(rd - 11) < 0.7, rd.toFixed(2) + ' s');
    }
    await until(() => !S.playback.kind, 20000);
    await post({ cmd: 'config', patch: { clips: { enabled: false } } });

    // ---------- Plantage en plein replay ----------
    await post({ cmd: 'scene', name: 'Cam 2 — Banc' });
    await sleep(300);
    post({ cmd: 'replay', slow: true }).catch(() => {});
    await until(() => mock.st.current === 'ZAPP LIVE · Replay', 6000);
    check('Replay à l’antenne au moment du plantage', mock.st.current === 'ZAPP LIVE · Replay', mock.st.current);
    const before = { home: S.match.home.score, away: S.match.away.score, clock: S.match.clock };
    const pid = (await info()).pid;
    process.kill(pid, 'SIGKILL'); // plantage brutal, comme un crash Windows
    const tCrash = Date.now();
    let i1 = null;
    await until(async () => false, 300);
    for (let k = 0; k < 60; k++) { await sleep(200); i1 = await info(); if (i1 && i1.pid && i1.pid !== pid) break; }
    const back = (Date.now() - tCrash) / 1000;
    check('TABLO redémarre tout seul', !!(i1 && i1.pid && i1.pid !== pid), `${back.toFixed(1)} s`);
    await until(() => S && S.resume, 8000);
    check('Score repris tel quel', S.match.home.score === before.home && S.match.away.score === before.away, `${S.match.home.score}–${S.match.away.score}`);
    check('Chrono toujours en marche', S.match.clock.running === true);
    check('Chrono cohérent (il a continué pendant la coupure)', S.match.clock.at === before.clock.at && S.match.clock.seconds === before.clock.seconds);
    check('iPhone prévenu : « match repris »', !!S.resume && S.resume.home === before.home);
    await until(() => S.obs.connected && mock.st.current !== 'ZAPP LIVE · Replay', 10000);
    check('OBS revient tout seul sur la caméra d’avant', mock.st.current === 'Cam 2 — Banc', mock.st.current);
    check('Signature gardée', S.config.signature === '@mon.compte');
    check('Le gardien a noté le redémarrage', /Redémarrage automatique/.test(log));

    // ---------- Chrono qui tourne sans rien toucher : sauvegardé quand même ----------
    const sv1 = JSON.parse(fs.readFileSync(path.join(env.TABLO_DATA, 'match.json'), 'utf8')).savedAt;
    await sleep(2500);
    const sv2 = JSON.parse(fs.readFileSync(path.join(env.TABLO_DATA, 'match.json'), 'utf8')).savedAt;
    check('Chrono en marche resauvegardé tout seul (reprise possible même après 10 min sans action)', sv2 > sv1);

    // ---------- Vieux match : pas de reprise du chrono ----------
    const mf = path.join(env.TABLO_DATA, 'match.json');
    const m = JSON.parse(fs.readFileSync(mf, 'utf8')); m.savedAt = Date.now() - 3600e3; m.clock.running = true;
    const pid2 = (await info()).pid; process.kill(pid2, 'SIGKILL');
    await sleep(150); fs.writeFileSync(mf, JSON.stringify(m));
    for (let k = 0; k < 60; k++) { await sleep(200); const x = await info(); if (x && x.pid && x.pid !== pid2) break; }
    await sleep(800);
    check('Match vieux d’1 h : chrono arrêté au redémarrage', S.match.clock.running === false && !S.resume);
  } catch (e) {
    check('Exception', false, e.stack);
  } finally {
    guard.kill('SIGTERM'); try { ws && ws.removeAllListeners('close'); ws && ws.close(); } catch (e) { /* rien */ }
    mock.close();
    const ok = results.every(Boolean);
    console.log(ok ? `\nREPRISE ET CLIPS OK (${results.length} vérifications)` : `\nÉCHEC (${results.filter((x) => !x).length}/${results.length})\n` + log.slice(-2000));
    setTimeout(() => process.exit(ok ? 0 : 1), 300);
  }
})();
