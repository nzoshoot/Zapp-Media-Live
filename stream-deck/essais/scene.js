'use strict';
// Le décor des essais : la vraie appli Zapp Media Live (non modifiée), un faux OBS, un faux logiciel Stream Deck et l'extension fabriquée.
const fs = require('fs'), path = require('path'), net = require('net'), { spawn } = require('child_process'), { WebSocketServer, WebSocket } = require('ws');
const { APPLI, SORTIE, IMG } = require('./ou'), { createMock } = require(APPLI + '/test/mock-obs');
const EXT = process.env.EXT || path.join(__dirname, '../dist/com.zappmedia.live.sdPlugin');
const dodo = (ms) => new Promise((r) => setTimeout(r, ms));
async function attends(f, ms = 4000, quoi = '') { const fin = Date.now() + ms; for (;;) { const r = await f(); if (r) return r; if (Date.now() > fin) throw new Error('attente dépassée : ' + (quoi || f)); await dodo(25); } }

// --- faux logiciel Stream Deck, sur Windows ou sur Mac : il lance l'extension comme le vrai
function fauxDeck(D, { port, node = process.execPath, env = {}, mac = false, ext = EXT }) {
  D.memoire = D.memoire || {}; D.recu = []; D.touches = Array(32).fill(null); D.images = new Map(); D.compte = 0; D.journal = [];
  const wss = new WebSocketServer({ port, host: '127.0.0.1' }); let prise = null; D.inscrit = null;
  wss.on('connection', (ws) => { prise = ws; ws.on('message', (d) => {
    const m = JSON.parse(d); D.recu.push({ ...m, payload: m.event === 'setImage' ? undefined : m.payload, t: Date.now() });
    if (m.event === 'registerPlugin') D.inscrit = m.uuid; if (m.event === 'setGlobalSettings') D.memoire = m.payload; if (m.event === 'getGlobalSettings' || (m.event === 'setGlobalSettings' && !D.sansEcho)) setTimeout(envoie, D.lenteur || 0, { event: 'didReceiveGlobalSettings', payload: { settings: D.memoire } }); if (m.event === 'logMessage') D.journal.push(m.payload.message);
    if (m.event === 'setImage') { D.compte++; const b = Buffer.from(m.payload.image.split(',')[1], 'base64'); D.images.set(m.context, { b, type: m.payload.image.slice(5, m.payload.image.indexOf(';')), t: Date.now(), n: ((D.images.get(m.context) || {}).n || 0) + 1 }); const i = /^c(\d+)$/.exec(m.context); if (i) { D.touches[+i[1]] = b; if (D.suite) D.suite.push([+i[1], b]); } }
  }); });
  const envoie = (o) => prise.send(JSON.stringify(o)), dev = 'XL1', corps = (i, plus) => ({ settings: {}, coordinates: { column: i % 8, row: Math.floor(i / 8) }, controller: 'Keypad', state: 0, isInMultiAction: false, ...plus });
  D.pose = (ctx, nom, plus) => envoie({ event: 'willAppear', action: 'com.zappmedia.live.' + nom, context: ctx, device: dev, payload: corps(0, plus) }); D.retire = (ctx, nom) => envoie({ event: 'willDisappear', action: 'com.zappmedia.live.' + nom, context: ctx, device: dev, payload: corps(0) });
  D.bas = (i) => envoie({ event: 'keyDown', action: 'com.zappmedia.live.regie', context: typeof i === 'number' ? 'c' + i : i, device: dev, payload: corps(typeof i === 'number' ? i : 0) }); D.haut = (i) => envoie({ event: 'keyUp', action: 'com.zappmedia.live.regie', context: typeof i === 'number' ? 'c' + i : i, device: dev, payload: corps(typeof i === 'number' ? i : 0) });
  D.appuie = async (i, ms = 60) => { D.bas(i); await dodo(ms); D.haut(i); }; D.envoie = envoie;
  D.coupeDeck = () => prise.close(); D.profil = () => { for (let i = 0; i < 32; i++) envoie({ event: 'willAppear', action: 'com.zappmedia.live.regie', context: 'c' + i, device: dev, payload: corps(i) }); };
  D.lance = async () => {
    await attends(() => wss.address(), 4000, 'faux logiciel prêt'); // le vrai est toujours prêt avant de lancer une extension
    const info = JSON.stringify({ application: { language: 'fr', platform: mac ? 'mac' : 'windows', platformVersion: mac ? '15.5.0' : '10.0.26200', version: '7.6.0.0' }, plugin: { uuid: 'com.zappmedia.live', version: '1.0.0.0' }, devicePixelRatio: 2, colors: {}, devices: [{ id: dev, name: 'Stream Deck XL', size: { columns: 8, rows: 4 }, type: 2 }] });
    D.inscrit = null; D.ext = spawn(node, [path.join(ext, 'bin/plugin.js'), '-port', String(port), '-pluginUUID', 'UUID-EXT', '-registerEvent', 'registerPlugin', '-info', info], { cwd: ext, env: { PATH: process.env.PATH, ZAPP_MAJ_URL: 'non', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    D.fini = null; D.ext.on('exit', (c) => { D.fini = c; }); D.sortie = ''; for (const f of [D.ext.stdout, D.ext.stderr]) f.on('data', (d) => { D.sortie += d; });
    await attends(() => D.inscrit, 6000, 'inscription de l’extension');
  };
  return wss;
}

async function decor({ base = 8973, clips = 14, forts = 3, pubs = true, node = process.execPath, env = {}, ext, inconnus = true } = {}) { // inconnus : l'appli accueille sans rien demander, comme juste après sa mise à jour
  const P = base, RELAIS = base + 11, OBS = base + 12, DECK = base + 13, B = `http://127.0.0.1:${P}`, D = {};
  // --- faux OBS
  const faireObs = () => { const m = createMock({ port: OBS, password: 'x', quiet: true, replayMs: 6000, adMs: 4000 }); m.st.onShot = (q, ok) => { const n = String(q.sourceName || ''), c = /^Cam 2/.test(n) ? '2' : /^Cam 3/.test(n) ? '3' : '1'; D.photos = (D.photos || 0) + 1; ok(fs.readFileSync(IMG + 'cam' + c + '.jpg')); }; return m; };
  D.obs = faireObs(); D.fermeObs = () => D.obs.close(); D.ouvreObs = () => { D.obs = faireObs(); };
  // --- la vraie appli, avec ses propres données d'essai
  const data = fs.mkdtempSync(SORTIE + '/essai-'), t0 = Date.now(), cfg = data + '/obs.json';
  fs.writeFileSync(cfg, JSON.stringify({ server_enabled: true, server_port: OBS, auth_required: true, server_password: 'x' }));
  fs.mkdirSync(data + '/clips', { recursive: true });
  for (let k = 0; k < clips; k++) { fs.copyFileSync(IMG + 'a' + (k % 14) + '.jpg', `${data}/clips/a${k}.jpg`); fs.writeFileSync(`${data}/clips/a${k}.mp4`, 'x'); fs.writeFileSync(`${data}/Replay ${k}.mkv`, 'x'); }
  for (let k = 0; k < forts; k++) { fs.copyFileSync(IMG + 'a' + (k * 3 % 14) + '.jpg', `${data}/clips/f${k}.jpg`); fs.writeFileSync(`${data}/clips/f${k}.mp4`, 'x'); }
  const F = Array.from({ length: forts }, (_, k) => ({ id: 'f' + k, file: `f${k}.mp4`, thumb: `f${k}.jpg`, label: ['3 POINTS', 'AU BUZZER', 'PASSE DEVANT'][k % 3], score: `ASM ${60 + k} – ${58 + k} VBC`, meta: 'Basket', at: t0 - 60000 - k * 1000, status: 'prêt', error: '', seconds: 12, auto: true, src: { file: `${data}/Replay 0.mkv`, dur: 12, speed: 100, fromEnd: 12 } }));
  fs.writeFileSync(data + '/clips.json', JSON.stringify([...F, ...Array.from({ length: clips }, (_, k) => k).reverse().map((k) => ({ id: 'a' + k, file: `a${k}.mp4`, thumb: `a${k}.jpg`, label: k % 3 === 1 ? 'RALENTI' : 'REPLAY', score: `ASM ${10 + k * 5} – ${8 + k * 5} VBC`, meta: 'Basket', at: t0 - (clips - k) * 180000, status: 'prêt', error: '', seconds: 8, src: { file: `${data}/Replay ${k}.mkv`, dur: k % 3 === 1 ? 4 : 8, speed: k % 3 === 1 ? 50 : 100, slow: k % 3 === 1, fromEnd: k % 3 === 1 ? 4 : 8 } }))]));
  fs.writeFileSync(data + '/match.json', JSON.stringify({ sport: 'basket', startedAt: t0 - 3600000, savedAt: t0, period: 2 }));
  if (!inconnus) fs.writeFileSync(data + '/appareils.json', '{"neuf":0,"liste":[]}');
  let appli = null; const allume = () => { appli = spawn(process.execPath, [APPLI + '/src/main.js'], { env: { ...process.env, TABLO_NO_BROWSER: '1', TABLO_PORT: String(P), TABLO_DATA: data, TABLO_OBS_CONFIG: cfg }, stdio: ['ignore', 'pipe', 'pipe'] });
    for (const f of [appli.stdout, appli.stderr]) f.on('data', (d) => { D.journalAppli += d; }); }; D.journalAppli = ''; allume();
  process.on('exit', () => { appli.kill(); if (D.ext) D.ext.kill(); });
  const prete = () => attends(() => fetch(B + '/api/state').then((r) => r.ok || r.status < 500, () => false), 8000, 'appli');
  D.eteint = () => new Promise((ok) => { appli.once('exit', ok); appli.kill(); }); D.rallume = async () => { allume(); await prete(); }; // la vraie fermeture de l'appli
  await prete().catch(() => {}); await dodo(1200);
  D.poste = async (cmd, o = {}) => { const r = await fetch(B + '/api/cmd', { method: 'POST', body: JSON.stringify({ cmd, ...o }) }); if (!r.ok) throw new Error(cmd + ' : ' + await r.text()); };
  const charge = (f) => fetch(B + '/api/upload', { method: 'POST', body: JSON.stringify({ dataUrl: 'data:image/png;base64,' + fs.readFileSync(f).toString('base64') }) }).then((r) => r.json()).then((r) => r.url);
  for (const [id, name, short, color, l] of [['t1', 'AS Saint-Martin', 'ASM', '#C8102E', 'l1'], ['t2', 'Vendée Basket Club', 'VBC', '#0B6E4F', 'l2'], ['t3', 'Jaune Club', 'JAU', '#FFD43B', ''], ['t4', 'Blanc Club', 'BLC', '#FFFFFF', 'l2'], ['t5', 'Union Marine de Montmorency', 'UMMO', '#0A1C54', 'l1'], ['t6', 'Noir Water Club', 'WMWM', '#101010', '']]) await D.poste('teamSave', { team: { id, name, short, color, logo: l ? await charge(IMG + l + '.png') : '' } });
  await D.poste('sponsorSave', { sponsor: { id: 'p1', name: 'Boulangerie Martin', logo: await charge(IMG + 'sp.png'), main: true } }); await D.poste('sponsorSave', { sponsor: { id: 'p2', name: 'Garage Dupont', logo: await charge(IMG + 'sp2.png') } });
  await D.poste('installOverlay'); await D.poste('setTeam', { side: 'home', teamId: 't1' }); await D.poste('setTeam', { side: 'away', teamId: 't2' });
  for (const [i, s] of ['Plan large', 'Cam 2 — Banc', 'Cam 3 — Tableau'].entries()) await D.poste('cameraSet', { i, src: 'scene:' + s });
  if (pubs) for (const [n, f] of [['Garage Dupont', 'a2.jpg'], ['Boulangerie Martin', 'a5.jpg']]) await fetch(`${B}/api/ad/upload?ext=jpg&name=${encodeURIComponent(n)}`, { method: 'POST', body: fs.readFileSync(IMG + f) });
  for (const [name, role] of [['Léa Roux', 'Ailière'], ['Maximilien de Saint-Exupéry', 'Arbitre'], ['Thomas Girard', 'Président'], ['Emma Lefèvre', 'Meilleure marqueuse'], ['Karim Benali', 'Entraîneur'], ['Julie Martin', 'Capitaine']]) await D.poste('interviewSave', { name, role });
  for (const [c, o] of [['score', { side: 'home', value: 42 }], ['score', { side: 'away', value: 38 }], ['period', { value: 2 }], ['clockSet', { seconds: 268 }], ['replaySetup', {}]]) await D.poste(c, o);
  // --- mes yeux sur l'appli : son vrai état, sans passer par l'extension
  const yeux = new WebSocket(`ws://127.0.0.1:${P}/ws`); yeux.on('error', () => {}); yeux.on('message', (m) => { const o = JSON.parse(m); if (o.type === 'state') D.E = o.state; }); await attends(() => D.E, 4000, 'état');
  // --- un relais que je peux couper (« appli fermée ») ou ralentir (D.retard : l'appli est sur un autre ordinateur)
  const fils = new Set(); let relais = null;
  D.ouvreAppli = () => new Promise((ok) => { relais = net.createServer((a) => { const b = net.connect(P, '127.0.0.1'); for (const [x, y] of [[a, b], [b, a]]) { fils.add(x); x.on('error', () => y.destroy()); x.on('close', () => { fils.delete(x); y.destroy(); }); } setTimeout(() => { a.pipe(b); b.pipe(a); }, D.retard || 0); }).listen(RELAIS, '127.0.0.1', ok); });
  D.fermeAppli = () => new Promise((ok) => { relais.close(ok); for (const f of fils) f.destroy(); });
  const wss = fauxDeck(D, { port: DECK, node, ext, env: { ZAPP_PORT: String(RELAIS), ZAPP_SANS_RECHERCHE: '1', ...env } });
  D.arrete = async () => { if (D.ext && D.fini === null) D.ext.kill(); yeux.terminate(); wss.close(); if (relais) await D.fermeAppli().catch(() => {}); appli.kill(); await D.obs.close().catch(() => {}); };
  D.data = data; D.B = B;
  return D;
}
module.exports = { decor, fauxDeck, dodo, attends, EXT };
