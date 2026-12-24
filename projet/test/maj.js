// Mise à jour directe : téléchargement, installation, version cassée écartée. Lance la vraie appli avec un faux site de versions.
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), zlib = require('zlib'), crypto = require('crypto');
const { spawn, execFileSync } = require('child_process');
const WS = require('ws');
const results = [], check = (n, ok, d = '') => { results.push(ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const APP = process.env.TABLO_APP ? [process.env.TABLO_APP, []] : [process.execPath, [path.join(__dirname, '..', 'src', 'main.js')]];
(async () => {
  const site = fs.mkdtempSync(path.join(os.tmpdir(), 'zapp-site-')), data = fs.mkdtempSync(path.join(os.tmpdir(), 'zapp-maj-')), base = require('../src/version').build;
  const web = http.createServer((q, r) => { const f = path.join(site, path.basename(q.url)); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.end(fs.readFileSync(f)); }).listen(8826);
  execFileSync(process.execPath, [path.join(__dirname, '..', 'outils', 'publier.js'), site, 'Test']);
  const orig = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(site, `maj-${base}.gz`))));
  const publish = (build, name, edit, badSum) => {
    const files = { ...orig.files }, put = (f, t) => { files[f] = Buffer.from(t).toString('base64'); }, get = (f) => Buffer.from(files[f], 'base64').toString();
    put('src/version.js', `module.exports={build:${build},name:'${name}'};`); if (edit) edit(put, get);
    const buf = zlib.gzipSync(JSON.stringify({ files })); fs.writeFileSync(path.join(site, `maj-${build}.gz`), buf);
    fs.writeFileSync(path.join(site, 'version.json'), JSON.stringify({ build, name, notes: ['Essai'], sha256: badSum ? 'x' : crypto.createHash('sha256').update(buf).digest('hex') }));
  };
  let child, S = null, ws, pages = new Set(), log = '';
  const env = { ...process.env, TABLO_WATCHDOG: '1', TABLO_NO_BROWSER: '1', TABLO_PORT: '8825', TABLO_DATA: data, TABLO_OBS_CONFIG: '/nulle/part', TABLO_UPDATE_URL: 'http://localhost:8826/', TABLO_UPDATE_DELAY_MS: '700' };
  const run = () => { log = ''; child = spawn(APP[0], APP[1], { env }); child.stdout.on('data', (d) => { log += d; }); child.stderr.on('data', (d) => { log += d; }); };
  const stop = async () => { if (child) { child.kill(); await sleep(500); } S = null; };
  const link = () => { ws = new WS('ws://localhost:8825/ws'); ws.on('message', (m) => { const x = JSON.parse(m); if (x.state) { S = x.state; pages.add(S.build); } }); ws.on('error', () => {}); ws.on('close', () => setTimeout(link, 200)); };
  const until = async (f, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (f()) return true; } catch (e) { /* pas encore */ } await sleep(80); } return false; };
  const post = (b) => fetch('http://localhost:8825/api/cmd', { method: 'POST', body: JSON.stringify(b) }).then(async (r) => ({ ok: r.ok, j: await r.json() }));
  try {
    link();
    fs.unlinkSync(path.join(site, 'version.json')); run();
    check('Rien en ligne : l’appli démarre normalement', await until(() => S.update.status === 'pas activée') && S.update.build === base); await stop();

    publish(base + 1, '9.1', (put, get) => put('public/app.html', get('public/app.html') + '<!-- 9.1 -->')); pages.clear(); run();
    check('Nouvelle version installée toute seule au lancement', await until(() => S.update.build === base + 1), S && S.update.name);
    check('Les pages ouvertes savent qu’elles doivent se recharger', pages.size === 2, `${pages.size} versions vues`);
    check('Nouvelle page servie', (await (await fetch('http://localhost:8825/')).text()).includes('<!-- 9.1 -->'));

    // exe relancé quatre fois pendant que l'appli tourne : la mise à jour ne doit pas passer pour une version en panne
    let said = 0; for (let i = 0; i < 4; i++) said += await new Promise((done) => { let t = ''; const c = spawn(APP[0], APP[1], { env }); c.stdout.on('data', (x) => { t += x; }); c.on('exit', () => done(/déjà lancé/.test(t) ? 1 : 0)); });
    await stop(); run(); check('Exe relancé quatre fois de suite : la mise à jour reste', said === 4 && await until(() => S.update.build === base + 1 && S.update.status === 'à jour') && !fs.existsSync(path.join(data, 'maj', 'refusees.json')), `${said} fois « déjà lancé », version ${S && S.update.name}`);

    await post({ cmd: 'newMatch', sport: 'basket' }); await post({ cmd: 'score', side: 'home', value: 7 }); await post({ cmd: 'clockStart' });
    publish(base + 2, '9.2'); await post({ cmd: 'updateCheck' });
    check('Pendant un match : téléchargée, pas installée', await until(() => S.update.status === 'prête') && S.update.build === base + 1);
    const r = await post({ cmd: 'updateApply' });
    check('Installation refusée si le chrono tourne', !r.ok && /en cours/.test(r.j.error), r.j.error);
    await post({ cmd: 'clockStop' }); await sleep(300); await post({ cmd: 'updateApply' });
    check('« Installer maintenant » : version changée, match gardé', await until(() => S.update.build === base + 2 && S.match.home.score === 7)); await stop();

    publish(base + 3, '9.3', null, true); run();
    check('Fichier abîmé : refusé, l’appli continue', await until(() => S.update.status === 'hors ligne') && S.update.build === base + 2 && !fs.existsSync(path.join(data, 'maj', String(base + 3)))); await stop();

    publish(base + 4, '9.4', (put) => put('src/server.js', 'throw new Error("cassée")')); run();
    check('Version cassée : retour automatique à la précédente', await until(() => JSON.parse(fs.readFileSync(path.join(data, 'maj', 'refusees.json'))).includes(base + 4) && S.update.build === base + 2 && S.update.status, 12000), S && S.update.name);
    check('Elle n’est plus proposée', await until(() => S.update.status === 'à jour'));
  } finally { await stop(); web.close(); }
  const ok = results.every(Boolean); if (!ok) console.log(log.slice(-1500));
  console.log(ok ? `\nMISES À JOUR DIRECTES OK (${results.length} vérifications)` : '\nMISES À JOUR DIRECTES KO');
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
