// Gestes : ce que font vraiment les doigts pendant un match (deux pouces, double toucher, doigt qui traîne, coupure, deux appareils)
const fs = require('fs'), os = require('os'), path = require('path'), net = require('net'), { chromium } = require('playwright'), { createMock } = require('./mock-obs');
const results = [], check = (n, ok, d = '') => { results.push(!!ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };
const NEWS = String(require('../src/version').build), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 6000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await f()) return true; await sleep(60); } return false; };
(async () => {
  const dir = process.env.TABLO_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'zapp-gestes-')); Object.assign(process.env, { TABLO_PORT: '8905', TABLO_OBS_CONFIG: '/nulle' });
  const mock = createMock({ port: 4591, password: '', quiet: true }), st = mock.st; await require('../src/server').start();
  const B = 'http://localhost:8905', post = (o) => fetch(B + '/api/cmd', { method: 'POST', body: JSON.stringify(o) }).then((r) => r.json()), errs = [], b = await chromium.launch();
  let dead = false; const socks = new Set(), relay = net.createServer((x) => { if (dead) return x.destroy(); const y = net.connect(8905, '127.0.0.1'); for (const k of [x, y]) { socks.add(k); k.on('error', () => {}); } x.pipe(y); y.pipe(x); }).listen(8907), cut = (on) => { dead = on; if (on) { for (const k of socks) k.destroy(); socks.clear(); } }; // le Wi-Fi du téléphone
  const open = async (o, url = B) => { const c = await b.newContext(o), p = await c.newPage(); p.setDefaultTimeout(6000); p.on('pageerror', (e) => errs.push(e.message)); await p.addInitScript((v) => { localStorage.setItem('tablo-onb', '1'); localStorage.setItem('zapp-news', v); }, NEWS); await p.goto(url); await p.waitForSelector('#intro.gone', { state: 'attached', timeout: 15000 }); return p; };
  const S = (p) => p.evaluate(() => { const s = TABLO.state, m = s.match; return { h: m.home.score, a: m.away.score, per: m.period, run: m.clock.running, sec: m.clock.seconds, mode: m.overlay.mode, pb: s.playback.kind, people: s.people.length, teams: s.teams.length, ban: m.banner.until > TABLO.now(), sheet: document.getElementById('sheet').classList.contains('on'), start: document.getElementById('start').classList.contains('on'), toast: document.getElementById('toast').classList.contains('on') ? document.getElementById('toastT').textContent : '', bad: document.getElementById('toast').classList.contains('err') }; });
  const teams = [{ id: 't1', name: 'AS Saint-Martin', short: 'ASM', color: '#C8102E', logo: '' }, { id: 't2', name: 'Vendée Basket Club', short: 'VBC', color: '#0B6E4F', logo: '' }], match = async (sport) => { await post({ cmd: 'newMatch', sport, home: 't1', away: 't2' }); await sleep(350); };
  try {
    await post({ cmd: 'config', patch: { obs: { host: '127.0.0.1', port: 4591, password: '' }, moments: { enabled: false } } }); for (const team of teams) await post({ cmd: 'teamSave', team });
    await match('basket'); await sleep(600); for (const [i, s] of ['Plan large', 'Cam 2 — Banc', 'Cam 3 — Tableau'].entries()) await post({ cmd: 'cameraSet', i, src: 'scene:' + s });
    await post({ cmd: 'replaySetup' }); await post({ cmd: 'sponsorSave', sponsor: { name: 'Garage Morel', logo: '', main: false, active: true } }); for (const n of ['Ana', 'Lou', 'Sam']) await post({ cmd: 'interviewSave', name: n, role: 'Joueuse' });
    const p = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, 'http://localhost:8907'), c = await p.context().newCDPSession(p), T = (type, pts) => c.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
    const at = async (sel) => { const l = p.locator(sel).first(); await l.scrollIntoViewIfNeeded(); await sleep(200); const r = await l.boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
    const tap = async ([x, y]) => { await T('touchStart', [{ x, y, id: 1 }]); await sleep(30); await T('touchEnd', []); }, twice = async (pt, ms = 170) => { await tap(pt); await sleep(ms - 30); await tap(pt); };

    // ----- Le score -----
    let q = await at('#scH'); { const a = { x: q[0] - 30, y: q[1], id: 1 }, z = { x: q[0] + 30, y: q[1], id: 2 }; await T('touchStart', [a]); await sleep(60); await T('touchStart', [a, z]); await sleep(50); await T('touchEnd', [z]); await sleep(40); await T('touchEnd', []); await sleep(700); }
    let s = await S(p); check('Deux pouces sur le même panneau : deux points, aucune fenêtre', s.h === 2 && !s.sheet, `${s.h} points`);
    for (let i = 0; i < 8; i++) { await tap(q); await sleep(70); } await sleep(300); s = await S(p); check('Touchers très rapides : aucun point perdu', s.h === 10, String(s.h));
    await twice(await at('#stepsA [data-step="2"]')); await sleep(300); s = await S(p); check('« +2 » touché deux fois : quatre points', s.a === 4, String(s.a));
    await T('touchStart', [{ x: q[0], y: q[1], id: 1 }]); await sleep(680); await T('touchEnd', []); await sleep(500); await p.fill('#sheetBox input', '42'); const under = await S(p); await twice(await at('#sheetBox .primary')); await sleep(700); s = await S(p);
    check('« Valider » touché deux fois : rien ne part dessous', under.sheet && s.h === 42 && !s.sheet && !s.pb && !s.start && s.mode === 'bar' && s.per === 1 && !s.run, s.toast);

    // ----- Le chrono et les périodes -----
    await twice(await at('#bClock')); await sleep(400); check('Chrono touché deux fois : il est lancé', (await S(p)).run); await tap(await at('#bClock')); await sleep(400); check('Puis un toucher l’arrête', !(await S(p)).run);
    const set = async (t) => { await p.click('#bClockSet'); await p.fill('#cT', t); await p.click('#cOk'); await sleep(350); const r = await S(p); await p.evaluate(() => closeSheet()); await sleep(250); return r.sec; };
    const v = [await set('1234'), await set('12,34'), await set('4:05'), await set('45')]; check('Heure tapée sans « : », comme sur le pavé de l’iPhone', v.join() === '754,754,245,45', v.join(' · '));
    await post({ cmd: 'clockSet', seconds: 0 }); await sleep(500); await twice(await at('#bNextPer'), 130); await sleep(500); check('« Passer à » touché deux fois : une seule période', (await S(p)).per === 2, String((await S(p)).per));
    await match('foot'); const go = () => p.evaluate(() => { const r = document.getElementById('bClock').getBoundingClientRect(); return r.width > 40 && r.right <= innerWidth + 1; });
    await post({ cmd: 'clockSet', seconds: 2760 }); await sleep(400); const more = await go(); for (let i = 0; i < 2; i++) await post({ cmd: 'nextPeriod' }); await sleep(400); const pro = await go(), calme = await p.evaluate(() => !document.querySelector('#nextRow.on'));
    check('Foot : le chrono se relance dans le temps additionnel et en prolongation', more && pro && calme, `${more}, ${pro}, ${calme}`);
    const cles = () => p.evaluate(() => [...document.querySelectorAll('#stepsA button')].map((x) => { const r = x.getBoundingClientRect(), q = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return x.textContent + (q === x && r.width >= 32 && r.height >= 34 ? '' : ' caché'); }).join(' '));
    const pt = async (d) => { await tap(await at(`#stepsA [data-step="${d}"]`)); await sleep(350); return (await S(p)).a; }; const f = [await cles(), await pt(1), await pt(1), await pt(-1), await pt(-1), await pt(-1)];
    check('Foot : touches −1 et +1 sous le score, jamais sous zéro', f.join() === '−1 +1,1,2,1,0,0', f.join(' · '));
    await match('rugby'); const ru = await cles(); await match('basket'); const ba = [await cles(), await pt(3), await pt(-1), (await S(p)).toast];
    check('Touche −1 au basket et au rugby, avec Annuler', ru === '−1 +2 +3 +5' && ba.slice(0, 3).join() === '−1 +2 +3,3,2' && /−1 pour VBC/.test(ba[3]), [ru, ...ba].join(' · ')); await match('basket');

    // ----- L'antenne -----
    await sleep(1500); await twice(await at('#bReplay'), 300); await sleep(900); s = await S(p); check('REPLAY touché deux fois : le replay passe', s.pb === 'replay', s.toast);
    await p.evaluate(() => doClip()); await sleep(400); s = await S(p); check('« Clip » pendant un replay : le PC explique, sans message vert', s.bad && /replay/i.test(s.toast), s.toast); await post({ cmd: 'playbackStop' }); await until(async () => !(await S(p)).pb);
    await p.evaluate(() => showTab('itw')); await sleep(700); await p.evaluate(() => document.querySelector('#itwList [data-itwdel]').scrollIntoView({ block: 'center' })); await sleep(150); await twice(await at('#itwList [data-itwdel]')); await sleep(500); check('Croix touchée deux fois : une seule personne supprimée', (await S(p)).people === 2, String((await S(p)).people)); await p.evaluate(() => showTab('live')); await sleep(500);

    // ----- Coupure de Wi-Fi : rien n'est perdu, rien n'est annoncé à tort -----
    await p.evaluate(() => editTeam()); await sleep(400); await p.fill('#fName', 'Union Sportive'); cut(true); await until(() => p.evaluate(() => !TABLO.connected), 3000);
    await p.evaluate(() => [...document.querySelectorAll('#sheetBox .primary')].pop().click()); await sleep(300); s = await S(p); check('Équipe enregistrée pendant une coupure : la feuille reste ouverte, message rouge', s.sheet && s.bad && (await p.inputValue('#fName')) === 'Union Sportive', s.toast);
    await p.evaluate(() => { closeSheet(); }); await sleep(300); await p.evaluate(() => openStart()); await sleep(300); await p.evaluate(() => $('stGo').click()); await sleep(300); s = await S(p); check('« Commencer le match » pendant une coupure : on reste sur la page, message rouge', s.start && s.bad, s.toast);
    await p.evaluate(() => $('stCont').click()); await sleep(500); await tap(await at('#bClock')); await sleep(900); cut(false); await until(() => p.evaluate(() => TABLO.connected), 5000); await sleep(400); s = await S(p); const c0 = await p.evaluate(() => TABLO.clockSeconds(TABLO.state));
    check('Chrono lancé pendant une coupure : au retour, il est parti à l’heure du toucher', s.run && 600 - c0 > 1.2 && 600 - c0 < 8, `${(600 - c0).toFixed(1)} s écoulées`); await post({ cmd: 'clockStop' });

    // ----- Deux appareils -----
    const d = await open({ viewport: { width: 1440, height: 900 } }); await d.evaluate(() => openStart()); await sleep(300); let asked = ''; d.on('dialog', (x) => { asked = x.message(); x.dismiss(); });
    await match('hand'); await post({ cmd: 'score', side: 'home', value: 7 }); await sleep(300); await d.click('#stGo'); await sleep(400); check('Match lancé entre-temps sur l’autre appareil : la question est posée', /autre appareil/.test(asked) && (await S(d)).h === 7 && await d.isVisible('#stCont'), asked);
    await d.click('#stCont'); await sleep(500);

    // ----- Ordinateur -----
    await d.evaluate(() => editTeam()); await sleep(500); await d.fill('#fName', 'Un nom à sélectionner'); const r = await d.locator('#fName').boundingBox(); await d.mouse.move(r.x + r.width * 0.5, r.y + r.height / 2); await d.mouse.down(); await d.mouse.move(40, r.y + r.height / 2, { steps: 6 }); await d.mouse.up(); await sleep(300);
    check('Texte sélectionné, souris relâchée dehors : la feuille reste', (await S(d)).sheet); await d.evaluate(() => closeSheet()); await sleep(400);
    await d.route('**/api/cameras', async (x) => { await sleep(700); await x.continue(); }); await d.evaluate(() => { openCam(1); }); await sleep(200); await d.evaluate(() => editTeam()); await sleep(300); await d.fill('#fName', 'Saisie en cours'); await sleep(700); check('Liste des caméras en retard : elle ne remplace pas la feuille ouverte', await d.isVisible('#fName') && (await d.inputValue('#fName')) === 'Saisie en cours'); await d.evaluate(() => closeSheet());
    check('Aucune erreur dans les pages', !errs.length, errs[0] || '');
  } catch (e) { check('Exception', false, String(e.stack).slice(0, 700)); } finally { await b.close(); relay.close(); }
  const ko = results.filter((x) => !x).length; console.log(ko ? `\nÉCHEC (${ko}/${results.length})` : `\nGESTES OK (${results.length} vérifications)`); fs.rmSync(dir, { recursive: true, force: true }); process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
