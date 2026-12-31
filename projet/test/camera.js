// Outils des tests de repérage : une salle réglée avec sa photo, une caméra posée n'importe où, et à combien d'un tableau s'est-on trompé ?
const o = require('../src/ocr'), g = require('./gymnase'), rep = require('../src/reperage');
const FMT = 16 / 9, tout = (gen) => { let r; do r = gen.next(); while (!r.done); return r.value; };
const E = (home, away, period, clock, homeFouls = '', awayFouls = '') => ({ home, away, period, clock, homeFouls, awayFouls });
const AVANT = E('0', '0', '1', '10:00'), MATCH = [E('66', '73', '4', '4:12', '4', '1'), E('12', '9', '1', '6:47', '2'), E('31', '34', '2', '0:33', '1', '3'), E('88', '71', '4', '31.4', '4', '4'), E('0', '0', '1', '10:00')];
const photo = (nom, e, coins, salle, plus = {}) => o.decodeJpeg(Buffer.from(o.encodeJpeg(g.camera(g.tableau(e, g.FORMES[nom]), { coins, mur: g.mur(salle), ...plus }), 88)));
const large = (c) => (Math.hypot(c[1][0] - c[0][0], (c[1][1] - c[0][1]) / FMT) + Math.hypot(c[2][0] - c[3][0], (c[2][1] - c[3][1]) / FMT)) / 2;
const ecart = (c, vrai) => Math.max(...c.map(([x, y], i) => Math.hypot(x - vrai[i][0], (y - vrai[i][1]) / FMT))) / large(vrai) * 100; // le coin le plus mal placé, en % de la largeur du tableau
const dedans = (c) => c.every(([x, y]) => x > 0.01 && x < 0.99 && y > 0.01 && y < 0.99);
// une place dans la salle : presque de face ou de côté, de près ou de loin, jamais tout à fait droite
function ailleurs(r) { for (;;) { const a = (x, y) => x + r() * (y - x), c = g.place({ angle: a(-28, 28), haut: a(4, 18), large: a(0.32, 0.72), cx: a(0.42, 0.58), cy: a(0.4, 0.56), roulis: a(-2, 2) }); if (dedans(c)) return c; } }
// une salle réglée : la photo du réglage, ses 4 coins, les cadres des chiffres avec leurs lignes
function reglee(nom, salle, coins, e = AVANT) {
  const im = photo(nom, e, coins, salle, { graine: salle }), board = o.warp(im, coins), zones = g.cadres(g.FORMES[nom], e), appris = o.apprend(board, zones); for (const z of zones) Object.assign(z, appris[z.id]);
  return { im, coins, zones, modele: rep.modele(im, coins, zones) };
}
// ce que l'appli lirait une fois le tableau retrouvé : { juste, faux, rate }
function lit(im, coins, s, e) { const { results: l } = o.readBoard(im, { corners: coins, zones: s.zones }), n = { juste: 0, faux: 0, rate: 0 }; for (const z of s.zones) { const r = l[z.id], veut = e[z.field].replace(/[:.]/, ''); n[!r.ok ? 'rate' : r.text === veut ? 'juste' : 'faux']++; } return n; }
const jour = (r) => ({ lumiere: 1.2 + r() * 0.6, voile: r() * 15, flou: 1 + (r() * 2 | 0), parallaxe: [(r() - 0.5) * 0.08, (r() - 0.5) * 0.06] });

// la caméra poussée : de côté, un peu tournée, un peu zoomée. force : 1, un coup ordinaire
const pousse = (coins, r, force) => { const a = () => (r() * 2 - 1) * force, cx = coins.reduce((t, c) => t + c[0], 0) / 4, cy = coins.reduce((t, c) => t + c[1], 0) / 4, z = 1 + a() * 0.04, q = a() * 0.02, dx = a() * 0.04, dy = a() * 0.04; return coins.map(([x, y]) => { const X = (x - cx) * z, Y = (y - cy) * z / FMT; return [cx + dx + X * Math.cos(q) - Y * Math.sin(q), cy + dy + (X * Math.sin(q) + Y * Math.cos(q)) * FMT]; }); };
// quatre salles déjà réglées : deux tableaux avec des inscriptions, deux sans
const quatre = () => ['gymnase', 'trois', 'compact', 'ligne'].map((nom, k) => ({ nom, salle: 40 + k, ...reglee(nom, 40 + k, g.place({ angle: 10 - 6 * k, haut: 8, large: 0.42 + 0.06 * k, roulis: 1 })) }));
// Ce que voit une petite caméra, posé dans l'image d'OBS (1920 de large) : loin, au milieu d'un mur, ou agrandi pour la remplir. im(k) : l'image k → { image(k), coins(c) }
const L = 1920, H = 1080, FONDS = {};
function loin(im, { x0 = 640, y0 = 280, salle = 3 } = {}) {
  if (!FONDS[salle]) { const m = g.mur(salle), d = FONDS[salle] = new Uint8ClampedArray(L * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < L; x++) { const i = ((y * 750 / H | 0) * 1200 + (x * 1200 / L | 0)) * 3, k = (y * L + x) * 4; for (let c = 0; c < 3; c++) d[k + c] = m[i + c]; d[k + 3] = 255; } }
  const image = (k) => { const a = im(k), d = new Uint8ClampedArray(FONDS[salle]); let s = k * 7919 + 1; for (let i = 0; i < d.length; i += 4) { s = (Math.imul(s, 1103515245) + 12345) >>> 0; const n = ((s >>> 16) % 13) - 6; d[i] += n; d[i + 1] += n; d[i + 2] += n; } for (let y = 0; y < a.h; y++) d.set(a.data.subarray(y * a.w * 4, (y + 1) * a.w * 4), ((y + y0) * L + x0) * 4); return { w: L, h: H, data: d }; };
  return { image, coins: (c, { w, h } = im(1)) => c.map(([x, y]) => [(x * w + x0) / L, (y * h + y0) / H]) };
}
function agrandi(im) { // une petite caméra que OBS étire sur tout l'écran
  return { coins: (c) => c, image: (k) => { const a = im(k), s = L / a.w, h = Math.round(a.h * s), z = new Uint8ClampedArray(L * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < L; x++) { const X = Math.min(a.w - 1.01, x / s), Y = Math.min(a.h - 1.01, y / s), i = X | 0, j = Y | 0, fx = X - i, fy = Y - j; for (let c = 0; c < 4; c++) { const p = (j * a.w + i) * 4 + c; z[(y * L + x) * 4 + c] = (a.data[p] * (1 - fx) + a.data[p + 4] * fx) * (1 - fy) + (a.data[p + a.w * 4] * (1 - fx) + a.data[p + a.w * 4 + 4] * fx) * fy; } } return { w: L, h, data: z }; } };
}
module.exports = { loin, agrandi, E, AVANT, MATCH, photo, large, ecart, dedans, ailleurs, reglee, lit, jour, pousse, quatre, tout };
