// Pages du PC (poste, réglage de salle, certificat) et animations de l'appli : rien ne se coince, rien ne déborde
const fs = require('fs'), os = require('os'), path = require('path');
const { chromium, devices } = require('playwright');
const { createMock } = require('./mock-obs');
const results = [], check = (n, ok, d = '') => { results.push(!!ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };
const NEWS = String(require('../src/version').build); // nouveautés déjà vues
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 6000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await f()) return true; await sleep(80); } return false; };
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zml-pages-')), cfg = path.join(dir, 'obs.json');
  fs.writeFileSync(cfg, JSON.stringify({ server_enabled: true, server_port: 4571, auth_required: true, server_password: 'p' }));
  const mock = createMock({ port: 4571, password: 'p', quiet: true }); // le faux OBS
  Object.assign(process.env, { TABLO_DATA: path.join(dir, 'donnees'), TABLO_PORT: '8881', TABLO_OBS_CONFIG: cfg, TABLO_NO_BROWSER: '1' });
  require('../src/main.js'); await sleep(2300);
  const B = 'http://localhost:8881', post = (o) => fetch(B + '/api/cmd', { method: 'POST', body: JSON.stringify(o) }).then((r) => r.json());
  const b = await chromium.launch(), errs = [];
  const open = async (o, url) => { const c = await b.newContext(o), p = await c.newPage(); p.setDefaultTimeout(6000); p.on('pageerror', (e) => errs.push(url + ' : ' + e.message)); await p.addInitScript((v) => { localStorage.setItem('tablo-onb', '1'); localStorage.setItem('zapp-news', v); }, NEWS); await p.goto(B + url); return p; };
  try {
    for (const [id, short, color] of [['t1', 'ASM', '#C8102E'], ['t2', 'VBC', '#0B6E4F']]) await post({ cmd: 'teamSave', team: { id, name: 'Équipe ' + short, short, color, logo: '' } });
    await Promise.all([(async () => { // ---------- Poste PC ----------
      const p = await open({ viewport: { width: 1366, height: 768 } }, '/pc');
      const step = (i) => p.evaluate((i) => ({ done: $('steps').children[i].classList.contains('done'), txt: $('steps').children[i].textContent }), i);
      check('Poste PC : OBS au vert tout seul', await until(async () => (await step(0)).done));
      // un appui sur « Installer » marche même quand l'état change dix fois par seconde
      let on = true; const push = (async () => { while (on) { await post({ cmd: 'score', side: 'home', delta: 1 }); await sleep(60); } })();
      await p.locator('#steps [data-cmd=installOverlay]').click(); check('Bouton « Installer » : pris du premier coup, même en plein direct', await until(async () => (await step(1)).done)); on = false; await push;
      check('Progression : chaque segment suit son étape', await p.evaluate(() => [...document.querySelectorAll('.prog i')].map((e) => +e.classList.contains('ok')).join('')) === (await p.evaluate(() => [0, 1, 2, 3].map((i) => +$('steps').children[i].classList.contains('done')).join(''))));
      check('Aperçu : le terrain se voit derrière le score', await p.evaluate(() => getComputedStyle($('ifH')).colorScheme === 'light' && document.documentElement.scrollWidth <= innerWidth));
      await p.evaluate(() => dispatchEvent(new CustomEvent('tablo-error', { detail: 'Essai' }))); check('Une erreur s’affiche en bas', await p.isVisible('#toast.err'));
      await p.setViewportSize({ width: 900, height: 760 }); await sleep(300); check('Fenêtre réduite : l’aperçu suit', await p.evaluate(() => { const r = $('ifH').getBoundingClientRect(), s = $('stage').getBoundingClientRect(); return Math.abs(r.width - s.width) < 2 && document.documentElement.scrollWidth <= innerWidth; }));
      await p.context().setOffline(true); await p.evaluate(() => TABLO.onStatus && dispatchEvent(new Event('offline'))); await p.context().close();
    })(), (async () => { // ---------- Réglage d'une salle ----------
      const p = await open({ viewport: { width: 1366, height: 900 } }, '/calibrage'); await sleep(700);
      check('Réglage de salle : pas d’erreur à l’ouverture', !(await p.isVisible('#msg.on')) && await p.isVisible('#w1'));
      await p.setInputFiles('#wPhoto', require('./image-tableau').image); check('Photo du tableau affichée', await until(() => p.evaluate(() => !document.querySelector('#w1 .cadre').classList.contains('vide')))); await p.click('#wNext1'); await sleep(300);
      const c = await p.evaluate(() => { const r = document.getElementById('cvW2').getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height }; });
      for (const [x, y] of [[1530, 465], [283, 333], [277, 1085], [1583, 1150]]) { const Y = c.y + c.h * y / 1500; await p.evaluate((y) => scrollTo(0, y - 400), Y); await sleep(60); await p.mouse.click(c.x + c.w * x / 2000, Y - await p.evaluate(() => scrollY)); }
      await p.click('#wNext2'); await p.waitForSelector('#found .fd'); await p.fill('#wName', 'Gymnase d’essai'); await p.click('#wSave');
      check('4 coins, puis il lit 66, 73, 0:01 et la période 4', await until(async () => { const t = await p.innerText('#live4'); return ['66', '73', '0:01', '4'].every((x) => t.split('\n').includes(x)); }, 9000), (await p.innerText('#live4')).replace(/\n/g, ' '));
      await post({ cmd: 'config', patch: { ocr: { enabled: false, useTestImage: false } } }); await p.context().close();
    })(), (async () => { // ---------- Certificat ----------
      const p = await open({ ...devices['iPhone 14 Pro'] }, '/certificat'); await sleep(500);
      check('Certificat : l’étape à faire est en avant', await p.evaluate(() => document.querySelector('li.now').id === 's1' && document.documentElement.scrollWidth <= innerWidth));
      await p.evaluate(() => { document.getElementById('dl').addEventListener('click', (e) => e.preventDefault()); }); await p.click('#dl'); check('Puis la suivante', await p.evaluate(() => document.querySelector('li.now').id === 's2' && document.getElementById('s1').classList.contains('done'))); await p.context().close();
    })()]);
    // ---------- Animations de l'appli ----------
    await post({ cmd: 'newMatch', sport: 'basket', home: 't1', away: 't2' }); for (const [i, s] of ['Plan large', 'Cam 2 — Banc', 'Cam 3 — Tableau'].entries()) await post({ cmd: 'cameraSet', i, src: 'scene:' + s });
    await Promise.all([(async () => {
      const p = await open({ ...devices['iPhone 14 Pro'] }, '/'); await p.waitForSelector('#intro.gone', { state: 'attached', timeout: 8000 });
      await p.evaluate(() => { window.__large = 0; const f = () => { __large = Math.max(__large, document.documentElement.scrollWidth - innerWidth); requestAnimationFrame(f); }; f(); });
      for (const t of ['clips', 'itw', 'clips', 'live', 'pubs', 'set', 'live']) { await p.evaluate((t) => showTab(t), t); await sleep(240); }
      check('Changement de page : l’écran ne s’élargit jamais', (await p.evaluate(() => __large)) <= 0, String(await p.evaluate(() => __large)));
      check('Une plaque sous l’onglet ouvert, à chaque fois', await p.evaluate(async () => { for (const t of ['itw', 'pubs', 'clips', 'live']) { showTab(t); await new Promise((r) => setTimeout(r, 700)); const b = [...document.querySelectorAll('#nav > button.on')].find((x) => x.offsetParent).getBoundingClientRect(), n = $('nvi').getBoundingClientRect(); if (Math.abs(b.left + b.width / 2 - n.left - n.width / 2) > 3) return false; } return true; }));
      // la marge du bas de l'iPhone arrive après l'ouverture, sans que la fenêtre change de taille
      check('Marge du bas en retard : la plaque suit, puis glisse encore', await p.evaluate(async () => {
        const w = (ms) => new Promise((r) => setTimeout(r, ms)), e = () => { const a = $('nvi').getBoundingClientRect(), b = document.querySelector('nav > button.on svg').getBoundingClientRect(); return Math.abs((a.top + a.bottom) - (b.top + b.bottom)) / 2; }, d = document.documentElement.style;
        d.setProperty('--sb', '0px'); await w(700); const a = e(); d.setProperty('--sb', '34px'); await w(700); const b = e(); showTab('clips'); await w(60); const run = $('nvi').getAnimations().length; await w(700); const c = e(); d.removeProperty('--sb'); showTab('live'); await w(700); return a < 1.5 && b < 1.5 && c < 1.5 && run > 0;
      }));
      for (let i = 0; i < 6; i++) { await p.evaluate((i) => document.querySelector(`#s-live [data-cam="${i % 3}"]`).click(), i); await post({ cmd: 'score', side: 'away', delta: 1 }); await sleep(90); }
      check('Rafale de caméras et de points : tout se range', await until(() => p.evaluate(() => !document.querySelector('.vol, .old, .duel') && $('sA').textContent.trim() === '6'), 6000), await p.textContent('#sA'));
      await p.evaluate(() => { $('bNewMatch').click(); }); await sleep(900); p.on('dialog', (d) => d.accept()); await p.evaluate(() => $('stGo').click()); check('Face-à-face, puis la page du direct', await until(() => p.evaluate(() => !!document.querySelector('.duel')), 1500) && await until(() => p.evaluate(() => !document.querySelector('.duel') && !$('start').classList.contains('on') && document.body.dataset.tab === 'live'), 5000));
      await p.context().close();
    })(), (async () => {
      const p = await open({ viewport: { width: 393, height: 852 }, reducedMotion: 'reduce', hasTouch: true, isMobile: true }, '/'); await sleep(2500); const run = () => p.evaluate(() => document.getAnimations({ subtree: true }).filter((a) => a.playState === 'running' && a.effect.getTiming().iterations !== Infinity && a.effect.getTiming().duration > 50).length);
      let n = 0; for (const t of ['clips', 'itw', 'live']) { await p.evaluate((t) => showTab(t), t); await sleep(50); n += await run(); } check('« Réduire les animations » : plus rien ne bouge, tout s’affiche', n === 0 && await p.isVisible('#scH') && await p.isVisible('#bReplay'), String(n)); await p.context().close();
    })()]);
    // ---------- Le PC répond avant la fin du chargement (ordinateur chargé) : aucune page ne doit rester figée ----------
    const tot = []; const etat = await new Promise((r) => { const w = new (require('ws'))(B.replace('http', 'ws') + '/ws'); w.on('message', (m) => { if (JSON.parse(m).state) { w.close(); r(m.toString()); } }); });
    await Promise.all(['/overlay', '/overlay/replay', '/', '/pc', '/calibrage'].map(async (url) => {
      const c = await b.newContext({ viewport: { width: 1366, height: 768 } }), p = await c.newPage(), e = []; p.on('pageerror', (x) => e.push(x.message)); let avance = true;
      await p.addInitScript(() => localStorage.setItem('tablo-onb', '1'));
      // habillage : son dernier fichier traîne pour de vrai ; autres pages : le message arrive juste après client.js
      if (url.startsWith('/overlay')) await p.route('**/js/wipe.js', async (r) => { await sleep(700); avance = await p.evaluate(() => !!TABLO.state && TABLO.connected); await r.continue(); });
      else await p.addInitScript((t) => { const N = window.WebSocket; window.WebSocket = class extends N { constructor(...a) { super(...a); queueMicrotask(() => this.onmessage && this.onmessage({ data: t })); } }; }, etat);
      await p.goto(B + url); await sleep(500);
      if (url === '/overlay') { await post({ cmd: 'score', side: 'home', value: 57 }); if (!await until(async () => (await p.evaluate(() => document.body.innerText)).includes('57'), 3000)) e.push('le score ne suit plus'); }
      if (!avance) e.push('le PC n’a pas répondu en avance'); if (e.length) tot.push(url + ' ' + [...new Set(e)].join(', ')); await c.close();
    }));
    check('Le PC répond avant la fin du chargement : aucune page figée', !tot.length, tot.join(' / '));
    check('Aucune erreur dans les pages', !errs.length, errs.join(' / '));
  } catch (e) { console.log(e.message.split('\n').slice(0, 6).join('\n')); results.push(false); }
  await b.close(); console.log(results.every(Boolean) ? `\nPAGES DU PC ET ANIMATIONS OK (${results.length} vérifications)` : '\nKO'); process.exit(results.every(Boolean) ? 0 : 1);
})();
