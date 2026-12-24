// Lecture d'un tableau de basket posé de travers, avec des coins légèrement décalés : la vraie photo si elle est là, et le tableau dessiné
const o = require('../src/ocr');
const fs = require('fs');
const W = 900, H = 506, R = (x0, y0, x1, y1) => ({ x: x0 / W, y: y0 / H, w: (x1 - x0) / W, h: (y1 - y0) / H });
const zones = [{ id: 'home', kind: 'score', ...R(95, 20, 300, 145) }, { id: 'away', kind: 'score', ...R(670, 25, 875, 155) }, { id: 'period', kind: 'score', ...R(400, 35, 480, 135) }, { id: 'clock', kind: 'clock', ...R(325, 232, 676, 372) }];
const base = [[283, 333], [1530, 465], [1583, 1150], [277, 1085]].map(([x, y]) => [x / 2000, y / 1500]);
const N = 40; let rate = false;
for (const f of require('./image-tableau').toutes) { const img = o.decodeJpeg(fs.readFileSync(f)); let ok = 0; for (let k = 0; k < N; k++) {
  const c = base.map(([x, y]) => [x + (Math.random() - 0.5) * 0.012, y + (Math.random() - 0.5) * 0.012]);
  const r = o.readBoard(img, { corners: c, zones }).results;
  const t = `${r.home.value}-${r.away.value} P${r.period.value} ${r.clock.value && r.clock.value.seconds}`;
  if (t === '66-73 P4 1') ok++; else console.log('ÉCHEC', t);
}
console.log(`${require('path').basename(f)} : ${ok}/${N}`); if (ok !== N) rate = true; }
process.exitCode = rate ? 1 : 0;
