// Génère des tableaux LED simulés (points, italique, LED éteintes visibles) et vérifie la lecture.
const o = require('../src/ocr.js');
const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
function render(text, { W = 400, H = 140, color = [255, 40, 40], italic = 0.12, ghost = 40, dots = true, noise = 18, gap = 1 } = {}) { // gap : écart entre deux segments, en épaisseurs de trait
  const data = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) { const n = Math.random() * noise; data[i * 4] = 10 + n; data[i * 4 + 1] = 10 + n; data[i * 4 + 2] = 14 + n; data[i * 4 + 3] = 255; }
  const dh = H * 0.8, dw = dh * 0.55, top = H * 0.1, th = dh * 0.12;
  let x = W * 0.06;
  const put = (px, py, c) => { const X = Math.round(px), Y = Math.round(py); if (X < 0 || Y < 0 || X >= W || Y >= H) return; const o2 = (Y * W + X) * 4; data[o2] = Math.max(data[o2], c[0]); data[o2 + 1] = Math.max(data[o2 + 1], c[1]); data[o2 + 2] = Math.max(data[o2 + 2], c[2]); };
  const rect = (x0, y0, w, h, c) => { const step = dots ? Math.max(3, th / 2.2) : 1; for (let yy = y0; yy < y0 + h; yy += step) for (let xx = x0; xx < x0 + w; xx += step) { const sx = xx + italic * (top + dh / 2 - yy); const r = dots ? step * 0.32 : 0.5; for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) put(sx + a, yy + b, c); } };
  const e = gap * th / 2, segRect = { a: [th, 0, dw - 2 * th, th], b: [dw - th, th, th, dh / 2 - th - e], c: [dw - th, dh / 2 + e, th, dh / 2 - th - e], d: [th, dh - th, dw - 2 * th, th], e: [0, dh / 2 + e, th, dh / 2 - th - e], f: [0, th, th, dh / 2 - th - e], g: [th, dh / 2 - th / 2, dw - 2 * th, th] };
  const g = color.map((v) => v * ghost / 255);
  for (const ch of text) {
    if (ch === ':' || ch === '.' || ch === ';') {
      const c = color;
      if (ch === ';') { rect(x + th * 0.4, top + dh * 0.56, th, th, c); rect(x + th * 0.4, top + dh * 0.7, th, th, c); } // deux points qui se touchent, placés bas (vu sur un vrai tableau)
      else if (ch === ':') { rect(x + th * 0.4, top + dh * 0.3, th, th, c); rect(x + th * 0.4, top + dh * 0.62, th, th, c); }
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
cases.push(['12:34', 'clock', 754], ['0:01', 'clock', 1], ['59.9', 'clock', 59.9], ['8.4', 'clock', 8.4], ['10:00', 'clock', 600], ['45:00', 'clock', 2700],
  ['0;01', 'clock', 1], ['9;59', 'clock', 599], ['12;34', 'clock', 754], ['1;05', 'clock', 65], ['10.0', 'clock', 10], ['0.7', 'clock', 0.7]);
const colors = [[255, 40, 40], [60, 255, 80], [80, 160, 255], [255, 160, 30]];
for (const [txt, kind, expect] of cases) for (const italic of [0, 0.15]) {
  const img = render(txt, { W: 90 + txt.length * 70, color: colors[tot % 4], italic });
  const r = o.readBoard(img, { corners, zones: [{ id: 'z', kind, ...full }] }).results.z;
  const got = kind === 'clock' ? (r.value && Math.round(r.value.seconds * 10) / 10) : r.value;
  tot++; if (got === expect) ok++; else console.log('ÉCHEC', JSON.stringify(txt), 'italique', italic, '->', r.text, JSON.stringify(r.value), r.digits.map((d) => d.segs).join('|'));
}
console.log(`Synthétique : ${ok}/${tot}`);
// « 10:0 » : il manque un chiffre. Ne rien lire vaut mieux qu'un chrono faux à l'antenne.
const court = o.readBoard(render('10:0', { W: 370 }), { corners, zones: [{ id: 'z', kind: 'clock', ...full }] }).results.z;
if (court.value !== null) { ok--; console.log('ÉCHEC « 10:0 » lu', JSON.stringify(court.value)); }

// ---------- Détection automatique : qui est qui, sur des tableaux de toutes sortes ----------
// [texte, x, y, hauteur, couleur] en millièmes du tableau
const RED = [255, 50, 50], JAU = [255, 200, 40], VER = [70, 255, 90], BLEU = [90, 150, 255], BLANC = [255, 255, 255];
const tableaux = {
  'Basket, chrono en haut': [{ home: 102, away: 98, period: 3, clock: 599 }, ['9:59', 340, 40, 300, JAU], ['102', 40, 380, 300, RED], ['98', 730, 380, 300, RED], ['3', 465, 430, 200, VER], ['4', 150, 760, 190, JAU], ['5', 800, 760, 190, JAU]],
  'Basket, premier panier': [{ home: 2, away: 0, period: 1, clock: 600 }, ['10:00', 310, 40, 300, JAU], ['2', 130, 380, 300, RED], ['0', 790, 380, 300, RED], ['1', 465, 430, 200, VER], ['0', 150, 760, 190, JAU], ['1', 800, 760, 190, JAU]],
  'Basket, fautes aussi hautes que les scores': [{ home: 66, away: 73, period: 4, clock: 65 }, ['66', 60, 40, 280, RED], ['73', 740, 40, 280, RED], ['4', 465, 60, 200, VER], ['1;05', 340, 420, 300, BLEU], ['5', 110, 460, 280, JAU], ['6', 800, 460, 280, JAU]],
  'Basket, dernières secondes': [{ home: 88, away: 87, period: 4, clock: 8.4 }, ['8.4', 400, 40, 300, JAU], ['88', 60, 380, 300, RED], ['87', 740, 380, 300, RED], ['4', 465, 430, 200, VER]],
  'Deux-points éteints': [{ home: 66, away: 73, period: 2, clock: 599 }, ['959', 370, 40, 300, JAU], ['66', 60, 380, 300, RED], ['73', 740, 380, 300, RED], ['2', 465, 430, 200, VER]],
  'Foot': [{ home: 2, away: 1, clock: 2700 }, ['45:00', 290, 40, 330, JAU], ['2', 140, 480, 400, RED], ['1', 760, 480, 400, RED]],
  'Rugby, chrono en bas': [{ home: 24, away: 17, clock: 3751 }, ['24', 60, 60, 400, RED], ['17', 690, 60, 400, RED], ['62:31', 290, 600, 330, JAU]],
  'Hand': [{ home: 31, away: 29, period: 2, clock: 1798 }, ['29:58', 310, 40, 300, JAU], ['31', 60, 420, 330, RED], ['29', 730, 420, 330, RED], ['2', 465, 480, 210, VER]],
  'LED blanches': [{ home: 45, away: 52, period: 3, clock: 599 }, ['9:59', 340, 40, 300, BLANC], ['45', 60, 380, 300, BLANC], ['52', 740, 380, 300, BLANC], ['3', 465, 430, 200, BLANC]],
};
const plateau = (textes) => {
  const W = 900, H = 506, data = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) { data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 14; data[i * 4 + 3] = 255; }
  for (const [t, x, y, h, color] of textes) {
    const hh = Math.round(h * H / 1000), g = render(t, { W: Math.round(hh * (0.35 + 0.62 * t.length)), H: hh, color, italic: 0.06, ghost: 0, dots: false, noise: 0, gap: 0.3 }), X = Math.round(x * W / 1000), Y = Math.round(y * H / 1000);
    for (let b = 0; b < g.h; b++) for (let a = 0; a < g.w; a++) { if (X + a >= W || Y + b >= H) continue; const p = ((Y + b) * W + X + a) * 4, q = (b * g.w + a) * 4; for (let c = 0; c < 3; c++) data[p + c] = Math.max(data[p + c], g.data[q + c]); }
  }
  return { w: W, h: H, data };
};
// Sport avec fautes d'équipe : la paire de compteurs, et rien quand il n'y en a pas (foot, hand, un seul chiffre de score...)
const fautes = { 'Basket, chrono en haut': '4 5', 'Basket, premier panier': '0 1', 'Basket, fautes aussi hautes que les scores': '5 6' };
let rate = 0;
for (const [nom, [attendu, ...textes]] of Object.entries(tableaux)) {
  const board = plateau(textes), found = o.autoDetect(board), lu = {};
  for (const f of found) if (f.guess !== 'none') { const r = o.analyzeZone(board, { ...f.zone, kind: f.guess === 'clock' ? 'clock' : 'score' }); lu[f.guess] = f.guess === 'clock' ? (r.value && Math.round(r.value.seconds * 10) / 10) : r.value; }
  const bon = Object.keys({ ...attendu, ...lu }).every((k) => attendu[k] === lu[k]);
  if (!bon) { rate++; console.log('ÉCHEC', nom, 'attendu', JSON.stringify(attendu), 'deviné', JSON.stringify(lu)); }
  const avec = o.autoDetect(board, { fouls: true }), qui = (l, id) => (l.find((f) => f.guess === id) || {}).text || '', paire = `${qui(avec, 'homeFouls')} ${qui(avec, 'awayFouls')}`.trim();
  if (paire !== (fautes[nom] || '') || ['home', 'away', 'period', 'clock'].some((id) => qui(avec, id) !== qui(found, id))) { rate++; console.log('ÉCHEC fautes', nom, 'attendu', fautes[nom] || 'aucune', 'trouvé', paire || 'aucune'); }
}
console.log(`Détection automatique : ${Object.keys(tableaux).length - rate}/${Object.keys(tableaux).length} tableaux`);
process.exitCode = ok === tot && !rate ? 0 : 1;
