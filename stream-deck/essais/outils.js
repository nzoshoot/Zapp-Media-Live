'use strict';
// Le squelette commun des essais : compte les réussites, garde des photos du Stream Deck, écrit un bilan court.
const zlib = require('zlib'), { decor, dodo, attends } = require('./scene'), { photo } = require('./photo'), V = require('./ou').VUES;
async function essai(nom, base, options, corps) {
  let bon = 0; const rates = [], vues = [], debut = Date.now();
  const dit = (ok, n, plus = '') => { if (ok) bon++; else rates.push(n + '  ' + plus); };
  const voit = async (n, f, ms = 4000) => { try { await attends(f, ms, n); dit(true, n); await dodo(50); } catch (e) { dit(false, n, e.message); } };
  const D = await decor({ base, node: process.env.NODE24 || process.execPath, ...options }), E = () => D.E, garde = async (n, ms = 300) => { await dodo(ms); vues.push([n, D.touches.slice()]); };
  if (!options.ferme) await D.ouvreAppli(); await D.lance(); if (!options.sansProfil) { D.profil(); await attends(() => D.touches.every(Boolean) && (options.ferme || D.images.get('c0').n > 1), 6000, 'images'); await dodo(400); }
  try { await corps({ D, E, dit, voit, garde, dodo, attends }); } catch (e) { rates.push('arrêt : ' + e.stack); }
  const err = D.journal.filter((m) => !(options.attendus || []).some((r) => r.test(m))).concat(D.sortie ? [D.sortie] : []); dit(!err.length, 'aucune erreur dans l’extension', err.join(' | ').slice(0, 1500));
  if (vues.length && !process.env.SANS_PHOTO) await photo(vues, V + nom + '.png', { colonnes: 3 }); await D.arrete();
  console.log(`ESSAI ${nom} : ${bon} ok, ${rates.length} ko, ${Math.round((Date.now() - debut) / 1000)} s`); for (const r of rates) console.log('  KO  ' + r); process.exit(rates.length ? 1 : 0);
}
function pixel(png, x, y) { // la couleur d'un point d'une touche
  let p = 8, w = 0, n = 4; const L = []; while (p < png.length) { const t = png.readUInt32BE(p), nom = png.toString('latin1', p + 4, p + 8), d = png.subarray(p + 8, p + 8 + t); if (nom === 'IHDR') { w = d.readUInt32BE(0); n = { 2: 3, 6: 4 }[d[9]]; } if (nom === 'IDAT') L.push(d); p += 12 + t; }
  const b = zlib.inflateSync(Buffer.concat(L)), l = w * n + 1, X = x * w / 144 | 0, Y = y * w / 144 | 0; let haut = Buffer.alloc(l), r = null;
  for (let j = 0; j <= Y; j++) { r = Buffer.from(b.subarray(j * l, j * l + l)); for (let i = 1; i < l; i++) { const g = i > n ? r[i - n] : 0, u = haut[i], v = i > n ? haut[i - n] : 0, a = g + u - v, q = [0, g, u, (g + u) >> 1, Math.abs(a - g) <= Math.abs(a - u) && Math.abs(a - g) <= Math.abs(a - v) ? g : Math.abs(a - u) <= Math.abs(a - v) ? u : v][r[0]]; r[i] = (r[i] + q) & 255; } haut = r; }
  return [...r.subarray(1 + X * n, 1 + X * n + 3)];
}
const loin = (a, h) => Math.max(...[1, 3, 5].map((i, k) => Math.abs(a[k] - parseInt(h.slice(i, i + 2), 16))));
module.exports = { essai, dodo, attends, pixel, loin, NOIR: null };
