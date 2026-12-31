// L'écran du direct sur les vrais téléphones : lancé depuis l'écran d'accueil (avec l'encoche) ou dans Safari, debout et couché.
// Quoi qu'il s'ajoute (scènes OBS ouvertes, ligne du tableau lu, question sur les fautes, plaques « Fautes »), tout reste visible au-dessus de REPLAY. Et le score, qu'on touche sans regarder, prend toute la place qui reste.
const { salle, sleep, VIDE } = require('./salle'), path = require('path'), { chromium } = require('playwright');
const results = [], check = (n, ok, d = '') => { results.push(!!ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };
// nom, largeur, hauteur, puis ce que prennent l'encoche (haut), la barre du bas et les côtés
const FORMATS = [['iPhone 17 Pro', 402, 874, 62, 34], ['iPhone 15', 393, 852, 59, 34], ['iPhone 13', 390, 844, 47, 34], ['iPhone 13 mini', 375, 812, 50, 34], ['iPhone 11', 414, 896, 48, 34], ['iPhone 15 Plus', 430, 932, 59, 34], ['iPhone 17 Pro Max', 440, 956, 62, 34], ['iPhone SE', 375, 667, 20, 0], ['iPhone 8 Plus', 414, 736, 20, 0], ['Android', 412, 915, 24, 24], ['petit Android', 360, 780, 24, 24],
  ['iPhone 17 Pro, Safari', 402, 681, 0, 0], ['iPhone 13, Safari', 390, 664, 0, 0], ['mini, Safari', 375, 629, 0, 0], ['iPhone SE, Safari', 375, 548, 0, 0], ['Android, Chrome', 360, 640, 0, 0], ['le plus petit', 320, 568, 20, 0],
  ['iPhone 17 Pro couché', 874, 402, 0, 21, 62], ['iPhone 13 couché', 844, 390, 0, 21, 47], ['iPhone 13 couché, Safari', 750, 342, 0, 21, 0], ['iPhone 13 mini couché', 812, 375, 0, 21, 50], ['iPhone SE couché', 667, 375, 0, 0, 0], ['petit Android couché', 780, 360, 0, 0, 24], ['tablette', 820, 1180, 24, 20], ['petite tablette', 744, 1133, 24, 20], ['tablette 9,7', 768, 1024, 20, 0]];
(async () => {
  const s = await salle(8915, 4547), { cmd, montre, attend } = s, b = await chromium.launch(), errs = [], VUES = process.env.VUES; // VUES=dossier : garde une image de chaque cas
  const c = await b.newContext({ reducedMotion: 'reduce', viewport: { width: 402, height: 874 }, hasTouch: true, isMobile: true }), p = await c.newPage(), cdp = await c.newCDPSession(p); p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript((k) => { localStorage.setItem('tablo-onb', '1'); localStorage.setItem('zapp-news', k); localStorage.setItem('tablo-taps', '9'); }, String(require('../src/version').build));
  montre({ ...VIDE }); await cmd('newMatch', { sport: 'basket' }); // le match d'abord : sinon le téléphone s'ouvre sur « Nouveau match »
  await p.goto(s.base + '/'); await p.waitForSelector('#intro.gone', { state: 'attached' });

  const regarde = async (quoi) => { const mal = []; for (const [nom, width, height, top, bottom, cote = 0] of FORMATS) {
    await p.setViewportSize({ width, height }); await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top, topMax: top, bottom, bottomMax: bottom, left: cote, leftMax: cote, right: cote, rightMax: cote } }); await sleep(130);
    const m = await p.evaluate(() => { const out = [], $ = (q) => document.querySelector(q), R = (e) => e.getBoundingClientRect(), vu = (e) => e && e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden', bas = Math.min(R($('.mid')).top, R($('nav')).top), dessus = (e) => { const r = R(e), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!t && (t === e || e.contains(t)); };
      if (document.documentElement.scrollWidth > innerWidth) out.push('déborde en largeur');
      for (const [q, n] of [['#clockRow', 'chrono'], ['#autoBar', 'ligne du tableau'], ['.mon .itwlive.on', 'ligne interview ou mi-temps']]) if (vu($(q)) && R($(q)).bottom > bas + 1) out.push(`${n} caché de ${Math.round(R($(q)).bottom - bas)} px`);
      for (const q of ['#bFNon', '#bFOui', '#bAuto', '#bPer', '.mon [data-itwoff]', '.mon [data-mth]', '#scenes .scene.on', '.cam', '#bHelpObs']) if (vu($(q)) && !dessus($(q))) out.push(`${q} ne se touche pas`);
      for (const k of ['#pH', '#pA']) if (vu($(k + ' .steps')) && R($(k + ' .steps')).bottom > R($(k)).bottom - 3) out.push('touches de points coupées');
      const obs = $('#scenes .empty'); if (vu(obs) && (R(obs).bottom > R($('.board')).top || R(obs).top < R($('header')).bottom) && innerWidth < innerHeight) out.push('« OBS pas encore connecté » touche le reste');
      const it = $('.mon .itwlive.on'); if (vu(it)) for (const x of it.querySelectorAll('.tx, .tx > *, button, .rien')) if (vu(x) && (R(x).top < R(it).top - 1 || R(x).bottom > R(it).bottom + 1)) out.push(`${x.className || x.tagName} sort de la ligne interview ou mi-temps`);
      const tx = $('#autoTx'); if (vu(tx)) for (const x of [...$('#autoBar').children].filter(vu)) if (R(x).top < R($('#autoBar')).top || R(x).bottom > R($('#autoBar')).bottom || R(x).right > R($('#autoBar')).right) out.push(`${x.id} sort de la ligne`);
      for (const q of ['#bNextPer', '#bEnd', '#bPer', '#bAuto', '#bFNon', '#bFOui']) if (vu($(q)) && $(q).scrollWidth > $(q).clientWidth + 1) out.push(`${q} coupé`);
      const encre = (e) => { const g = document.createRange(); g.selectNodeContents(e); const k = g.getBoundingClientRect(), px = parseFloat(getComputedStyle(e).fontSize), m = k.top + k.height / 2; return { l: k.left, r: k.right, t: m - px * 0.36, b: m + px * 0.36 }; }, croise = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b; // le corps des lettres
      for (const k of [...document.querySelectorAll('#s-live .cam')].filter(vu)) if (vu(k.querySelector('b')) && croise(encre(k.querySelector('em')), encre(k.querySelector('b')))) out.push(`${k.querySelector('em').textContent} touche ${k.querySelector('b').textContent}`);
      const cases = ['#clockD', '#bPer', '#bClock', '#bNextPer'].map($).filter(vu).map((e) => { const r = e.matches('#bPer') ? encre(e) : R(e); return { n: e.id, l: r.left ?? r.l, r: r.right ?? r.r, t: r.top ?? r.t, b: r.bottom ?? r.b }; }); cases.forEach((x, i) => cases.slice(i + 1).forEach((y) => { if (croise(x, y)) out.push(`${x.n} touche ${y.n}`); }));
      for (const [k, q] of [['score domicile', '#scH'], ['score extérieur', '#scA']]) { const z = R($(q)), t = $(q + ' b'), px = parseFloat(getComputedStyle(t).fontSize) * 0.05, d = encre(t); if (d.t + px < z.top - 1 || d.b + px > z.bottom + 1 || d.l < z.left || d.r > z.right) out.push(`${k} coupé`); const a = $(q + ' em'); if (vu(a) && a.textContent && croise(encre(a), { ...d, t: d.t + px, b: d.b + px })) out.push(`AUTO touche le ${k}`); }
      const pq = $('#bPer'), go = $('#bClock'), petit = $('#clockSrc'); if (vu(pq) && pq.classList.contains('late')) { if (vu(go) && R(go).left - R(pq).right < 5) out.push('le bouton bleu colle à « lecture »'); if (vu(petit) && petit.textContent && R(pq).left - encre(petit).r < 5) out.push('le bouton bleu colle au chrono'); const b = $('#clkP'), y = R(b).top + 1, x = R(pq).left + R(pq).width / 2; if (vu(b)) { b.style.pointerEvents = 'auto'; if (document.elementFromPoint(x, y) === b) out.push('la barre du chrono passe sur le bouton bleu'); b.style.pointerEvents = ''; } }
      const bout = [...document.querySelectorAll('.tabl > *')].filter(vu).pop(), vide = bas - R(bout).bottom; if (vide > 15 && R($('.board')).height < 376) out.push(`${Math.round(vide)} px de vide sous le score`); // le score prend toute la place qui reste
      if (document.scrollingElement.scrollHeight > innerHeight) out.push(`défile de ${document.scrollingElement.scrollHeight - innerHeight}`);
      const e = R($('.screen')); if (e.height < (innerWidth > innerHeight ? 55 : 89)) out.push(`image de ${Math.round(e.height)} px`); if (Math.abs(e.width / e.height - 16 / 9) > 0.09) out.push(`image déformée ${Math.round(e.width)}x${Math.round(e.height)}`);
      return { out, ecran: Math.round(e.height), d: document.scrollingElement.scrollHeight - innerHeight }; });
    if (process.env.VOIR) console.log(`   ${quoi} · ${nom} : image ${m.ecran}, défile ${m.d} ${m.out.join(', ')}`); if (m.out.length) mal.push(`${nom} : ${m.out.join(', ')}`); if (VUES) await p.screenshot({ path: path.join(VUES, `${quoi} ${nom}.png`.replace(/[ ,«»]+/g, '-')) });
  } check(quoi, !mal.length, mal.join(' · ')); };
  const scenes = async (ouvertes) => { await cmd('scene', { name: ouvertes ? 'Mi-temps' : 'Plan large' }); await p.waitForFunction((o) => document.getElementById('scenes').classList.contains('open') === o, ouvertes); };
  const deux = async (quoi) => { await scenes(false); await regarde(quoi); await scenes(true); await regarde(quoi + ', scènes ouvertes'); };

  await regarde('Basket, aucune caméra choisie'); for (const [i, n] of ['Plan large', 'Cam 2 — Banc', 'Cam 3 — Tableau'].entries()) await cmd('cameraSet', { i, src: 'scene:' + n });
  await deux('Basket'); await cmd('newMatch', { sport: 'hand' }); await deux('Hand');
  // la lecture du tableau ajoute une ligne, puis sa question
  await cmd('config', { patch: { ocr: { source: 'Cam Tableau', fps: 4 } } }); await s.regle('t'); await cmd('config', { patch: { ocr: { profileId: 't', enabled: true } } }); await cmd('newMatch', { sport: 'hand', profileId: 't' });
  await p.waitForFunction(() => /10:00/.test(document.getElementById('autoTx').innerText)); await deux('Hand, tableau lu');
  await cmd('newMatch', { sport: 'basket', profileId: 't' }); montre({ home: '66', away: '73', clock: '3:33', homeFouls: '1', awayFouls: '4' }); await attend(() => s.S.ocr.fautes, 25000); await p.waitForFunction(() => document.getElementById('bFOui').offsetParent); await deux('Basket, question sur les fautes');
  await cmd('foulsZone', { ok: true }); montre({ home: '104', away: '102', clock: '10:00' }); await p.waitForFunction(() => /104.*102.*10:00.*\n.*Fautes/.test(document.getElementById('autoTx').innerText)); await deux('Basket, tableau et fautes lus');
  // l'interview et la mi-temps ajoutent leur ligne sous l'image, en plus de celle du tableau
  await cmd('interviewShow', { name: 'Camille Martin', role: 'Capitaine' }); await p.waitForSelector('.mon .itwlive.on:not(.av)'); await deux('Basket, interview à l’antenne'); await cmd('interviewHide');
  await cmd('overlay', { mode: 'full', label: 'MI-TEMPS' }); await p.waitForSelector('.mon .itwlive.mt.on'); await deux('Basket, mi-temps'); await cmd('overlay', { mode: 'bar' });
  montre({ clock: '0:45' }); await p.waitForFunction(() => document.getElementById('bPer').classList.contains('late') && /0:45/.test(document.getElementById('clockD').innerText), null, { timeout: 15000 }); await deux('Basket, dernière minute');
  montre({ clock: '0:00' }); await p.waitForFunction(() => document.getElementById('nextRow').classList.contains('on'), null, { timeout: 15000 }); await deux('Basket, fin de quart-temps');

  await s.mock.close(); await p.waitForFunction(() => !TABLO.state.obs.connected && document.querySelector('#scenes .empty'), null, { timeout: 15000 }); await regarde('Basket, OBS éteint');

  check('Aucune erreur dans la page', !errs.length, errs.join(' · '));
  const ok = results.every(Boolean); console.log(ok ? `\nTÉLÉPHONES OK (${results.length} vérifications, ${FORMATS.length} formats)` : '\nTÉLÉPHONES KO'); await b.close(); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
