// Génère des tableaux LED simulés (points, italique, LED éteintes visibles) et vérifie la lecture.
const o = require('../src/ocr.js');
const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
function render(text, { W = 400, H = 140, color = [255, 40, 40], italic = 0.12, ghost = 40, dots = true, noise = 18 } = {}) {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) { const n = Math.random() * noise; data[i * 4] = 10 + n; data[i * 4 + 1] = 10 + n; data[i * 4 + 2] = 14 + n; data[i * 4 + 3] = 255; }
  const dh = H * 0.8, dw = dh * 0.55, top = H * 0.1, th = dh * 0.12;
  let x = W * 0.06;
  const put = (px, py, c) => { const X = Math.round(px), Y = Math.round(py); if (X < 0 || Y < 0 || X >= W || Y >= H) return; const o2 = (Y * W + X) * 4; data[o2] = Math.max(data[o2], c[0]); data[o2 + 1] = Math.max(data[o2 + 1], c[1]); data[o2 + 2] = Math.max(data[o2 + 2], c[2]); };
  const rect = (x0, y0, w, h, c) => { const step = dots ? Math.max(3, th / 2.2) : 1; for (let yy = y0; yy < y0 + h; yy += step) for (let xx = x0; xx < x0 + w; xx += step) { const sx = xx + italic * (top + dh / 2 - yy); const r = dots ? step * 0.32 : 0.5; for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) put(sx + a, yy + b, c); } };
  const segRect = { a: [th, 0, dw - 2 * th, th], b: [dw - th, th, th, dh / 2 - th * 1.5], c: [dw - th, dh / 2 + th / 2, th, dh / 2 - th * 1.5], d: [th, dh - th, dw - 2 * th, th], e: [0, dh / 2 + th / 2, th, dh / 2 - th * 1.5], f: [0, th, th, dh / 2 - th * 1.5], g: [th, dh / 2 - th / 2, dw - 2 * th, th] };
  const g = color.map((v) => v * ghost / 255);
  for (const ch of text) {
    if (ch === ':' || ch === '.') {
      const c = color;
      if (ch === ':') { rect(x + th * 0.4, top + dh * 0.3, th, th, c); rect(x + th * 0.4, top + dh * 0.62, th, th, c); }
      else rect(x + th * 0.4, top + dh - th, th, th, c);
      x += th * 3; continue;
    }
    for (const s of 'abcdefg') { const [a, b, w, h] = segRect[s]; rect(x + a, top + b, w, h, ch !== ' ' && SEG[ch].includes(s) ? color : g); }
    x += dw + th * 1.6;
  }
  return { w: W, h: H, data };
}
module.exports = { render };
if (require.main !== module) return;
const full = { x: 0, y: 0, w: 1, h: 1 };
const corners = [[0, 0], [1, 0], [1, 1], [0, 1]];
let ok = 0, tot = 0;
const cases = [];
for (let n = 0; n < 100; n++) cases.push([String(n).padStart(2, ' '), 'score', n]);
cases.push(['12:34', 'clock', 754], ['0:01', 'clock', 1], ['59.9', 'clock', 59.9], ['8.4', 'clock', 8.4], ['10:00', 'clock', 600], ['45:00', 'clock', 2700]);
const colors = [[255, 40, 40], [60, 255, 80], [80, 160, 255], [255, 160, 30]];
for (const [txt, kind, expect] of cases) for (const italic of [0, 0.15]) {
  const img = render(txt, { W: 90 + txt.length * 70, color: colors[tot % 4], italic });
  const r = o.readBoard(img, { corners, zones: [{ id: 'z', kind, ...full }] }).results.z;
  const got = kind === 'clock' ? (r.value && Math.round(r.value.seconds * 10) / 10) : r.value;
  tot++; if (got === expect) ok++; else console.log('ÉCHEC', JSON.stringify(txt), 'italique', italic, '->', r.text, JSON.stringify(r.value), r.digits.map((d) => d.segs).join('|'));
}
console.log(`Synthétique : ${ok}/${tot}`);
process.exitCode = ok === tot ? 0 : 1;
