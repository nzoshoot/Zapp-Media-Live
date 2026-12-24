// Vérifie que le chrono de TABLO suit un tableau qui décompte en vrai (faux OBS dynamique).
// Lancer : node test/clock-sync.js  (démarre son propre faux OBS et son serveur TABLO)
const { WebSocketServer } = require('ws');
const WS = require('ws');
const crypto = require('crypto');
const ocr = require('../src/ocr');
const { render } = require('./synthetic');
const os = require('os'), path = require('path'), fs = require('fs');

const START = Date.now(); let pausedAt = null, pausedTotal = 0;
function truth() { const t = ((pausedAt || Date.now()) - START - pausedTotal) / 1000; return Math.max(0, 125 - t); }
function boardText() { const s = Math.ceil(truth() - 1e-6); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }

const wss = new WebSocketServer({ port: 4466 });
const sha = (s) => crypto.createHash('sha256').update(s).digest('base64');
wss.on('connection', (ws) => {
  ws.send(JSON.stringify({ op: 0, d: { rpcVersion: 1 } }));
  ws.on('message', (raw) => {
    const { op, d } = JSON.parse(raw);
    if (op === 1) return ws.send(JSON.stringify({ op: 2, d: {} }));
    const reply = (r) => ws.send(JSON.stringify({ op: 7, d: { requestId: d.requestId, requestStatus: { result: true }, responseData: r } }));
    if (d.requestType === 'GetSceneList') return reply({ currentProgramSceneName: 'A', scenes: [{ sceneName: 'A', sceneIndex: 0 }] });
    if (d.requestType === 'GetInputList') return reply({ inputs: [{ inputName: 'Tab' }] });
    if (d.requestType === 'GetSourceScreenshot') {
      const img = render(boardText(), { W: 480, H: 140, color: [80, 160, 255] });
      return reply({ imageData: 'data:image/jpeg;base64,' + Buffer.from(ocr.encodeJpeg(img, 90)).toString('base64') });
    }
    reply({});
  });
});

process.env.TABLO_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'tablo-'));
process.env.TABLO_PORT = '8845';
const { start } = require('../src/server');
const post = (b) => fetch('http://localhost:8845/api/cmd', { method: 'POST', body: JSON.stringify(b) });
(async () => {
  await start();
  await post({ cmd: 'config', patch: { obs: { host: '127.0.0.1', port: 4466, password: '' } } });
  await post({ cmd: 'sport', sport: 'basket' });
  await post({ cmd: 'profileSave', profile: { id: 'p', name: 'test', corners: [[0, 0], [1, 0], [1, 1], [0, 1]], zones: [{ id: 'c', field: 'clock', kind: 'clock', x: 0, y: 0, w: 1, h: 1 }] } });
  await post({ cmd: 'config', patch: { ocr: { source: 'Tab', profileId: 'p', enabled: true, fps: 4 } } });
  const ws = new WS('ws://localhost:8845/ws'); let st = null;
  ws.on('message', (m) => { const x = JSON.parse(m); if (x.state) st = x.state; });
  const errs = []; let max = 0;
  const shown = () => { const c = st.match.clock; return c.running ? Math.max(0, c.seconds - (Date.now() - c.at) / 1000) : c.seconds; };
  await new Promise((r) => setTimeout(r, 2500));
  for (let i = 0; i < 60; i++) { // 6 s en marche
    await new Promise((r) => setTimeout(r, 100));
    const e = Math.abs(shown() - truth()); max = Math.max(max, e); errs.push(e);
  }
  console.log(`En marche : écart max ${max.toFixed(2)} s, moyen ${(errs.reduce((a, b) => a + b) / errs.length).toFixed(2)} s`);
  // arrêt du chrono officiel, en début de seconde : l'antenne ne doit jamais montrer la seconde d'après (5:12, 5:11, 5:12)
  while (truth() % 1 < 0.85) await new Promise((r) => setTimeout(r, 5));
  pausedAt = Date.now(); let ahead = 0;
  for (const e = Date.now() + 3500; Date.now() < e; await new Promise((r) => setTimeout(r, 40))) if (Math.ceil(shown() - 1e-4) < Math.ceil(truth() - 1e-6)) ahead++;
  console.log(`Coup de sifflet : seconde suivante montrée à tort ${ahead ? `${ahead * 40} ms ✗` : 'jamais ✓'}`);
  console.log(`Après arrêt : TABLO ${st.match.clock.running ? 'tourne encore ✗' : 'arrêté ✓'}, affiche ${shown().toFixed(1)} s, tableau ${boardText()}`);
  const stopped = !st.match.clock.running;
  pausedTotal += Date.now() - pausedAt; pausedAt = null; // reprise
  await new Promise((r) => setTimeout(r, 2500));
  console.log(`Après reprise : TABLO ${st.match.clock.running ? 'tourne ✓' : 'arrêté ✗'}, écart ${Math.abs(shown() - truth()).toFixed(2)} s`);
  const ok = max < 1.1 && stopped && !ahead && st.match.clock.running;
  console.log(ok ? 'SYNCHRO CHRONO OK' : 'SYNCHRO CHRONO KO');
  process.exit(ok ? 0 : 1);
})();
