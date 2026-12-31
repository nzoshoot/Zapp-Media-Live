'use strict';
// ZAPP MEDIA LIVE — refait la lecture à partir de l'image que l'appli a préparée (Erreurs de lecture, puis Envoyer).
//   node outils/relire.js <image> [dossier]     toute image que ffmpeg sait ouvrir ; [dossier] : y range chaque tableau et son réglage
// Le code carré porte le réglage de la salle et la place de chaque tableau : la lecture se refait telle qu'elle était, puis se corrige.
const fs = require('fs'), path = require('path'), zlib = require('zlib'), { execFileSync } = require('child_process');
const ocr = require('../src/ocr'), jsQR = require('jsqr');

function code(img) {
  const lit = (i) => { const c = jsQR(new Uint8ClampedArray(i.data.buffer, i.data.byteOffset, i.data.length), i.w, i.h, { inversionAttempts: 'dontInvert' }); return c && c.binaryData.length ? Buffer.from(c.binaryData) : null; };
  const c = lit(img); if (c) return c; for (const net of auNet(img)) { const d = lit(net); if (d) return d; } throw new Error('Code carré introuvable sur cette image');
}
// Une messagerie a pu réduire l'image : des cases de deux ou trois points, que jsQR compte mal. Notre code est toujours droit, sur un carré blanc : ses cases se comptent ici, puis se redessinent en grand
function* auNet({ w, h, data }) {
  const ton = (x, y) => data[4 * (y * w + x) + 1], bandes = [], pareil = (a, b) => Math.abs(a.x - b.x) < 3 && Math.abs(a.l - b.l) < 4;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = x; while (x < w && ton(x, y) > 128) x++; if (x - a > 100) bandes.push({ y, x: a, l: x - a }); }
  for (const haut of bandes) {
    if (bandes.some((b) => b.y === haut.y - 1 && pareil(b, haut)) || !bandes.some((b) => Math.abs(b.y + 1 - haut.y - haut.l) < 4 && pareil(b, haut))) continue; // le haut d'un carré, dont voici le bas
    let mieux = { note: 0 };
    for (let n = 21; n <= 177 && haut.l / (n + 8) > 1.5; n += 4) {
      const pas = haut.l / (n + 8), noir = (x, y) => ton(Math.round(haut.x + (x + 4.5) * pas - 0.5), Math.round(haut.y + (y + 4.5) * pas - 0.5)) < 128; let bon = 0, tout = 0;
      const doit = (x, y, v) => { tout++; if (noir(x, y) === v) bon++; }; for (let i = 8; i < n - 8; i++) { doit(i, 6, i % 2 === 0); doit(6, i, i % 2 === 0); } // les deux règles graduées du code : une case sur deux
      for (const [X, Y] of [[0, 0], [n - 7, 0], [0, n - 7]]) for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) { const r = Math.max(Math.abs(x - 3), Math.abs(y - 3)); doit(X + x, Y + y, r !== 2); } // ses trois repères
      if (bon / tout > mieux.note) mieux = { note: bon / tout, n, noir };
    }
    if (mieux.note < 0.9) continue; const { n, noir } = mieux, C = 4 * (n + 8), d = Buffer.alloc(4 * C * C, 255); for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) { const i = (x >> 2) - 4, j = (y >> 2) - 4; if (i >= 0 && j >= 0 && i < n && j < n && noir(i, j)) d.fill(0, 4 * (y * C + x), 4 * (y * C + x) + 3); } yield { w: C, h: C, data: d };
  }
}
// img : { w, h, data } en RVBA. → { version, vues: [{ champ, lu, mis, relu, textes, tableau, coins, zones }] }
function relire(img) {
  const d = JSON.parse(zlib.inflateRawSync(code(img)).toString()), k = img.w / d.w; // une messagerie a pu réduire l'image
  return { version: d.b, vues: d.i.map((e) => {
    const [x, y, w, h] = e.r.map((v) => v * k), tableau = ocr.crop(img, { x: x / img.w, y: y / img.h, w: w / img.w, h: h / img.h }), zones = d.s[e.s], base = { champ: e.f, lu: e.l, mis: e.m, avant: e.t, tableau, coins: e.c, zones };
    if (!zones) return { ...base, relu: undefined, textes: {} }; // réglage trop lourd pour tenir : l'image seule
    const r = ocr.readBoard(tableau, { corners: e.c, zones }).results, v = r[e.f] || {}; return { ...base, relu: v.ok ? v.value : null, textes: Object.fromEntries(Object.entries(r).map(([f, t]) => [f, t.ok ? t.text : ''])) };
  }) };
}
function ouvre(f) {
  const [w, h] = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f]).toString().trim().split(',').map(Number);
  return { w, h, data: execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 1 << 28 }) };
}
module.exports = { relire, ouvre, code };

if (require.main === module) {
  const [, , f, dossier] = process.argv; if (!f) { console.log('node outils/relire.js <image> [dossier]'); process.exit(1); }
  const r = relire(ouvre(f)), dit = (v) => (v === undefined ? 'réglage absent' : v === null ? 'pas lu' : v); console.log(`Version ${r.version}, ${r.vues.length} tableau(x)`);
  r.vues.forEach((v, i) => {
    console.log(`${i + 1}. ${v.champ} : lu ${dit(v.lu)}, relu ${dit(v.relu)}, vrai ${v.mis}   ${JSON.stringify(v.textes)}`);
    if (dossier) { fs.mkdirSync(dossier, { recursive: true }); fs.writeFileSync(path.join(dossier, `${i + 1}.jpg`), ocr.encodeJpeg(v.tableau, 95)); fs.writeFileSync(path.join(dossier, `${i + 1}.json`), JSON.stringify({ corners: v.coins, zones: v.zones, champ: v.champ, vrai: v.mis }, null, 1)); }
  });
}
