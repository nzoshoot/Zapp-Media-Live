// Mode Apprentissage : on apprend une police (ici chiffres pleins, non segmentés) puis on lit des nombres.
const o = require('../src/ocr');
const { render } = require('./synthetic');
const corners = [[0, 0], [1, 0], [1, 1], [0, 1]];
const zone = { id: 'z', kind: 'score', mode: 'learned', shear: 0, x: 0, y: 0, w: 1, h: 1, samples: [] };
// apprentissage : chaque chiffre montré 2 fois (comme pendant l'échauffement)
for (const t of ['01', '23', '45', '67', '89', '10', '32', '54', '76', '98']) {
  const r = o.readBoard(render(t, { W: 260, dots: false, italic: 0.05, color: [255, 200, 40] }), { corners, zones: [zone] }).results.z;
  r.digits.forEach((d, i) => zone.samples.push({ digit: Number(t[i]), f: d.feat }));
}
let ok = 0, tot = 0;
for (let n = 0; n < 100; n++) {
  const t = String(n).padStart(2, '0');
  const r = o.readBoard(render(t, { W: 260, dots: false, italic: 0.05, color: [255, 200, 40] }), { corners, zones: [zone] }).results.z;
  tot++; if (r.value === n) ok++; else console.log('ÉCHEC', t, '->', r.text);
}
console.log(`Apprentissage : ${ok}/${tot} (${zone.samples.length} échantillons appris)`);
process.exitCode = ok === tot ? 0 : 1;
