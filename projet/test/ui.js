// Parcours complet de l'appli iPhone, comme un vrai utilisateur, du premier lancement à la carte de fin.
// Lance son propre TABLO (port 8841) avec un faux OBS. Nécessite Playwright (npm run test:ui).
const fs = require('fs'), os = require('os'), path = require('path');
const { spawn, spawnSync } = require('child_process');
const { chromium, devices } = require('playwright');
const { createMock } = require('./mock-obs');
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ' — ' + detail : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tablo-ui-'));
  const replayFile = path.join(dir, 'Replay.mkv');
  spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=30:d=30', '-f', 'lavfi', '-i', 'sine=d=30', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', '-shortest', replayFile]);
  const logo = path.join(dir, 'logo.png');
  spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=0xE5223A:s=200x200', '-frames:v', '1', logo]);
  const mock = createMock({ port: 4479, password: 'Ui42', quiet: true, replayFile, replayMs: 30000 });
  const obsCfg = path.join(dir, 'obs.json');
  fs.writeFileSync(obsCfg, JSON.stringify({ server_enabled: true, server_port: 4479, auth_required: true, server_password: 'Ui42' }));
  const env = { ...process.env, TABLO_NO_BROWSER: '1', TABLO_PORT: '8841', TABLO_DATA: path.join(dir, 'donnees'), TABLO_OBS_CONFIG: obsCfg };
  const start = () => spawn(process.execPath, [path.join(__dirname, '..', 'src', 'main.js')], { env, stdio: 'ignore' });
  const busy = await fetch('http://localhost:8841/api/info').then(() => true, () => false);
  if (busy) { console.log('✗ Le port 8841 est déjà pris par un autre TABLO : arrête-le avant le test'); process.exit(1); }
  let srv = start(); await sleep(2500);
  process.on('exit', () => { try { srv.kill(); } catch (e) { /* déjà arrêté */ } });
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGPIPE']) process.on(sig, () => process.exit(1));
  const base = 'http://localhost:8841';
  const b = await chromium.launch(); const errs = [];
  const c = await b.newContext({ ...devices['iPhone 14 Pro'] });
  const p = await c.newPage();
  p.on('pageerror', (e) => errs.push('app: ' + e.message));
  const st = () => p.evaluate(() => TABLO.state);
  const toastText = () => p.textContent('#toastT');
  const swipe = async (sel, dy) => { const bx = await p.locator(sel).boundingBox(); await p.mouse.move(bx.x + bx.width / 2, bx.y + 20); await p.mouse.down(); await p.mouse.move(bx.x + bx.width / 2, bx.y + 20 + dy, { steps: 6 }); await p.mouse.up(); };
  const hold = async (sel, ms) => { const bx = await p.locator(sel).boundingBox(); await p.mouse.move(bx.x + 30, bx.y + 25); await p.mouse.down(); await sleep(ms); await p.mouse.up(); };
  const pubs = async () => { await p.click('#bAds'); await sleep(450); await p.click('#sheetBox [data-s=pubs], #sheetBox #bAdEmpty'); };
  try {
    // ---------- Premier lancement ----------
    await p.goto(base + '/'); await sleep(1500);
    if (process.env.UI_DEBUG) { p.on('console', (m) => console.log('  [page]', m.text())); console.log('  connecté :', await p.evaluate(() => TABLO.connected)); }
    check('Présentation au premier lancement', await p.isVisible('#onb'));
    await p.click('#onbNext'); await sleep(700); await p.click('#onbNext'); await sleep(700);
    await p.fill('#onbSig', '@test.ui'); await p.click('#onbNext'); await sleep(800);
    check('@ saisi à la présentation enregistré', (await st()).config.signature === '@test.ui');
    check('Écran Nouveau match ensuite', await p.isVisible('#start'));
    // créer deux équipes depuis Nouveau match
    for (const [side, name] of [['#stH', 'AS Saint-Martin'], ['#stA', 'Vendée Basket Club']]) {
      await p.click(side); await sleep(500); await p.click('#pNew'); await sleep(500);
      await p.fill('#fName', name); await p.locator('#sheetBox input[type=file]').setInputFiles(logo); await sleep(1200);
      await p.click('#fSave'); await sleep(900);
    }
    const s0 = await st();
    check('Équipes créées et choisies', s0.teams.length === 2 && /AS Saint-Martin/.test(await p.textContent('#stH')) && /Vendée/.test(await p.textContent('#stA')));
    check('Lettres auto (ASM, VBC)', s0.teams.map((t) => t.short).sort().join() === 'ASM,VBC', s0.teams.map((t) => t.short).join());
    await p.click('#stGo'); await sleep(2000);
    let s = await st();
    check('Match lancé avec les bonnes équipes', s.match.home.short === 'ASM' && s.match.away.short === 'VBC' && !(await p.isVisible('#start')));

    // ---------- Score ----------
    await p.tap('#scH'); await sleep(350);
    check('Toucher = +1', (await st()).match.home.score === 1);
    check('Toast « +1 pour ASM » avec Annuler', /\+1 pour ASM/.test(await toastText()));
    await p.click('#toastB'); await sleep(400);
    check('Annuler remet le score', (await st()).match.home.score === 0);
    await p.click('#stepsA [data-step="3"]'); await sleep(350);
    check('Bouton +3', (await st()).match.away.score === 3);
    await swipe('#scA', 70); await sleep(350);
    check('Glisser vers le bas = −1', (await st()).match.away.score === 2);
    await swipe('#scH', 70); await sleep(350);
    check('Pas de score négatif', (await st()).match.home.score === 0);
    await swipe('#scH', -70); await sleep(350);
    check('Glisser vers le haut ne change rien', (await st()).match.home.score === 0);
    await hold('#scH', 700); await sleep(400);
    check('Appui long ouvre la correction', await p.isVisible('#cVal'));
    await p.fill('#cVal', '42'); await p.click('#cOk'); await sleep(400);
    check('Correction appliquée', (await st()).match.home.score === 42);
    check('Appui long n’ajoute pas de point en plus', (await st()).match.home.score === 42);

    // ---------- Chrono et période ----------
    await p.click('#bClock'); await sleep(1300);
    s = await st();
    check('Chrono démarre', s.match.clock.running === true);
    await p.click('#bClock'); await sleep(300);
    check('Chrono s’arrête', (await st()).match.clock.running === false);
    await p.click('#bClockSet'); await sleep(400); await p.fill('#cT', '4:30'); await p.click('#cOk'); await sleep(400);
    check('Chrono réglé à 4:30', (await p.textContent('#clockD')).trim() === '4:30', await p.textContent('#clockD'));
    await p.click('#bPer'); await sleep(450); await p.click('[data-per="2"]'); await sleep(400);
    check('Période +1', (await st()).match.period === 2);

    // ---------- Caméras ----------
    check('Les 3 boutons CAM sont visibles', (await p.locator('#s-live .cam:visible').count()) === 3);
    for (const [i, sc] of [[0, 'Plan large'], [2, 'Cam 3 — Tableau']]) { await p.click(`#s-live [data-cam="${i}"]`); await sleep(500); await p.selectOption('#cSrc', 'scene:' + sc); await p.click('#cOk'); await sleep(500); }
    await p.click('#s-live [data-cam="0"]'); await sleep(300); const un = mock.st.current;
    await p.click('#s-live [data-cam="2"]'); await sleep(300);
    check('CAM 1 puis CAM 3 : un seul toucher chacun', un === 'Plan large' && mock.st.current === 'Cam 3 — Tableau', `${un} > ${mock.st.current}`);
    check('CAM 2 et CAM 3 portent le nom des équipes, CAM 1 « Plan large »', (await p.locator('#s-live .cam b').allTextContents()).join() === 'Plan large,ASM,VBC');
    for (let i = 0; i < 30 && await p.evaluate(() => document.getElementById('screen').classList.contains('fake')); i++) await sleep(200);
    check('La vraie image d’OBS remplace l’aperçu dessiné', await p.evaluate(() => document.getElementById('vue').naturalWidth > 0 && getComputedStyle(document.getElementById('vueOv')).display === 'none'));
    for (let i = 0; i < 30 && !(await p.evaluate(() => ['0', '2'].every((k) => document.querySelector(`#s-live [data-vue="${k}"]`).naturalWidth > 0))); i++) await sleep(200);
    check('Chaque caméra choisie montre son image', await p.evaluate(() => ['0', '2'].every((k) => document.querySelector(`#s-live [data-vue="${k}"]`).src.startsWith('blob:'))));
    check('Autres scènes OBS repliées', !(await p.isVisible('#scenes')));
    await p.click('#bScenes'); await sleep(200);
    await p.click('[data-scene="Cam 2 — Banc"]'); await sleep(600);
    check('Toucher une caméra la passe à l’antenne', mock.st.current === 'Cam 2 — Banc', mock.st.current);
    check('La caméra à l’antenne est en rouge', await p.isVisible('.scene.on[data-scene="Cam 2 — Banc"]'));

    // ---------- REPLAY ----------
    await sleep(8500); // le tampon de relecture se remplit (8 s après démarrage)
    await hold('#bReplay', 120); await sleep(1500);
    s = await st();
    check('REPLAY touché = replay normal', s.playback.kind === 'replay' && !s.playback.slow, s.playback.label);
    check('Cadre rouge pendant le replay', await p.evaluate(() => document.body.classList.contains('air-pb')));
    check('Étiquette REPLAY en haut', (await p.textContent('#onair')).includes('REPLAY'));
    for (let i = 0; i < 40 && !/^\d+$/.test((await p.textContent('#pgC')).trim()); i++) await sleep(100); // il démarre avec l'action, après la page REPLAY
    check('Compte à rebours affiché', /^\d+$/.test((await p.textContent('#pgC')).trim()), await p.textContent('#pgC'));
    await p.click('#bStopPb'); await sleep(2500);
    s = await st();
    check('Stop : retour à la caméra d’avant', !s.playback.kind && mock.st.current === 'Cam 2 — Banc', mock.st.current);
    check('Cadre éteint après', !(await p.evaluate(() => document.body.classList.contains('air-pb'))));
    await p.click('#bSlow'); await sleep(1500);
    s = await st();
    check('RALENTI touché = ralenti', s.playback.kind === 'replay' && s.playback.slow === true, s.playback.label);
    check('Pas de deuxième replay pendant le premier : le bouton est devenu STOP', !(await p.isVisible('#bReplay')) && await p.isVisible('#bStopPb'));
    await p.click('#bStopPb'); await sleep(2500);

    // ---------- Clips ----------
    await p.click('nav [data-s=clips]'); await sleep(600);
    for (let i = 0; i < 60 && (await st()).clips.some((x) => x.status === 'en cours'); i++) await sleep(500);
    s = await st();
    check('2 clips fabriqués automatiquement', s.clips.length === 2 && s.clips.every((x) => x.status === 'prêt'), s.clips.map((x) => x.status).join());
    await p.locator('[data-clip]').first().click(); await sleep(1200);
    check('Le clip se lit dans l’appli', await p.evaluate(() => { const v = document.querySelector('#sheetBox video'); return !!v && v.readyState >= 1; }));
    const href = await p.getAttribute('#sheetBox a.primary', 'href');
    const head = await fetch(base + href, { method: 'HEAD' });
    check('Lien d’enregistrement : vidéo MP4 en pièce jointe', head.ok && head.headers.get('content-type') === 'video/mp4' && /attachment/.test(head.headers.get('content-disposition') || ''), head.headers.get('content-type'));
    await p.click('#sheetX'); await sleep(400);
    check('La vidéo s’arrête quand on ferme', await p.evaluate(() => !document.querySelector('#sheetBox video') || document.querySelector('#sheetBox video').paused));
    await p.click('#bClip2'); // juste après un replay, le PC attend 4 s de direct avant de garder l'action
    for (let i = 0; i < 80 && !((x) => x.label === 'ACTION' && x.status !== 'en cours')((await st()).clips[0]); i++) await sleep(500);
    s = await st(); check('« Dernière action »', s.clips.length === 3 && s.clips[0].label === 'ACTION' && s.clips[0].status === 'prêt', s.clips.map((x) => x.label + ' ' + x.status).join());

    // ---------- Partenaires ----------
    await p.evaluate(() => cmd('installOverlay')); await sleep(800);
    mock.output(['rtmp_output']); // OBS part en direct : le temps d'antenne des partenaires est mesuré
    await pubs(); await sleep(500);
    await p.click('#bAddSpon'); await sleep(500); await p.fill('#fName', 'Boulangerie <b>Martin</b>');
    await p.locator('#sheetBox input[type=file]').setInputFiles(logo); await sleep(1200);
    await p.click('#fMain'); await p.click('#fSave'); await sleep(600);
    check('Partenaire ajouté (nom avec balises affiché tel quel)', (await p.textContent('#sponList')).includes('Boulangerie <b>Martin</b>'));
    await p.locator('#adFile').setInputFiles(logo); await sleep(2500);
    check('Pub image ajoutée', (await st()).ads.length === 1);
    await p.click('#bHome'); await sleep(500);
    await p.click('#bAds'); await sleep(500);
    await p.locator('[data-spon]').first().click(); await sleep(500);
    check('Bandeau partenaire lancé depuis PUB', (await st()).match.banner.until > Date.now());
    await p.click('#bAds'); await sleep(500); await p.locator('[data-ad]').first().click(); await sleep(1500);
    check('Spot plein écran lancé', (await st()).playback.kind === 'ad');
    await p.click('#bStopPb'); await sleep(2500);

    // ---------- Écran plein et fin de match ----------
    await p.click('#bFull'); await sleep(500); await p.click('[data-l="MI-TEMPS"]'); await sleep(500);
    s = await st();
    check('MI-TEMPS en plein écran', s.match.overlay.mode === 'full' && s.match.overlay.label === 'MI-TEMPS');
    check('Cadre bleu + étiquette MI-TEMPS', await p.evaluate(() => document.body.classList.contains('air-full')) && (await p.textContent('#onair')).includes('MI-TEMPS'));
    await p.click('#bFull'); await sleep(400);
    check('ÉCRAN → retour au match', (await st()).match.overlay.mode === 'bar');
    await p.click('#bFull'); await sleep(400); await p.click('#lHide'); await sleep(400);
    check('Masquer le score', (await st()).match.overlay.mode === 'hidden');
    await p.click('#bFull'); await sleep(400);
    check('Réafficher le score', (await st()).match.overlay.mode === 'bar');
    await p.click('#bFull'); await sleep(400); await p.click('[data-l="FIN DU MATCH"]'); await sleep(2200);
    check('Fin du match : score, résumé et carte proposés', /Victoire : ASM/.test(await p.textContent('#sheetBox')) && /score final/.test(await p.textContent('#afGo')), await p.textContent('#afGo'));
    await p.click('#afGo'); await sleep(500);
    const t0 = Date.now(); while (Date.now() - t0 < 60000 && (await st()).clips.some((x) => x.status === 'en cours')) await sleep(500); // le montage dépend de ce que fait l'ordinateur à côté
    const attente = Math.round((Date.now() - t0) / 1000); s = await st();
    const card = s.clips.find((x) => x.type === 'image');
    check('Carte « score final » prête', card && card.status === 'prêt', JSON.stringify(card));
    check('Résumé vidéo fabriqué avec la carte', s.clips.some((x) => x.label === 'RÉSUMÉ' && x.status === 'prêt'), s.clips.filter((x) => x.label === 'RÉSUMÉ').map((x) => `${x.status} ${x.error || ''}`).join() + ` après ${attente} s`);
    await p.click('nav [data-s=clips]'); await sleep(500); await p.locator(`[data-clip="${card && card.id}"]`).first().click(); await sleep(800);
    check('La carte s’affiche en image', await p.isVisible('#sheetBox img.player'));
    await p.click('#cDel'); await sleep(200);
    p.once('dialog', (d) => d.accept());
    await p.click('#cDel', { timeout: 1500 }).catch(() => {}); await sleep(600);
    await p.click('#bFull', { timeout: 1500 }).catch(() => {}); await sleep(300);

    // ---------- Bilan partenaire ----------
    mock.output([]); await sleep(1200);
    await pubs(); await sleep(400);
    check('Bilan du match proposé dans Pubs', /ASM/.test(await p.textContent('#bilanList')));
    await p.click('[data-bilan]'); await sleep(500);
    check('Temps d’antenne du partenaire affiché', /Boulangerie <b>Martin<\/b>.*à l’écran/s.test(await p.textContent('#bilanRows')), (await p.textContent('#bilanRows')).slice(0, 120));
    await p.fill('#bViews', '850'); await p.locator('[data-doc]').first().click(); await p.waitForSelector('#dPdf', { timeout: 20000 });
    const pdf = await fetch(base + await p.getAttribute('#dPdf', 'href')), pdfB = Buffer.from(await pdf.arrayBuffer());
    check('Document PDF prêt à envoyer', pdf.ok && pdfB.slice(0, 5).toString() === '%PDF-' && pdfB.length > 50000, `${Math.round(pdfB.length / 1024)} Ko`);
    check('Vues du direct enregistrées', (await st()).bilans[0].views === 850);
    await p.click('#dBack'); await sleep(400);
    check('Retour à la liste, document gardé', /Ouvrir/.test(await p.textContent('#bilanRows')));
    await p.click('#sheetX'); await sleep(400);

    // ---------- Réglages ----------
    await p.click('header [data-s=set]'); await sleep(500);
    const row = async (id) => { await p.locator('details.set', { has: p.locator(id) }).locator('summary').click(); await sleep(550); }; // plus de 0,5 s : un double toucher est ignoré
    check('Réglages repliés au départ', !(await p.isVisible('#sig')) && !(await p.isVisible('#clipAuto')));
    await row('#sig'); await row('#clipAuto');
    await p.click('#clipAuto'); await sleep(400);
    check('Interrupteur des clips auto', (await st()).config.clips.enabled === false);
    await p.click('#clipAuto'); await sleep(300);
    for (const id of ['#checks', '#ocrProfile', '#secCard', '#bAddTeam', '#obsAutoSw']) { await row(id); check(`Rubrique ${id} : s’ouvre`, await p.isVisible(id)); }
    await p.fill('#sig', '@nouveau'); await p.locator('#sig').dispatchEvent('change'); await sleep(400);
    check('@ modifiable dans Réglages', (await st()).config.signature === '@nouveau');
    await p.fill('#rpNs', '10'); await p.locator('#rpNs').dispatchEvent('change'); await sleep(400);
    check('Durée du replay modifiable', (await st()).config.replay.normalSeconds === 10);
    await p.click('#bRpReset'); await sleep(400);
    check('Durées conseillées remises', (await st()).config.replay.normalSeconds === 8);

    // ---------- Verrou ----------
    await p.click('#bHome'); await sleep(300);
    await p.click('#bLock'); await sleep(300);
    const before = (await st()).match.home.score;
    await p.mouse.click(100, 400); await sleep(300);
    check('Écran verrouillé : les touches ne passent pas', (await st()).match.home.score === before && await p.isVisible('#lock'));
    await hold('#lockRing', 1200); await sleep(300);
    check('Maintenir le cadenas déverrouille', !(await p.isVisible('#lock')));

    // ---------- Coupure du PC ----------
    srv.kill('SIGKILL'); await sleep(2200);
    check('Bandeau « Connexion au PC perdue »', await p.isVisible('#offline'));
    await p.tap('#scH'); await sleep(300); await p.tap('#scH'); await sleep(300);
    srv = start(); await sleep(5000);
    s = await st();
    check('Points notés pendant la coupure envoyés au retour', s.match.home.score === before + 2, `${before} → ${s.match.home.score}`);
    check('Bandeau parti au retour', !(await p.isVisible('#offline')));

    // ---------- Sélection de clips, nouveau match ----------
    await p.click('nav [data-s=clips]'); await sleep(500);
    const nb = (await st()).clips.length;
    await hold('[data-clip] >> nth=0', 700); await sleep(200);
    check('Appui long sur un clip : sélection ouverte, clip coché', (await p.locator('.clip.sel').count()) === 1 && await p.isVisible('#selBar') && !(await p.isVisible('#sheet.on')), await p.textContent('#selN'));
    await p.locator('[data-clip]').nth(1).click(); await sleep(150);
    check('Toucher un autre clip le coche', /^2 clips sélectionnés/.test(await p.textContent('#selN')));
    await p.click('#selPick [data-pick=all]'); await sleep(150);
    check('« Tout » coche tout', (await p.locator('.clip.sel').count()) === nb, `${nb} clips`);
    await p.click('#selPick [data-pick=all]'); await p.locator('[data-clip]').nth(0).click(); await p.locator('[data-clip]').nth(1).click();
    p.once('dialog', (d) => d.accept()); await p.click('#selBar [data-do=del]'); await sleep(700);
    check('Suppression de 2 clips d’un coup', (await st()).clips.length === nb - 2 && !(await p.isVisible('#selBar')), `${nb} → ${(await st()).clips.length}`);
    await p.click('#bNewMatch'); await sleep(500);
    check('Bouton Nouveau match : ouvre le choix des équipes', await p.isVisible('#start.on'));
    const dlg = []; p.on('dialog', (d) => { dlg.push(d.message()); d.accept().catch(() => {}); });
    await p.click('#stGo'); await sleep(2000);
    check('Nouveau match : score à zéro, « Annuler » proposé', (await st()).match.home.score === 0 && (await p.textContent('#toastB')) === 'Annuler', dlg.join());
    await p.click('#toastB'); await sleep(500);
    check('Annuler rend l’ancien score', (await st()).match.home.score === before + 2);

    // ---------- Autres pages ----------
    for (const [url, name, vp] of [['/overlay', 'Habillage horizontal', { width: 1920, height: 1080 }], ['/overlay/vertical', 'Habillage vertical', { width: 1080, height: 1920 }], ['/replay', 'Page replay', { width: 1920, height: 1080 }], ['/pc', 'Page PC', { width: 1440, height: 1000 }], ['/calibrage', 'Calibrage', { width: 1440, height: 1000 }]]) {
      const pg = await b.newPage({ viewport: vp }); const e2 = [];
      pg.on('pageerror', (e) => e2.push(e.message));
      await pg.goto(base + url); await sleep(1500);
      check(`${name} sans erreur`, !e2.length, e2.join(' | '));
      if (url === '/overlay') check('Le @ apparaît dans l’habillage', (await pg.textContent('body')).includes('@nouveau'));
      await pg.close();
    }
    check('Aucune erreur JavaScript dans l’appli', !errs.length, errs.join(' | '));
  } catch (e) {
    check('Exception', false, e.stack);
  } finally {
    await b.close(); srv.kill(); mock.close();
    const ok = results.every(Boolean);
    console.log(ok ? `\nPARCOURS COMPLET OK (${results.length} vérifications)` : `\nÉCHEC (${results.filter((x) => !x).length}/${results.length})`);
    setTimeout(() => process.exit(ok ? 0 : 1), 300);
  }
})();
