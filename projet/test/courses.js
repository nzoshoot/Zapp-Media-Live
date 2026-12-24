// Cas de course pendant le direct : double appui, Stop pendant la préparation, coupure manuelle.
// OBS ne doit JAMAIS rester bloqué sur l'image du replay ou de la pub.
const fs = require('fs'), os = require('os'), path = require('path');
const { createMock } = require('./mock-obs');
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ' — ' + detail : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const mock = createMock({ port: 4497, password: '', quiet: true, replayMs: 30000, saveDelayMs: 1500 });
  process.env.TABLO_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'tablo-courses-'));
  process.env.TABLO_PORT = '8813'; process.env.TABLO_OBS_CONFIG = path.join(process.env.TABLO_DATA, 'aucun.json'); process.env.TABLO_NO_BROWSER = '1';
  const { start } = require('../src/server'); await start();
  const base = 'http://localhost:8813';
  const post = (b) => fetch(base + '/api/cmd', { method: 'POST', body: JSON.stringify(b) }).then(async (r) => ({ ok: r.ok, j: await r.json() }));
  const state = () => new Promise((r) => { const W = require('ws'); const w = new W('ws://localhost:8813/ws'); w.on('message', (m) => { r(JSON.parse(m).state); w.close(); }); });
  try {
    await post({ cmd: 'config', patch: { obs: { host: '127.0.0.1', port: 4497, password: '' }, replay: { normalSeconds: 3 } } });
    await sleep(1500);
    await post({ cmd: 'scene', name: 'Cam 2 — Banc' }); await sleep(9000); // tampon rempli

    // 1. double appui
    const [a, b] = await Promise.all([post({ cmd: 'replay' }), post({ cmd: 'replay' })]);
    check('Double appui : un seul replay', [a.ok, b.ok].filter(Boolean).length === 1, `${a.ok}/${b.ok}`);
    for (let i = 0; i < 150 && (await state()).playback.kind; i++) await sleep(100);
    check('… puis retour à la caméra', mock.st.current === 'Cam 2 — Banc', mock.st.current);

    // 2. Stop pendant la sauvegarde du replay (OBS lent)
    const p = post({ cmd: 'replay' }); await sleep(300);
    await post({ cmd: 'playbackStop' }); await p; await sleep(2500);
    let S = await state();
    check('Stop pendant la préparation : jamais bloqué sur le replay', mock.st.current === 'Cam 2 — Banc' && !S.playback.kind, mock.st.current);

    // 3. Stop pendant la lecture
    post({ cmd: 'replay' }); for (let i = 0; i < 60 && mock.st.current !== 'ZAPP LIVE · Replay'; i++) await sleep(100);
    check('Replay à l’antenne', mock.st.current === 'ZAPP LIVE · Replay', mock.st.current);
    await post({ cmd: 'playbackStop' }); await sleep(1500);
    check('Stop pendant la lecture : retour à la caméra', mock.st.current === 'Cam 2 — Banc', mock.st.current);

    // 4. coupure manuelle pendant le replay : TABLO respecte ton choix
    post({ cmd: 'replay' }); await sleep(2400);
    await post({ cmd: 'scene', name: 'Mi-temps' }); await sleep(6000);
    S = await state();
    check('Changement de caméra manuel pendant le replay respecté', mock.st.current === 'Mi-temps' && !S.playback.kind, mock.st.current);

    // 5. pub image arrêtée tout de suite
    await post({ cmd: 'scene', name: 'Cam 2 — Banc' }); await sleep(300);
    const up = await fetch(base + '/api/ad/upload?ext=png&name=x', { method: 'POST', body: fs.readFileSync(path.join(__dirname, '..', 'public', 'icon-512.png')) });
    const ad = await up.json();
    const pa = post({ cmd: 'adPlay', id: ad.id }); await sleep(30);
    await post({ cmd: 'playbackStop' }); await pa; await sleep(2000);
    check('Pub arrêtée pendant sa préparation : pas bloqué sur la pub', mock.st.current === 'Cam 2 — Banc', mock.st.current);

    // 6. requêtes piégées : jamais de plantage
    const bad = await fetch(base + '/%E0%A4%A').then((r) => r.status, () => 0);
    check('Adresse mal formée : réponse 400', bad === 400, String(bad));
    await post({ cmd: 'score', side: 'home', value: 'abc' }); await post({ cmd: 'score', side: '__proto__', delta: 1 });
    S = await state();
    check('Score invalide ignoré', Number.isFinite(S.match.home.score));
  } catch (e) {
    check('Exception', false, e.stack);
  } finally {
    mock.close();
    const ok = results.every(Boolean);
    console.log(ok ? `\nCAS DE COURSE OK (${results.length} vérifications)` : `\nÉCHEC (${results.filter((x) => !x).length}/${results.length})`);
    setTimeout(() => process.exit(ok ? 0 : 1), 300);
  }
})();
