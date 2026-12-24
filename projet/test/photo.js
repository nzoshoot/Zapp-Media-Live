// Lecture d'un tableau de basket posé de travers, avec des coins légèrement décalés : la vraie photo si elle est là, et le tableau dessiné
const o = require('../src/ocr');
const fs = require('fs');
const W = 900, H = 506, R = (x0, y0, x1, y1) => ({ x: x0 / W, y: y0 / H, w: (x1 - x0) / W, h: (y1 - y0) / H });
const zones = [{ id: 'home', kind: 'score', ...R(95, 20, 300, 145) }, { id: 'away', kind: 'score', ...R(670, 25, 875, 155) }, { id: 'period', kind: 'score', ...R(400, 35, 480, 135) }, { id: 'clock', kind: 'clock', ...R(325, 232, 676, 372) }];
const base = [[283, 333], [1530, 465], [1583, 1150], [277, 1085]].map(([x, y]) => [x / 2000, y / 1500]);
const N = 100, D = 40; let rate = false;
// tirage au hasard mais toujours le même : une erreur se retrouve à chaque lancement
let g = 5; const hasard = () => { g = (g + 0x6D2B79F5) | 0; let t = Math.imul(g ^ g >>> 15, 1 | g); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const autour = (e) => base.map(([x, y]) => [x + (hasard() - 0.5) * e, y + (hasard() - 0.5) * e]);
// cadrages où un bout de lettrage touche le dernier chiffre : « 0:01 » y était lu « 00,1 »
const pieges = [[[0.13919, 0.21846], [0.76218, 0.31517], [0.79709, 0.76258], [0.13646, 0.71825]], [[0.14669, 0.21636], [0.76601, 0.31232], [0.78895, 0.76676], [0.14099, 0.72292]], [[0.1398, 0.21647], [0.76149, 0.31044], [0.79576, 0.77055], [0.13959, 0.72275]]];
for (const f of require('./image-tableau').toutes) { const img = o.decodeJpeg(fs.readFileSync(f)); let ok = 0; for (let k = 0; k < N; k++) {
  const c = pieges[k] || autour(0.012);
  const r = o.readBoard(img, { corners: c, zones }).results;
  const t = `${r.home.value}-${r.away.value} P${r.period.value} ${r.clock.value && r.clock.value.seconds}`;
  if (t === '66-73 P4 1') ok++; else console.log('ÉCHEC', t);
}
// Détection automatique après 4 coins posés plus ou moins bien : les deux scores, la période et le chrono, jamais les fautes
let bon = 0; for (let k = 0; k < D; k++) {
  const board = o.warp(img, autour([0.012, 0.024, 0.04][k % 3])), found = o.autoDetect(board);
  const v = (id) => { const z = found.find((x) => x.guess === id); if (!z) return '-'; const r = o.analyzeZone(board, { ...z.zone, kind: id === 'clock' ? 'clock' : 'score' }); return id === 'clock' ? r.value && r.value.seconds : r.value; };
  const t = `${v('home')}-${v('away')} P${v('period')} ${v('clock')}`; if (t === '66-73 P4 1') bon++; else console.log('ÉCHEC détection', t);
}
console.log(`${require('path').basename(f)} : lecture ${ok}/${N}, détection ${bon}/${D}`); if (ok !== N || bon !== D) rate = true; }
process.exitCode = rate ? 1 : 0;
