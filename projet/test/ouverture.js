// Au doigt, dans l'appli : ouverture animée, nouveautés, PC injoignable, lancer/arrêter le direct, alertes, image noire, moments forts.
const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const { chromium, devices } = require('playwright'), { createMock } = require('./mock-obs');
const results = [], check = (n, ok, d = '') => { results.push(!!ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), OUT = process.env.SHOTS || '', COURT = process.env.COURT || '';
(async () => {
  const dir = process.env.TABLO_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'zapp-ouv-'));
  Object.assign(process.env, { TABLO_PORT: '8863', TABLO_OBS_CONFIG: '/nulle', TABLO_HEALTH_MS: '300', TABLO_SILENCE_MS: '1500', TABLO_SETTLE_MS: '400' });
  const replayFile = path.join(dir, 'Replay.mkv'); execFileSync('ffmpeg', ['-v', 'error', ...(COURT ? ['-loop', '1', '-t', '20', '-i', COURT] : ['-f', 'lavfi', '-i', 'testsrc=s=640x360:d=20:r=15']), '-f', 'lavfi', '-i', 'sine=d=20', '-vf', 'scale=640:360', '-r', '15', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast', replayFile]);
  const jpg = (src) => execFileSync('ffmpeg', ['-v', 'error', ...src, '-vf', 'scale=720:405', '-frames:v', '1', '-f', 'mjpeg', '-']);
  const color = jpg(COURT ? ['-i', COURT] : ['-f', 'lavfi', '-i', 'testsrc=s=720x405']), black = jpg(['-f', 'lavfi', '-i', 'color=black:s=720x405']);
  const mock = createMock({ port: 4485, password: 'pw', quiet: true, replayFile }), st = mock.st; let img = color; st.onShot = (q, ok) => ok(img); st.sound = 0.12;
  await require('../src/server').start();
  const B = 'http://localhost:8863/', post = (b) => fetch(B + 'api/cmd', { method: 'POST', body: JSON.stringify(b) });
  await post({ cmd: 'config', patch: { obs: { host: '127.0.0.1', port: 4485, password: 'pw' } } }); await sleep(900);
  const b = await chromium.launch(), errs = [];
  const phone = async (init) => { const c = await b.newContext({ ...devices['iPhone 14 Pro'], viewport: { width: 393, height: 852 } }), p = await c.newPage(); p.setDefaultTimeout(5000); p.on('pageerror', (e) => errs.push(e.message)); if (init) await p.addInitScript(init); return p; };
  const shot = (p, n) => OUT && p.screenshot({ path: path.join(OUT, n + '.png') });

  // ----- Ouverture -----
  let p = await phone(() => localStorage.setItem('tablo-onb', '1')); await p.goto(B, { waitUntil: 'commit' });
  await p.waitForSelector('#intro'); check('Le logo s’anime à l’ouverture', await p.isVisible('#intro') && (await p.evaluate(() => document.getAnimations().length)) > 0);
  for (const t of [120, 420, 900]) { if (!OUT) break; await p.evaluate((x) => document.getAnimations().forEach((a) => { if (/zmIn|motIn/.test(a.animationName)) { a.pause(); a.currentTime = x; } }), t); await shot(p, 'intro-' + (1000 + t)); } await p.evaluate(() => document.getAnimations().forEach((a) => a.play())); await sleep(2300);
  check('Puis l’appli apparaît', !(await p.isVisible('#intro')));
  check('Nouveautés montrées', await p.isVisible('.news') && (await p.locator('.news div').count()) === require('../src/version').news.length, await p.textContent('#sheetBox h3')); await shot(p, '1-nouveautes'); const nv = await p.textContent('.news'); check('Ni guillemet ni « : » tout seul au bord d’une ligne', !/« | [»:;!?]/.test(nv), (/.{9}(« | [»:;!?]).{4}/.exec(nv) || [''])[0]);
  await p.click('#nwOk'); await sleep(400); await p.reload(); await sleep(2600);
  check('Une seule fois', !(await p.isVisible('.news')) && await p.isVisible('#start'));
  const neuf = await phone(); await neuf.goto(B); await sleep(2600); check('Tout premier lancement : la présentation, pas les nouveautés', await neuf.isVisible('#onb') && !(await neuf.isVisible('.news'))); await neuf.context().close();
  const seul = await phone(() => { localStorage.setItem('tablo-onb', '1'); window.WebSocket = class { constructor() { this.readyState = 0; } send() {} close() {} }; }); await seul.goto(B); await sleep(5900);
  check('PC injoignable : explication au lieu d’un écran vide', await seul.isVisible('.intro .help .primary') && /même Wi-Fi/.test(await seul.textContent('.intro .help'))); await shot(seul, '2-pc-injoignable'); await seul.context().close();
  // site sécurisé : la page d'aide est gardée sur le téléphone (localhost compte comme sécurisé)
  const cache = await phone(() => localStorage.setItem('tablo-onb', '1')); await cache.goto(B); await cache.evaluate(async () => { await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready; }); await sleep(500);
  check('Avec le PC allumé : toujours la page du PC', (await cache.goto(B)).ok() && await cache.evaluate(() => !!window.TABLO));
  await cache.context().route('**/*', (r) => r.abort()); await cache.goto(B).catch(() => {}); await sleep(400); check('PC éteint : page d’aide gardée sur le téléphone', /Le PC ne répond pas/.test(await cache.content())); await cache.context().close();

  // ----- Direct -----
  await post({ cmd: 'newMatch', sport: 'basket' }); await post({ cmd: 'cameraSet', i: 0, src: 'scene:Plan large' }); await p.reload(); await sleep(4200);
  check('Hors direct : pastille grise', (await p.textContent('#airT')) === 'PAS EN DIRECT'); await shot(p, '3-ecran');
  check('Jauge du son sur l’image', await p.isVisible('#vu') && (await p.locator('#vu .vub i.g').count()) > 2);
  await p.click('#onair'); await sleep(500); await shot(p, '4-lancer'); await p.click('#lvSw'); await p.click('#lvGo'); await sleep(1500);
  check('Lancé depuis le téléphone, avec enregistrement', st.outputs.includes('rtmp_output') && st.outputs.includes('ffmpeg_muxer') && /^DIRECT/.test(await p.textContent('#airT'))); await sleep(1200); await shot(p, '5-en-direct');
  const stop = await p.locator('[data-stop=stream]').boundingBox(), at = [stop.x + 90, stop.y + 30];
  await p.mouse.click(...at); await sleep(500); check('Un simple toucher n’arrête rien', st.outputs.includes('rtmp_output'));
  await p.click('#sheetX'); await sleep(300); st.net.lose = 8; await sleep(1600);
  check('Connexion faible : bandeau', await p.isVisible('#alerte.warn') && /Connexion trop faible/.test(await p.textContent('#alTx'))); await shot(p, '6-alerte');
  await p.click('#alX'); await sleep(700); check('Bandeau fermé : il ne revient pas tout de suite', !(await p.isVisible('#alerte'))); st.net.lose = 0;
  st.sound = 0; await sleep(2200); check('Aucun son : bandeau rouge', await p.isVisible('#alerte.ko') && /Aucun son/.test(await p.textContent('#alTx'))); await shot(p, '7-muet'); st.sound = 0.12; await sleep(600);
  img = black; await sleep(4500); check('Image noire expliquée', await p.isVisible('#noir') && /Plan large/.test(await p.textContent('#noirTx'))); await shot(p, '8-image-noire'); img = color; await sleep(1800); check('L’image revient : message retiré', !(await p.isVisible('#noir')));
  await p.click('#onair'); await sleep(500); const s2 = await p.locator('[data-stop=stream]').boundingBox(); await p.mouse.move(s2.x + 90, s2.y + 30); await p.mouse.down(); await sleep(700); await shot(p, '9-arreter'); await sleep(1100); await p.mouse.up(); await sleep(900);
  check('Appui long : direct arrêté, enregistrement gardé', !st.outputs.includes('rtmp_output') && st.outputs.includes('ffmpeg_muxer') && !(await p.isVisible('#alerte')) && /^REC/.test(await p.textContent('#airT')));
  await p.click('#sheetX'); await sleep(300);

  // ----- Moments forts -----
  await post({ cmd: 'replaySetup' }); await sleep(7500);
  for (const [sd, l] of [['home', 1], ['away', 2]]) { await p.locator(`#steps${sd === 'home' ? 'H' : 'A'} button`).last().click(); await sleep(1500); if (l === 1) await post({ cmd: 'period', value: 4 }); if (l === 1) await post({ cmd: 'clockSet', seconds: 20 }); }
  for (let i = 0; i < 40; i++) { const n = await p.evaluate(() => TABLO.state.clips.filter((c) => c.status === 'prêt').length); if (n >= 2) break; await sleep(300); }
  await p.click('nav [data-s=clips]'); await sleep(400); check('Mes clips : aucun ajouté d’office', (await p.locator('[data-clip]').count()) === 0);
  await p.click('[data-seg="1"]'); await sleep(500); check('Moments forts : rangés à part', (await p.locator('[data-clip]').count()) === 2, (await p.locator('.clip em').allTextContents()).join(', ')); await shot(p, '10-moments');
  await p.locator('[data-keep]').first().waitFor({ timeout: 30000 }); // « Garder » n'apparaît qu'une fois le clip fabriqué
  await p.waitForFunction(() => S.clips.every((c) => c.status !== 'en cours'), null, { timeout: 30000 }); await sleep(300); // un clip en fabrication ne se sélectionne pas, et la liste bouge quand il est prêt
  check('« Garder » répond pendant que le clip se dévoile', await p.evaluate(() => { const c = S.clips.find((x) => x.auto); c.status = 'en cours'; renderClips(); c.status = 'prêt'; renderClips(); const v = document.querySelector('#clipList .rev'), k = document.querySelector(`[data-clip="${c.id}"] .keep`).getBoundingClientRect(); return !!v && !!document.elementFromPoint(k.left + k.width / 2, k.top + k.height / 2).closest('[data-keep]'); }));
  await p.locator('[data-keep]').first().click(); await sleep(400); check('« Garder » en un toucher', (await p.locator('[data-clip]').count()) === 1);
  await p.click('#bSel'); await p.locator('[data-clip]').first().click(); await sleep(200); check('Sélection : Garder proposé, Montage retiré', await p.isVisible('.selbar [data-do=keep]') && !(await p.isVisible('.selbar [data-do=montage]'))); await shot(p, '11-tri');
  await p.click('.selbar [data-do=keep]'); await sleep(400); await p.click('[data-seg=""]'); await sleep(300); check('Les deux sont dans Mes clips', (await p.locator('[data-clip]').count()) === 2);
  await post({ cmd: 'overlay', mode: 'full', label: 'MI-TEMPS' }); await p.click('#bHome'); await post({ cmd: 'overlay', mode: 'bar' }); await sleep(300); await p.click('#bPer'); await p.click('#pEnd'); await sleep(2100); check('Fin du match : rappel d’arrêter', await p.isVisible('#afStop'), await p.textContent('#afStop b')); await shot(p, '12-apres');
  const petit = await b.newContext({ ...devices['iPhone SE'], viewport: { width: 320, height: 568 } }).then((c) => c.newPage()); await petit.addInitScript(() => { localStorage.setItem('tablo-onb', '1'); localStorage.setItem('zapp-news', '1'); }); st.net.lose = 8; await post({ cmd: 'liveStart' }); await petit.goto(B); await sleep(3500); await shot(petit, '13-petit');
  check('Petit iPhone : rien ne déborde', await petit.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  check('Aucune erreur dans les pages', errs.length === 0, errs.join(' / '));
  await b.close(); const ok = results.every(Boolean); console.log(ok ? `\nOUVERTURE ET DIRECT AU DOIGT OK (${results.length} vérifications)` : '\nKO'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
