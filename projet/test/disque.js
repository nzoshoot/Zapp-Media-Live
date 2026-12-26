'use strict';
// Le disque du PC ne se remplit jamais au point d'arrêter l'enregistrement : envois refusés à temps, alerte avant même le direct.
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), WS = require('ws'), { chromium } = require('playwright');
const { createMock } = require('./mock-obs');
const results = [], check = (n, ok, d = '') => { results.push(!!ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (f, ms = 6000) => { for (const e = Date.now() + ms; Date.now() < e; await sleep(40)) if (await f()) return true; return false; };
(async () => {
  const dir = process.env.TABLO_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'zapp-disque-')), PUBS = path.join(dir, 'pubs');
  Object.assign(process.env, { TABLO_PORT: '8955', TABLO_OBS_CONFIG: '/nulle', TABLO_HEALTH_MS: '100' });
  // le disque de l'appli, à la taille qu'on veut (en octets libres)
  let libre = 500e9, lent = 0; fs.promises.statfs = async () => { if (lent) await sleep(lent); if (libre === null) throw new Error('mesure impossible'); return { bsize: 4096, bavail: Math.floor(libre / 4096) }; };
  const mock = createMock({ port: 4597, password: 'pw', quiet: true }), st = mock.st; await require('../src/server').start();
  const base = 'http://localhost:8955', post = (b) => fetch(base + '/api/cmd', { method: 'POST', body: JSON.stringify(b) }).then((r) => r.ok);
  let S = null; const ws = new WS('ws://localhost:8955/ws'); ws.on('open', () => ws.send('{"type":"hello","role":"app"}')); ws.on('message', (m) => { const x = JSON.parse(m); if (x.state) S = x.state; });
  await until(() => S);

  // ----- Envoyer une pub -----
  // morceaux : un envoi qui n'annonce pas sa taille
  const envoie = (mo, { method = 'POST', q = '', morceaux } = {}) => new Promise((ok) => {
    const r = http.request(`${base}/api/ad/upload?ext=mp4&name=Pub${q}`, { method, headers: method === 'GET' || morceaux ? {} : { 'Content-Length': mo * 1e6 } }, (s) => { let t = ''; s.on('data', (d) => { t += d; }); s.on('end', () => { let j = {}; try { j = JSON.parse(t); } catch (e) { /* rien */ } ok({ code: s.statusCode, erreur: j.error || '', ok: j.ok }); }); });
    r.on('error', (e) => ok({ code: 0, erreur: e.message })); if (method === 'GET') return r.end(); let n = 0; const bloc = Buffer.alloc(1e6), suite = () => { while (n < mo) { n++; if (!r.write(bloc)) return r.once('drain', suite); } r.end(); }; suite();
  });
  const pubs = () => fs.readdirSync(PUBS).length, clair = (r) => /disque du PC/i.test(r.erreur) && /libère de la place/i.test(r.erreur);
  let r = await envoie(3); check('De la place : la pub arrive', r.code === 200 && pubs() === 1, `${r.code} ${r.erreur}`);
  libre = 2.002e9; r = await envoie(0, { method: 'GET', q: '&taille=5000000' }); check('Le téléphone demande d’abord : refusé avant d’avoir envoyé quoi que ce soit', r.code === 507 && clair(r), `${r.code} ${r.erreur}`);
  r = await envoie(5); check('Il ne resterait pas 2 Go : envoi refusé, rien n’est écrit', r.code === 507 && clair(r) && pubs() === 1, `${r.code} ${r.erreur}, ${pubs()} fichier(s)`);
  r = await envoie(5, { morceaux: true }); await sleep(200); check('Taille cachée : coupé en route, le morceau reçu est effacé', r.code === 507 && clair(r) && pubs() === 1, `${r.code} ${r.erreur}, ${pubs()} fichier(s)`);
  libre = 500e9; r = await envoie(0, { method: 'GET', q: '&taille=1600000000' }); check('Trop lourd : dit avant l’envoi', r.code === 413 && /1,5 Go/.test(r.erreur), `${r.code} ${r.erreur}`);
  r = await envoie(0, { method: 'GET', q: '&taille=1000000' }); check('Le PC peut recevoir : il le dit', r.code === 200 && r.ok === true, String(r.code));
  libre = null; r = await envoie(1); check('Place impossible à mesurer : l’envoi passe quand même', r.code === 200 && pubs() === 2, `${r.code} ${r.erreur}`); libre = 500e9;
  const vrai = fs.createWriteStream; fs.createWriteStream = (...a) => { const s = vrai(...a), plein = (cb) => cb(Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' })); s._write = (c, e, cb) => plein(cb); s._writev = (c, cb) => plein(cb); return s; };
  r = await envoie(2); await sleep(200); check('Disque vraiment plein pendant l’envoi : phrase claire, rien ne traîne', r.code === 507 && clair(r) && pubs() === 2, `${r.code} ${r.erreur}, ${pubs()} fichier(s)`); fs.createWriteStream = vrai;

  lent = 400; await new Promise((ok) => { const q = http.request(`${base}/api/ad/upload?ext=mp4&name=x`, { method: 'POST', headers: { 'Content-Length': 5e6 } }); q.on('error', ok); q.write(Buffer.alloc(1000)); setTimeout(() => { q.destroy(); ok(); }, 150); }); await sleep(700); lent = 0;
  check('Wi-Fi coupé pile au début : rien ne traîne', pubs() === 2, `${pubs()} fichier(s)`);

  // ----- Avant le direct -----
  await post({ cmd: 'config', patch: { obs: { host: '127.0.0.1', port: 4597, password: 'pw' } } }); await until(() => S.obs.connected);
  check('Assez de place : rien à signaler', await until(() => S.direct.disk === 250) && !S.direct.diskLow, `${S.direct.disk} Go`);
  st.disk = 3000; check('Peu de place pour enregistrer : on le sait avant de lancer', await until(() => S.direct.diskLow) && S.direct.disk === 3 && !S.direct.stream, `${S.direct.disk} Go`);
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 393, height: 852 } }), fautes = []; p.on('pageerror', (e) => fautes.push(e.message)); await p.addInitScript(() => localStorage.setItem('tablo-onb', '1')); await p.goto(base); await p.waitForSelector('#stReady button', { state: 'attached', timeout: 8000 });
  const pret = () => p.textContent('#stReady'); await until(async () => /presque plein/.test(await pret())); check('Le téléphone le dit dans « Tout est prêt »', /Disque presque plein/.test(await pret()) && /3 Go/.test(await pret()), await pret());
  st.disk = 300; await until(() => S.direct.disk === 0); await until(async () => /moins de 1 Go/.test(await pret())); check('Moins de 1 Go : dit clairement, jamais « 0 Go » ni « tout va bien »', S.direct.diskLow && /moins de 1 Go/.test(await pret()), await pret());
  await post({ cmd: 'liveStart', record: true }); await until(() => S.direct.record && S.direct.alert); check('Pendant le direct aussi', S.direct.alert && S.direct.alert.key === 'disque' && /moins de 1 Go/.test(S.direct.alert.help), S.direct.alert && S.direct.alert.help); await post({ cmd: 'liveStop' }); await until(() => !S.direct.stream && !S.direct.record);
  st.disk = 0; await until(() => !S.direct.diskLow); libre = 4e9; check('Le disque de l’appli (clips, pubs) compte aussi', await until(() => S.direct.diskLow) && S.direct.disk === 4, `${S.direct.disk} Go`);
  libre = 500e9; await until(() => !S.direct.diskLow); check('Place libérée : l’alerte disparaît', await until(async () => !/presque plein/.test(await pret())), await pret());

  // ----- La page ne propose pas un envoi perdu d'avance -----
  libre = 2.002e9; const envois = []; p.on('request', (q) => { if (/ad\/upload/.test(q.url())) envois.push(q.method()); });
  const dit = await p.evaluate(() => TABLO.uploadAd(new File([new Uint8Array(5e6)], 'pub.mp4', { type: 'video/mp4' }), () => {}).then(() => 'envoyée', (e) => e.message)); check('Sur le téléphone : refus immédiat, sans attendre la fin de l’envoi', clair({ erreur: dit }) && envois.join() === 'GET', `${dit} (${envois.join()})`);
  check('Aucune erreur dans la page', !fautes.length, fautes[0]); await b.close();
  const ko = results.filter((x) => !x).length; console.log(ko ? `DISQUE KO (${ko})` : `DISQUE OK (${results.length} vérifications)`); process.exit(ko ? 1 : 0);
})().catch((e) => { console.error('✗ essai interrompu : ' + e.stack); process.exit(1); });
