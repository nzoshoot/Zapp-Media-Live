// Une salle complète pour les tests : la vraie appli, un faux OBS, et une caméra qui filme un tableau dessiné (test/gymnase.js).
const fs = require('fs'), os = require('os'), path = require('path'), WS = require('ws');
const { createMock } = require('./mock-obs'), g = require('./gymnase'), o = require('../src/ocr');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const VIDE = { home: '0', away: '0', period: '1', clock: '10:00', homeFouls: '', awayFouls: '', homeNum: '', awayNum: '' };

// avant : les salles déjà réglées quand l'appli démarre (le fichier « salles.json »)
async function salle(port, obsPort, avant) {
  let tab = { ...VIDE }, cam = {}, k = 0, pose = 0; const images = new Map();
  const vue = (tab, { coins = g.COINS, forme = 'gymnase', salle, ...plus }, k) => o.encodeJpeg(g.camera(g.tableau(tab, g.FORMES[forme]), { graine: k, coins: coins.map(([x, y], i) => [x + Math.sin(k * 7 + i) * 0.001, y + Math.cos(k * 5 + i) * 0.001]), w: 960, h: 540, mur: salle && g.mur(salle), ...plus }), 88);
  const photo = () => { // la caméra tremble un peu d'une image à l'autre
    const cle = JSON.stringify([tab, cam, pose, ++k % 2]);
    if (!images.has(cle)) images.set(cle, cam.prise ? o.encodeJpeg(cam.prise(tab, k), 88) : vue(tab, cam, k)); // prise(tab, k) : une autre caméra, un autre tableau
    return Buffer.from(images.get(cle));
  };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tablo-salle-')); if (avant) fs.writeFileSync(path.join(dir, 'salles.json'), JSON.stringify(avant));
  Object.assign(process.env, { TABLO_DATA: dir, TABLO_PORT: String(port), TABLO_OBS_CONFIG: path.join(dir, 'rien.json') });
  const mock = createMock({ port: obsPort, password: '', quiet: true }); mock.st.onShot = (q, cb) => cb(photo());
  await require('../src/server').start(); const base = 'http://localhost:' + port, s = { base, dir, mock, S: null, vus: [] };
  s.cmd = (c, p = {}) => fetch(base + '/api/cmd', { method: 'POST', body: JSON.stringify({ cmd: c, ...p }) }).then(async (r) => { if (!r.ok) throw new Error((await r.json()).error); });
  s.ws = new WS(base.replace('http', 'ws') + '/ws'); s.ws.on('message', (m) => { const x = JSON.parse(m); if (x.state) { s.S = x.state; if (s.vus[s.vus.length - 1] !== s.score()) s.vus.push(s.score()); } }); // vus : tous les scores passés à l'antenne
  s.montre = (plus) => { tab = { ...tab, ...plus }; photo(); photo(); }; // images prêtes d'avance : la lecture n'attend pas le dessin
  s.filme = (c, plus) => { cam = c; pose++; s.montre(plus); }; // la caméra : { forme du tableau, salle : son mur, coins : là où il se trouve dans l'image, lumiere, devant… }
  s.vue = (tab, c) => vue({ ...VIDE, ...tab }, c, 1);
  s.score = () => `${s.S.match.home.score}-${s.S.match.away.score}`; s.fautes = () => (s.S.fouls ? `${s.S.fouls.home}-${s.S.fouls.away}` : 'aucune');
  s.attend = async (f, ms) => { const t = Date.now(); do { if (s.S && f()) return Math.max(0.01, (Date.now() - t) / 1000); await sleep(40); } while (Date.now() - t < ms); return 0; }; // secondes écoulées, ou 0
  s.tient = async (f, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (!f()) return false; await sleep(40); } return true; };
  // la salle est réglée à 0-0, comme dans la vraie vie : l'assistant ne peut pas encore voir les fautes
  s.regle = async (id) => { const corners = cam.coins || g.COINS, zones = o.autoDetect(o.warp(o.decodeJpeg(photo()), corners)).filter((f) => f.guess !== 'none').map((f) => ({ id: f.guess, field: f.guess, kind: f.guess === 'clock' ? 'clock' : 'score', ...f.zone, samples: [] })); await s.cmd('profileSave', { profile: { id, name: 'Gymnase ' + id, corners, zones } }); return zones.length; };
  await s.cmd('config', { patch: { obs: { host: '127.0.0.1', port: obsPort, password: '' } } }); await s.attend(() => s.S.obs.connected, 6000);
  return s;
}
module.exports = { salle, sleep, VIDE };
