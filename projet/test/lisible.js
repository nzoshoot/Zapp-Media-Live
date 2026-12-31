'use strict';
// Tout le monde peut lire et toucher l'appli : contraste, noms lus à voix haute, zoom, taille des touches (règles WCAG 2.2 A et AA).
// Chaque écran et chaque feuille passe au contrôle d'axe-core, sur téléphone et sur ordinateur. Sur un dégradé ou une photo, axe ne sait pas trancher : on mesure les pixels. SHOTS=<dossier> garde les images.
const fs = require('fs'), os = require('os'), path = require('path'), { spawn } = require('child_process'), WS = require('ws'), jpeg = require('jpeg-js'), { chromium, devices } = require('playwright');
const { createMock } = require('./mock-obs'), RACINE = path.join(__dirname, '..'), AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const results = [], check = (n, ok, d = '') => { results.push(!!ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (f, ms = 9000) => { for (const e = Date.now() + ms; Date.now() < e; await sleep(50)) if (await f()) return true; return false; };
const IP = (Object.values(os.networkInterfaces()).flat().find((a) => a.family === 'IPv4' && !a.internal) || {}).address, PORT = 8957, B = `http://localhost:${PORT}`;
const defauts = new Map(), vus = [];
const note = (m, k, ou) => { if (!m.has(k)) m.set(k, new Set()); m.get(k).add(ou); };
// Rien ne se mesure pendant un fondu : on attend trois images de suite sans mouvement (les animations sans fin ne comptent pas)
const pose = (p) => p.evaluate(async () => { for (let calme = 0, fin = performance.now() + 2500; calme < 3 && performance.now() < fin;) { await new Promise(requestAnimationFrame); calme = document.getAnimations().some((a) => a.playState === 'running' && a.effect.getComputedTiming().endTime !== Infinity) ? 0 : calme + 1; } });
async function regarde(p, ou) {
  await pose(p);
  if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, ou.replace(/[^\p{L}\d]+/gu, '-') + '.png') });
  const r = await p.evaluate(async () => { const x = await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'], resultTypes: ['violations'] }); return x.violations.flatMap((y) => y.nodes.map((n) => [`${y.id} ${n.target.join(' ')}`, (n.any[0] || n.none[0] || n.all[0] || {}).message || ''])); });
  vus.push(ou); for (const [k, d] of r) note(defauts, `${k}${d ? ' · ' + d.slice(0, 150) : ''}`, ou); await contraste(p, ou); for (const k of await p.evaluate(chevauche)) note(defauts, k, ou);
}
// Deux textes de la même touche ne se recouvrent jamais (le corps des lettres, sans l'interligne)
const chevauche = () => {
  const parts = new Map(), w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) { const e = n.parentElement, b = n.data.trim() && e.closest('button,a,label,li,.row,.item'); if (!b || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue; const g = document.createRange(); g.selectNodeContents(n); for (const r of g.getClientRects()) if (r.width > 3 && r.height > 5) { if (!parts.has(b)) parts.set(b, []); parts.get(b).push({ e, t: n.data.trim(), g: r.left + 1, d: r.right - 1, h: r.top + r.height * 0.28, b: r.bottom - r.height * 0.28 }); } }
  const l = new Set(); for (const [b, v] of parts) v.forEach((x, i) => v.slice(i + 1).forEach((y) => { if (x.e !== y.e && x.g < y.d && y.g < x.d && x.h < y.b && y.h < x.b) l.add(`« ${x.t} » recouvre « ${y.t} » dans ${b.id ? '#' + b.id : b.tagName.toLowerCase() + '.' + b.className}`); })); return [...l];
};
// Le vrai contraste, à l'image : chaque texte visible contre ce qu'il y a derrière lui, une fois l'écriture effacée
const lin = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
async function contraste(p, ou) {
  const textes = await p.evaluate(() => {
    const dessus = document.createElement('style'); dessus.textContent = '*{pointer-events:auto!important}*::before,*::after{pointer-events:none!important}'; document.head.append(dessus);
    const l = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) {
      if (!n.data.trim()) continue; const e = n.parentElement, c = getComputedStyle(e); if (c.visibility !== 'visible' || e.closest('script,style,option,:disabled,[aria-disabled=true]')) continue;
      let a = 1; for (let x = e; x; x = x.parentElement) a *= Number(getComputedStyle(x).opacity); if (a < 0.1) continue; const g = document.createRange(); g.selectNodeContents(n);
      for (const r of g.getClientRects()) {
        if (r.width < 3 || r.height < 5) continue; const x = r.left + r.width / 2; if (![r.top + 1, r.top + r.height / 2, r.bottom - 1].every((y) => { const d = document.elementFromPoint(x, y); return d && (d === e || e.contains(d)); })) continue; // caché, même en partie, par autre chose
        const m = c.color.match(/[\d.]+/g).map(Number); l.push({ t: n.data.trim().slice(0, 24), q: e.id ? '#' + e.id : (e.parentElement.id ? '#' + e.parentElement.id + ' > ' : '') + e.tagName.toLowerCase() + (e.className && e.className.split ? '.' + e.className.split(' ').join('.') : ''), x: r.left, y: r.top, w: r.width, h: r.height, c: m.slice(0, 3), a: a * (m[3] === undefined ? 1 : m[3]), px: parseFloat(c.fontSize), gras: Number(c.fontWeight) >= 700 });
      }
    }
    const s = document.createElement('style'); s.id = 'efface'; s.textContent = '*,*::before,*::after{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important;transition:none!important}'; document.head.append(s); dessus.remove(); return l;
  });
  const img = jpeg.decode(await p.screenshot({ type: 'jpeg', quality: 100 }), { useTArray: true }); await p.evaluate(() => document.getElementById('efface').remove());
  for (const t of textes) {
    const v = []; for (let y = Math.max(0, Math.round(t.y)); y < Math.min(img.height, t.y + t.h); y += 2) for (let x = Math.max(0, Math.round(t.x)); x < Math.min(img.width, t.x + t.w); x += 2) { const i = 4 * (y * img.width + x), f = [0, 1, 2].map((k) => img.data[i + k]), a = lum(...f), b = lum(...t.c.map((k, j) => k * t.a + f[j] * (1 - t.a))); v.push((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)); }
    if (!v.length) continue; v.sort((a, b) => a - b); const c = v[Math.floor(v.length * 0.1)], faut = t.px >= 24 || (t.gras && t.px >= 18.6) ? 3 : 4.5; if (c < faut - 0.05) note(defauts, `pixels ${t.q} « ${t.t} » · ${c.toFixed(2)} au lieu de ${faut} (${t.px}px${t.gras ? ' gras' : ''})`, ou);
  }
}
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zapp-lis-')), data = path.join(dir, 'donnees'), cfg = path.join(dir, 'obs.json'), T = Date.now(); fs.mkdirSync(path.join(data, 'clips'), { recursive: true });
  fs.writeFileSync(cfg, JSON.stringify({ server_enabled: true, server_port: 4598, auth_required: true, server_password: 'p' })); createMock({ port: 4598, password: 'p', quiet: true });
  fs.copyFileSync(path.join(RACINE, 'public', 'icon-512.png'), path.join(data, 'clips', 'a.png')); fs.writeFileSync(path.join(data, 'clips', 'a.mp4'), 'x');
  const clip = (id, plus) => ({ id, at: T - 60000, label: 'PANIER', type: 'video', file: 'a.mp4', thumb: 'a.png', status: 'prêt', score: '12-9', seconds: 8, size: 4e6, ...plus });
  fs.writeFileSync(path.join(data, 'clips.json'), JSON.stringify([clip('c1'), clip('c2', { auto: true }), clip('c3', { status: 'erreur', error: 'Fabrication trop longue' }), clip('c4', { type: 'image', label: 'SCORE FINAL' })]));
  const srv = spawn(process.execPath, ['-r', path.join(__dirname, 'voisin.js'), path.join(RACINE, 'src', 'main.js')], { env: { ...process.env, TABLO_DATA: data, TABLO_PORT: String(PORT), TABLO_OBS_CONFIG: cfg, TABLO_NO_BROWSER: '1' }, stdio: 'ignore' }); process.on('exit', () => srv.kill());
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(1));
  await until(() => fetch(B + '/api/info').then((r) => r.ok, () => false)); let S = null; const ws = new WS(`ws://localhost:${PORT}/ws`); ws.on('message', (m) => { const x = JSON.parse(m); if (x.state) S = x.state; });
  const cmd = (b) => fetch(B + '/api/cmd', { method: 'POST', body: JSON.stringify(b) }).then((r) => r.json()); await until(() => S && S.obs.connected);
  await cmd({ cmd: 'teamSave', team: { name: 'AS Saint-Martin', short: 'ASM', color: '#2E7BFF' } }); await cmd({ cmd: 'teamSave', team: { name: 'Vendée Basket Club', short: 'VBC', color: '#FFD43B' } }); await cmd({ cmd: 'sponsorSave', sponsor: { name: 'Garage Morel' } });
  await fetch(`${B}/api/ad/upload?ext=png&name=Boulangerie`, { method: 'POST', body: fs.readFileSync(path.join(RACINE, 'public', 'icon-512.png')) }); await until(() => S.teams.length === 2 && S.ads.length === 1); await cmd({ cmd: 'interviewSave', name: 'Inès Morel', role: 'Coach' });
  const [h, a] = S.teams; await cmd({ cmd: 'newMatch', sport: 'basket', home: h.id, away: a.id }); await cmd({ cmd: 'score', side: 'home', delta: 3 }); await cmd({ cmd: 'foul', side: 'home', value: 2 }); await cmd({ cmd: 'foul', side: 'away', value: 4 });
  const b = await chromium.launch({ env: { ...process.env, no_proxy: '*', NO_PROXY: '*' } }), fautes = [], news = String(require('../src/version').build);
  const ouvre = async (o, url, neuf) => { const c = await b.newContext({ reducedMotion: 'reduce', ...o }), p = await c.newPage(); p.on('pageerror', (e) => fautes.push(e.message)); if (/hors-ligne/.test(url)) await p.route('**/api/info', (r) => r.abort()); if (!neuf) await p.addInitScript((v) => { localStorage.setItem('tablo-onb', '1'); localStorage.setItem('zapp-news', v); }, news); await p.goto(url); await p.evaluate(AXE); await sleep(900); return p; };
  const TEL = { ...devices['iPhone 13'], deviceScaleFactor: 1 }, ORDI = { viewport: { width: 1440, height: 900 } };
  const FEUILLES = {
    'corriger le score': () => correctScore('home'), 'corriger les fautes': () => correctFouls('away'), chrono: () => $('bClockSet').onclick(), 'choisir une caméra': () => openCam(0), 'mi-temps': () => openHalf(), période: () => $('bPer').onclick(), 'pubs à l’antenne': () => $('bAds').onclick(), direct: () => openLive(), 'avant-match': () => openPre(), écrans: () => $('bFull').onclick(),
    installation: () => openStatus(), équipe: () => editTeam({}), partenaire: () => editSponsor({}), 'modifier une pub': () => $('adList').querySelector('button').click(), 'ajouter un téléphone': () => $('bAjout').onclick(), couleurs: () => openCouleurs('home'), 'choisir une équipe': () => pickTeam('home'), salle: () => $('stP').onclick(), raccourcis: () => $('bKeys').onclick(), nouveautés: () => openNews(), clip: () => openClip(S.clips.find((c) => c.id === 'c1')), 'clip raté': () => openClip(S.clips.find((c) => c.id === 'c3')),
  };
  const appli = async (o, nom) => {
    const p = await ouvre(o, B + '/'); await p.waitForSelector('#intro.gone', { state: 'attached', timeout: 9000 }); await sleep(300); await regarde(p, `${nom} : direct`);
    for (const t of ['clips', 'itw', 'pubs', 'set']) { await p.evaluate((x) => showTab(x), t); await sleep(250); await regarde(p, `${nom} : ${t}`); }
    await p.evaluate(() => { showTab('clips'); setSelecting(true); sel.add('c1'); paintSel(); }); await sleep(250); await regarde(p, `${nom} : clips choisis`); await p.evaluate(() => { setSelecting(false); showTab('live'); });
    for (const [k, f] of Object.entries(FEUILLES)) { if (k === 'raccourcis' && nom !== 'ordinateur') continue; try { await p.evaluate(f); await p.waitForSelector('#sheet.on', { timeout: 2000 }); } catch (e) { check(`${nom} : ${k} s’ouvre`, false, e.message.split('\n')[0]); continue; } await sleep(250); await regarde(p, `${nom} : feuille ${k}`); await p.evaluate(() => closeSheet()); await sleep(120); }
    await p.evaluate(() => toast('Score annulé', { action: { label: 'Rétablir', fn: () => {} } })); await sleep(200); await regarde(p, `${nom} : message`);
    await p.evaluate(() => openStart()); await sleep(300); await regarde(p, `${nom} : nouveau match`);
    // la question des fautes lues sur le tableau : sans caméra ici, c'est l'écran qui joue
    await p.evaluate(() => { $('start').classList.remove('on'); const dessine = renderLive; renderLive = () => { S.config.ocr.enabled = true; S.ocr = { status: 'actif', last: { home: '66', away: '73', clock: '3:33', period: '1' }, fautes: { home: 1, away: 4 } }; dessine(); }; renderLive(); }); await sleep(250);
    check(`${nom} : la question des fautes est à l’écran`, await p.evaluate(() => !!$('bFOui').offsetParent && !$('bAuto').offsetParent)); await regarde(p, `${nom} : question des fautes`); return p;
  };
  const presentation = async () => { const p = await ouvre(TEL, B + '/', true); await p.waitForSelector('#onb.on', { timeout: 9000 }); await sleep(300); for (let i = 1; i < 4; i++) { await regarde(p, `téléphone : présentation ${i}`); if (i < 3) { await p.click('#onbNext'); await sleep(300); } } };
  const pagesPC = async () => { const [pc, cal, cert, hors] = await Promise.all([ouvre(ORDI, B + '/pc'), ouvre(ORDI, B + '/calibrage'), ouvre(TEL, B + '/certificat'), ouvre(TEL, B + '/hors-ligne.html')]); await regarde(pc, 'PC'); await regarde(cal, 'calibrage'); await cal.evaluate(() => { const zone = (i) => ({ x: 0.1 + 0.3 * (i % 3), y: i < 3 ? 0.2 : 0.7, w: 0.1, h: 0.2 }), etats = { home: { text: '66', ok: true }, away: { text: '7?', doute: true }, clock: { text: '333', ok: true, attente: true }, period: { text: '' }, homeFouls: { text: '4', refus: '4', vrai: '7' }, awayFouls: { text: '', eteint: true } }; W.corners = [[0, 0], [1, 0], [1, 1], [0, 1]]; Object.keys(etats).forEach((r, i) => { W.cad[r] = { zone: zone(i), ...etats[r] }; }); wStep(3); nomme(); dessine3(); }); await sleep(250); await regarde(cal, 'calibrage : les cadres'); // chaque état d'une case, puis des cases encore vides
    await cal.evaluate(() => { delete W.cad.away; delete W.cad.homeFouls; W.sel = 'away'; W.arme = true; dessine3(); }); await regarde(cal, 'calibrage : un nombre à placer'); await regarde(cert, 'certificat'); await regarde(hors, 'hors ligne'); return pc; };
  const [tel, , , , pc] = await Promise.all([appli(TEL, 'téléphone'), appli(ORDI, 'ordinateur'), appli({ ...devices['iPhone SE'], deviceScaleFactor: 1 }, 'petit iPhone'), presentation(), pagesPC()]);
  // un inconnu attend : sa page, la carte sur le PC, le message sur le téléphone, puis le refus
  await tel.reload(); await tel.waitForSelector('#intro.gone', { state: 'attached', timeout: 9000 }); await tel.evaluate(AXE); const la = await ouvre(TEL, `http://${IP}:${PORT}/`); await pc.waitForSelector('#demandes button'); await tel.waitForSelector('#demande.on', { timeout: 5000 }).catch(() => {}); await sleep(400);
  await regarde(la, 'attente'); await regarde(pc, 'PC : demande'); await regarde(tel, 'téléphone : demande'); await cmd({ cmd: 'accesNon', id: S.acces.demandes[0].id }); await sleep(700); await regarde(la, 'refus');
  // le doigt : agrandir est permis partout, mais jamais par accident sur les touches du match
  const zoom = {}; for (const f of fs.readdirSync(path.join(RACINE, 'public')).filter((x) => /\.html$/.test(x) && !/overlay|replay/.test(x))) zoom[f] = (/name="viewport" content="([^"]*)"/.exec(fs.readFileSync(path.join(RACINE, 'public', f), 'utf8')) || [])[1] || '';
  check('Aucune page n’interdit d’agrandir', Object.values(zoom).every((v) => !/maximum-scale|user-scalable/.test(v)), Object.entries(zoom).filter(([, v]) => /maximum-scale|user-scalable/.test(v)).map(([f]) => f).join());
  const doigt = await tel.evaluate(() => ['#scH', '#stepsH button', '#bClock', '#bClip', '#bReplay'].map((q) => [q, document.querySelector(q) && getComputedStyle(document.querySelector(q)).touchAction])); check('Deux pouces sur les touches du match n’agrandissent pas la page', doigt.every(([, v]) => v === 'none' || v === 'pan-x pan-y' || v === 'pan-y'), JSON.stringify(doigt));
  check(`${vus.length} écrans contrôlés, aucun défaut`, !defauts.size, `${defauts.size} défaut(s)`); for (const [k, ou] of defauts) console.log(`    ${k}\n        ${[...ou].slice(0, 6).join(' | ')}${ou.size > 6 ? ` … (${ou.size})` : ''}`);
  check('Aucune erreur dans les pages', !fautes.length, [...new Set(fautes)].join(' / ').slice(0, 300)); await b.close();
  const ko = results.filter((x) => !x).length; console.log(ko ? `LISIBLE KO (${ko})` : `LISIBLE OK (${results.length} vérifications)`); process.exit(ko ? 1 : 0);
})().catch((e) => { console.error('✗ essai interrompu : ' + e.stack); process.exit(1); });
