'use strict';
// Lire un tableau trait par trait, sans couleur ni seuil : pour les tableaux de mauvaise qualité, que la couleur ne suffit pas à lire (voir « detecte » dans ocr.js), et pour les cadres posés à la main.
// Un chiffre à LED, ce sont 7 traits à des places connues. Chacun est comparé au creux du chiffre, puis à ce qu'il vaut d'habitude, éteint et allumé.
// Les pastilles peuvent être blanches, délavées, éteintes mais visibles, ou barrées par une corde : tant que les traits allumés brillent plus que les autres, le chiffre se lit. Au moindre doute, rien.
const KS = [...'abcdefg'], SEG = { 0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' }, CH = [...'0123456789 '];
// Les dessins possibles d'un chiffre. prix : les variantes plus rares (6 et 9 sans leur barre, 7 avec un trait de plus)
const DESSINS = [...Object.entries(SEG).map(([ch, t]) => [t, ch, 0]), ['cdefg', '6', 3], ['abcf', '7', 3], ['abcfg', '9', 3], ['', ' ', 0]].map(([t, ch, prix]) => ({ on: KS.map((z) => t.includes(z)), n: t.length, ch, rang: CH.indexOf(ch), prix }));
const EP = 0.1; // épaisseur d'un trait, en part de la hauteur du chiffre
const milieu = (l) => [...l].sort((a, b) => a - b)[l.length >> 1], bout = (l) => l[l.length - 1], moy = (l) => l.reduce((a, b) => a + b, 0) / l.length, arr = (v, n = 5) => +v.toFixed(n), borne = (v, a, b) => Math.max(a, Math.min(b, v)), proche = (l, v) => l.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
const serres = (G) => G.x.some((x, i) => i && x - G.x[i - 1] < G.l + 0.07 * G.h); // deux chiffres ne se touchent jamais (de 0,12 à 0,5 fois leur hauteur entre deux) : sinon « 1 » et « 3 » collés feraient un « 8 »
const net = (t) => /[02345689]/.test(t); // au moins un chiffre qui montre les deux côtés de sa case

// ---------- L'image : la somme des trois couleurs ----------
// Une petite LED prend toutes les couleurs sur un capteur ordinaire ; leur somme, elle, ne ment pas
const DEJA = new WeakMap();
function lumiere(b) { if (b.v) return b; let r = DEJA.get(b); if (r) return r; const n = b.w * b.h, v = new Float32Array(n), d = b.data; for (let i = 0; i < n; i++) v[i] = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 3; DEJA.set(b, r = { w: b.w, h: b.h, v: fond(v, b.w, b.h) }); return r; }
// De tout près, on voit les LED une par une et le noir entre elles : chaque point prend alors la moyenne de ses voisins. Mesuré, l'écart à cette moyenne, en part du contraste : 0,01 à 0,04 sur un mauvais tableau, jusqu'à 0,09 par une bonne caméra, 0,09 à 0,2 de tout près
function fond(v, w, h) {
  const H = new Uint32Array(257); for (let i = 0; i < v.length; i++) H[v[i] | 0]++; let s = 0, med = 0, haut = 0; for (let x = 0; x < 256; x++) { s += H[x]; if (s <= 0.5 * v.length) med = x; if (s <= 0.995 * v.length) haut = x; }
  const f = fondu(v, w, h), c = haut - med; let a = 0, n = 0; for (let i = 0; i < v.length; i++) if (v[i] > med + 0.25 * c) { a += Math.abs(v[i] - f[i]); n++; } return a > 0.075 * c * n ? f : v;
}
function fondu(v, w, h) {
  const t = new Float32Array(w * h), r = new Float32Array(w * h); for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) t[i] = v[i] + v[x ? i - 1 : i] + v[x < w - 1 ? i + 1 : i];
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) r[i] = (t[i] + t[y ? i - w : i] + t[y < h - 1 ? i + w : i]) / 9; return r;
}
function lum({ w, h, v }, x, y) { const X = Math.max(0, Math.min(w - 1.001, x - 0.5)), Y = Math.max(0, Math.min(h - 1.001, y - 0.5)), i = X | 0, j = Y | 0, fx = X - i, fy = Y - j, o = j * w + i; return (v[o] * (1 - fx) + v[o + 1] * fx) * (1 - fy) + (v[o + w] * (1 - fx) + v[o + w + 1] * fx) * fy; }

// ---------- Une case ----------
// Une grille G { x : [milieu de chaque case], y : milieu de la ligne à la première, b : sa pente, l, h : taille d'un chiffre, p : son penchant }
const caseDe = (G, x) => ({ x, y: G.y + G.b * (x - G.x[0]), l: G.l, h: G.h, p: G.p });
const PLACES = new Map(); // où regarder dans une case de largeur q (en part de sa hauteur) : [écart au milieu, hauteur de -0,5 à 0,5]
function places(q) {
  const cle = Math.round(q * 100); if (PLACES.has(cle)) return PLACES.get(cle); q = cle / 100; const g = q / 2, r = {}, bande = [-0.05, -0.025, 0, 0.025, 0.05], D = g - EP / 2, H = -0.5 + 1.1 * EP, M = 0.6 * EP;
  const ligne = (v) => [...Array(9)].map((_, i) => [-g + 1.3 * EP + (q - 2.6 * EP) * i / 8, v]), hor = (v) => bande.flatMap((t) => ligne(v + t)), ver = (u, v0, v1) => bande.flatMap((t) => [...Array(9)].map((_, i) => [u + t, v0 + (v1 - v0) * i / 8]));
  const plein = (u0, u1, v0, v1) => [...Array(27)].map((_, i) => (u0 === u1 ? [u0 + ((i % 3) - 1) * EP / 3, v0 + (v1 - v0) * ((i / 3 | 0) + 0.5) / 9] : [u0 + (u1 - u0) * ((i / 3 | 0) + 0.5) / 9, v0 + ((i % 3) - 1) * EP / 3])), C = g - 0.6 * EP, B = 0.5 - EP / 2, V = 0.5 - 0.6 * EP, W = 0.3 * EP; r.plein = [plein(-C, C, -B, -B), plein(D, D, -V, -W), plein(D, D, W, V), plein(-C, C, B, B), plein(-D, -D, W, V), plein(-D, -D, -V, -W), plein(-C, C, 0, 0)]; // chaque trait en entier, d'un bout à l'autre
  r.traits = [hor(-0.5 + EP / 2), ver(D, H, -M), ver(D, M, -H), hor(0.5 - EP / 2), ver(-D, M, -H), ver(-D, H, -M), hor(0)]; r.haut = [ligne(-0.355), ligne(-0.58)]; r.bas = [ligne(0.355), ligne(0.58)];
  const creux = (v0, v1) => [...Array(25)].map((_, i) => [(q - 2 * EP - 0.24 * q) * ((i % 5) / 4 - 0.5), v0 + (v1 - v0) * (i / 5 | 0) / 4]); r.creux = [...creux(-0.5 + EP + 0.07, -EP / 2 - 0.07), ...creux(EP / 2 + 0.07, 0.5 - EP - 0.07)];
  r.tour = [...Array(12)].flatMap((_, i) => [[-g - 1.3 * EP, i / 11 - 0.5], [g + 1.3 * EP, i / 11 - 0.5], [q * (i / 11 - 0.5), -0.63], [q * (i / 11 - 0.5), 0.63]]);
  r.debout = [[1, D, -1, 0], [5, -D, -1, 0], [2, D, 1, 3], [4, -D, 1, 3]].map(([z, u, s, barre]) => ({ z, barre, ...Object.fromEntries([['coude', 0.56], ['nu', 0.505], ['fin', 0.4]].map(([k, v]) => [k, [-0.02, 0, 0.02].map((t) => [u, s * v + t])])) })); // juste après le bout d'un trait debout : avec une barre au bout, ou nu
  PLACES.set(cle, r); return r;
}
const clair = (im, c, P) => { let s = 0; for (let i = 0; i < P.length; i++) { const u = P[i][0], v = P[i][1]; s += lum(im, c.x + (u - c.p * v) * c.h, c.y + v * c.h); } return s / P.length; };
// Chaque trait par rapport au creux : { fond, v : [a … g] }. haut, bas : une barre plus haut ou plus bas que sa place, quand la case n'est pas encore bien posée
function mesure(im, c, cherche) { const P = places(c.l / c.h), fond = clair(im, c, P.creux), m = { fond, v: P.traits.map((p) => clair(im, c, p) - fond) }; if (cherche) for (const k of ['haut', 'bas']) m[k] = Math.max(...P[k].map((l) => clair(im, c, l))) - fond; return m; }
// Ce qui traverse le tableau (une corde, un câble, un reflet) : une ligne fine et claire, vue des deux côtés du chiffre. Elle continue tout droit entre les deux : on sait donc ce qu'elle éclaire de chaque trait, même quand elle passe juste à côté
const PAS = 0.025, RANGS = 69, HAUT0 = -0.85, COTES = [new Float64Array(RANGS), new Float64Array(RANGS)], T1 = new Float64Array(RANGS), T2 = new Float64Array(RANGS), LA = new Float64Array(RANGS + 1); // appelée des milliers de fois par cadre : écrite pour aller vite
// Le plus petit (s = 1) ou le plus grand (s = -1) des neuf rangs autour de chacun
function neuf(l, r, s) {
  for (let i = 0; i < RANGS; i++) { let m = l[i]; if (i && s * l[i - 1] < s * m) m = l[i - 1]; if (i < RANGS - 1 && s * l[i + 1] < s * m) m = l[i + 1]; T1[i] = m; }
  for (let i = 0; i < RANGS; i++) { const a = T1[i < 3 ? 0 : i - 3], b = T1[i > RANGS - 4 ? RANGS - 1 : i + 3]; let m = T1[i]; if (s * a < s * m) m = a; if (s * b < s * m) m = b; r[i] = m; }
}
function cote(im, c, s, q, r) {
  for (let i = 0; i < RANGS; i++) { const v = HAUT0 + PAS * i, x = c.x - c.p * v * c.h, y = c.y + v * c.h; r[i] = (lum(im, x + s * (q + 0.06) * c.h, y) + lum(im, x + s * (q + 0.1) * c.h, y) + lum(im, x + s * (q + 0.14) * c.h, y)) / 3; }
  neuf(r, T2, 1); neuf(T2, T2, -1); // ce qui est plus large qu'une corde (le chiffre d'à côté, une lettre) ne compte pas
  for (let i = 0; i < RANGS; i++) r[i] -= T2[i]; T1.set(r); T1.sort(); const grain = T1[RANGS >> 1]; for (let i = 0; i < RANGS; i++) r[i] = r[i] > grain ? r[i] - grain : 0;
}
function traverse(im, c) {
  const q = c.l / c.h / 2, U = q + 0.1, [A, B] = COTES; cote(im, c, -1, q, A); cote(im, c, 1, q, B);
  let mieux = 0, K = 0; for (let k = -4; k <= 4; k++) { let s = 0; for (let i = 4; i < RANGS - 4; i++) { const a = A[i - k], b = B[i + k], x = a < b ? a : b; s += x * x; } if (s > mieux) { mieux = s; K = k; } }
  if (!mieux) return [0, 0, 0, 0, 0, 0, 0]; for (let i = 4; i < RANGS - 4; i++) LA[i] = Math.min(A[i - K], B[i + K]);
  const penche = K * PAS / U; return places(c.l / c.h).traits.map((p) => { let s = 0; for (let n = 0; n < p.length; n++) { const f = (p[n][1] - penche * p[n][0] - HAUT0) / PAS, i = Math.floor(f); if (i >= 0 && i < RANGS) s += LA[i] * (i + 1 - f) + LA[i + 1] * (f - i); } return s / p.length; });
}

// ---------- Ce qui est écrit ----------
// A : la lumière d'un trait allumé, e : ce qu'il en reste sur un trait éteint. Les mêmes pour tout un nombre.
// att : ce qu'on attend de chaque trait { n, sn : éteint, a, sa : allumé (et leur flou), r : ce qui traverse à cet endroit, en lumière, p : le prix d'une surprise s'il est éteint }
// Allumées, les barres couchées ressortent un peu plus que les traits debout : mesuré sur une vraie photo (1,1 et 0,9) comme sur les bons tableaux (1,03 et 0,98). Une barre du milieu à 0,75 est donc éteinte
const ALLUME = [1.07, 0.95, 0.96, 1.07, 0.92, 0.92, 1.1], FLOU = 0.14;
const PLAFOND = 12, NEUF = (r, q) => ({ n: 0, sn: 0.13, a: ALLUME[q], sa: FLOU, r, p: PLAFOND }), AL = new Float64Array(7), ET = new Float64Array(7);
function prix(m, att, A, e, out) {
  for (let q = 0; q < 7; q++) { const x = m.v[q] / A, t = att[q], r = t.r / A, za = (x - t.a) / t.sa, ze = (x - e - Math.max(t.n, 0.9 * r)) / (t.sn + 0.15 * Math.min(1, r)); AL[q] = Math.min(PLAFOND, (za > 0 ? 0.25 : 0.5) * za * za); ET[q] = Math.min(t.p, (ze < 0 ? 0.25 : 0.5) * ze * ze); }
  const trop = (k, q) => (m[k] > 0.55 * A && m[k] > m.v[q] ? Math.min(PLAFOND, 0.5 * ((m[k] / A - e) / 0.13) ** 2) : 0), haut = m.haut === undefined ? 0 : trop('haut', 0), bas = m.haut === undefined ? 0 : trop('bas', 3);
  out.fill(99); for (const D of DESSINS) { let s = D.prix + (D.on[0] ? 0 : haut) + (D.on[3] ? 0 : bas); for (let q = 0; q < 7; q++) s += D.on[q] ? AL[q] : ET[q]; if (s < out[D.rang]) out[D.rang] = s; }
}
const PRIX = [...Array(8)].map(() => new Float64Array(11));
function mieux(P) { let a = 0, b = -1; for (let j = 1; j < 11; j++) if (P[j] < P[a]) a = j; for (let j = 0; j < 11; j++) if (j !== a && (b < 0 || P[j] < P[b])) b = j; return { ch: CH[a], note: -P[a], marge: P[b] - P[a], autre: CH[b] }; }
// On garde la lumière qui explique le mieux toutes les cases. As, Es : [[valeur, prix], …] → { t : le texte, l : [{ ch, note : 0, parfait, marge : ce qui le sépare du deuxième chiffre possible }], A, e, v, note, marge : les plus mauvaises }
function dechiffre(M, att, As, Es) {
  let best = null; for (const [A, pa] of As) for (const [e, pe] of Es) { let s = -pa - pe; for (let i = 0; i < M.length; i++) { const P = PRIX[i]; prix(M[i], att[i], A, e, P); let m = P[0]; for (let j = 1; j < 11; j++) if (P[j] < m) m = P[j]; s -= m; if (best && s < best.v) break; } if (!best || s > best.v) best = { v: s, A, e }; }
  if (!best) return null; const l = M.map((m, i) => { prix(m, att[i], best.A, best.e, PRIX[0]); return mieux(PRIX[0]); });
  return { ...best, l, t: l.map((c) => c.ch).join(''), note: Math.min(...l.map((c) => c.note)), marge: Math.min(...l.map((c) => c.marge)) };
}
const SOMBRES = [0.03, 0.1, 0.17, 0.24, 0.31, 0.38, 0.45].map((e) => [e, 0]);
const haute = (t) => /[0235689]/.test(t); // un chiffre au moins montre où sont le haut et le bas
function decouvre(im, G, sur) { // un nombre dont on ne sait encore rien. sur : sa hauteur est certaine, ce qui dépasse n'est pas à lui
  const M = G.x.map((x) => mesure(im, caseDe(G, x), !sur)), att = G.x.map((x) => traverse(im, caseDe(G, x)).map(NEUF)), As = new Set(); for (const f of M.flatMap((m) => m.v).sort((a, b) => b - a).slice(0, 14)) for (const k of [0.85, 1, 1.15]) As.add(Math.round(f * k * 2) / 2);
  const d = dechiffre(M, att, [...As].filter((A) => A >= 8).map((A) => [A, 0]), SOMBRES); return d && { ...d, m: M };
}

// La part des écarts de lumière d'un cadre R que dessinent les traits d'un nombre, allumés, et éteints (moins que ça) : de 0 à 1. Le bon nombre explique presque tout ; un « 0 » pris pour « 1 » et « 7 » laisse sa barre du bas sans explication
function region(im, x0, y0, x1, y1) { const pas = Math.max(1, 0.02 * (y1 - y0)); let n = 0, s = 0, q = 0; const l = []; for (let y = y0 + pas / 2; y < y1; y += pas) for (let x = x0 + pas / 2; x < x1; x += pas) { const v = lum(im, x, y); n++; s += v; q += v * v; l.push(v); } return { x0, y0, x1, y1, noir: l.sort((a, b) => a - b)[l.length >> 3], aire: (x1 - x0) * (y1 - y0), mo: s / n, va: Math.max(1, q / n - (s / n) ** 2) }; }
const chiffre = (ch) => DESSINS[Number(ch)].on;
function pesees(im, R, G) { // hors du cadre, c'est noir : un trait allumé ne s'y cache pas. Et ce qui traverse (une corde) n'est pas à lui
  const aires = KS.map((_, q) => EP * (q % 3 ? 0.5 - 0.9 * EP : G.l / G.h - 1.2 * EP) * G.h ** 2), P = places(G.l / G.h).plein;
  return { N: R.aire, va: R.va, aires, l: G.x.map((X) => { const c = caseDe(G, X), T = traverse(im, c); return P.map((p, q) => { let s = 0; for (let i = 0; i < p.length; i++) { const w = p[i][1], x = c.x + (p[i][0] - c.p * w) * c.h, y = c.y + w * c.h; s += x > R.x0 && x < R.x1 && y > R.y0 && y < R.y1 ? lum(im, x, y) : R.noir; } return (Math.max(Math.min(s / p.length, R.noir), s / p.length - T[q]) - R.mo) * aires[q]; }); }) };
}
function part({ N, va, aires, l }, t) {
  let a = 0, sa = 0, b = 0, sb = 0; for (let i = 0; i < l.length; i++) { const on = chiffre(t[i]); for (let q = 0; q < 7; q++) if (on[q]) { a += aires[q]; sa += l[i][q]; } else { b += aires[q]; sb += l[i][q]; } } // a, sa : l'aire allumée et sa lumière ; b, sb : éteinte
  const aa = a * (1 - a / N), bb = b * (1 - b / N), ab = -a * b / N, det = aa * bb - ab * ab, A = det > 0 ? (sa * bb - sb * ab) / det : sa / aa, e = det > 0 && A > 0 ? borne((sb * aa - sa * ab) / det / A, 0, 0.85) : 0, s = sa + e * sb;
  return A > 0 && s > 0 ? s * s / (aa + 2 * e * ab + e * e * bb) / N / va * (1 - 0.1 * e * e) : 0; // des traits éteints presque aussi clairs que les allumés : possible, mais moins probable
}
const explique = (im, R, G, t) => part(pesees(im, R, G), t), gain = (n) => n.r * (1 - 0.02 * n.t.length); // une case de plus doit vraiment apporter quelque chose
// Tout se décide avec cette seule règle, la place comme les chiffres : on part d'un nombre, et on l'améliore tant qu'un chiffre changé, une case glissée, ajoutée ou enlevée explique mieux le cadre
function* acheve(im, R, n, max, avis, dedans) {
  const lit = (G, t) => { const W = pesees(im, R, G); let r = part(W, t), bon = true; while (bon) { bon = false; for (let i = 0; i < t.length; i++) for (const ch of '0123456789') if (ch !== t[i]) { const u = t.slice(0, i) + ch + t.slice(i + 1), s = part(W, u); if (s > r + 1e-4) { r = s; t = u; bon = true; } } } return { G, t, r }; };
  const serre = (n) => { for (let i = 0; i < 4; i++) { const m = lit(cale(im, n.G, n.t, avis, R), n.t), fini = m.t === n.t; if (m.r > n.r || !i) n = m; if (fini) break; } return n; };
  if (serres(n.G)) n = { ...n, G: { ...n.G, l: Math.max(0.37 * n.G.h, Math.min(...n.G.x.slice(1).map((x, i) => x - n.G.x[i])) - 0.08 * n.G.h) } };
  let best = serre(lit(n.G, n.t)); yield;
  for (let tour = 0; tour < 5; tour++) {
    const { G, t } = best, k = t.length, u = G.l - EP * G.h, essais = [], W = pesees(im, R, G), autres = [], avec = (x, t) => { const g = { ...G, x, y: G.y + G.b * (x[0] - G.x[0]) }; if (dedans(g) && !serres(g)) essais.push(lit(g, t)); };
    for (let i = 0; i < k; i++) for (const d of [-u, u]) avec(G.x.map((x, j) => (j === i ? x + d : x)), t); // le côté allumé d'un « 1 » était peut-être l'autre côté d'un « 0 »
    if (k < max) for (let d = 1; d < 2.2; d += 0.1) { avec([G.x[0] - d * G.l, ...G.x], '8' + t); avec([...G.x, bout(G.x) + d * G.l], t + '8'); }
    if (k > 1) { avec(G.x.slice(1), t.slice(1)); avec(G.x.slice(0, -1), t.slice(0, -1)); }
    for (let i = 0; i < k; i++) for (const ch of '0123456789') if (ch !== t[i]) { const u = t.slice(0, i) + ch + t.slice(i + 1); autres.push({ G, t: u, r: part(W, u) }); } // un chiffre mal lu a mal placé la grille : chacun est essayé autrement, avec sa meilleure place à lui
    const tri = (l, n) => l.sort((a, b) => b.r - a.r).slice(0, n); let mieux = null; for (const e of [...tri(essais, 3), ...tri(autres, 3)]) { yield; const m = serre(e); if (dedans(m.G) && gain(m) > gain(mieux || best) * (mieux ? 1 : 1.01)) mieux = m; } if (!mieux) break; best = mieux;
  }
  return best;
}

// ---------- Poser la grille ----------
// Elle est bien posée quand les traits allumés sont tout entiers dessus, que les autres sont sombres, et qu'il n'y a rien autour. avis { p, q, A } : penchant et forme (largeur sur hauteur) des autres nombres du tableau. R : le nombre est seul dans ce cadre, il doit en expliquer toute la lumière
function cale(im, G0, t, avis, R) {
  const large = net(t), juge = R ? (G) => explique(im, R, G, t) - (avis ? 0.004 * (((G.p - avis.p) / 0.04) ** 2 + (large ? 0 : ((G.l / G.h - avis.q) / 0.04) ** 2)) : 0) : (G) => {
    let s = 0; const P = places(G.l / G.h); G.x.forEach((x, i) => {
      const c = caseDe(G, x), { v, fond } = mesure(im, c), on = DESSINS[Number(t[i])].on, n = DESSINS[Number(t[i])].n; let a = 0, z = 0, q = 0, k = 0; for (let j = 0; j < 7; j++) if (on[j]) a += v[j]; else z += Math.max(0, v[j]);
      for (const b of P.debout) if (on[b.z]) { const coude = on[b.barre]; k++; q += Math.max(0, clair(im, c, coude ? b.coude : b.nu) - fond) - (coude ? 0 : clair(im, c, b.fin) - fond); }
      s += a / n - (n < 7 ? 0.4 * z / (7 - n) : 0) - 0.6 * Math.max(0, clair(im, c, P.tour) - fond) - 0.35 * q / k; });
    return s / G.x.length - (avis ? 0.05 * avis.A * (((G.p - avis.p) / 0.04) ** 2 + (large ? 0 : ((G.l / G.h - avis.q) / 0.04) ** 2)) : 0); };
  return monte(G0, juge, { large, l: avis || large, seul: R });
}
const bords = (G) => G.x.flatMap((x) => { const y = G.y + G.b * (x - G.x[0]); return [x - G.l / 2, x + G.l / 2, y - G.h / 2, y + G.h / 2]; });
// Pas à pas, de plus en plus fin : chaque mesure de la grille bouge tant que la règle y gagne. l : la largeur peut changer ; large : elle se voit ; seul : rien d'autre dans ce cadre ; peu : aucun bord d'une case ne bouge de plus que ça, en part de sa hauteur
function monte({ v, ...G0 }, juge, { large, l, seul, mini = 1e-6, peu }) {
  let G = { ...G0, x: [...G0.x] }, s = juge(G);
  const la = peu && bords(G0), loin = (g) => bords(g).some((v, i) => Math.abs(v - la[i]) > peu * G0.h) || Math.abs(g.p - G0.p) > peu;
  for (const e of peu ? [0.015, 0.008] : [0.03, 0.015, 0.008]) for (let tour = 0; tour < 8; tour++) {
    let bon = false; const q = e * G0.h, essaie = (f) => { const g = { ...G, x: [...G.x] }; f(g); if (g.l < 0.36 * g.h || g.l > 0.8 * g.h || g.p < -0.06 || g.p > 0.34 || (seul && serres(g)) || (peu && loin(g))) return; const n = juge(g); if (n > s + mini) { s = n; G = g; bon = true; } };
    for (const d of [-q, q]) { essaie((g) => { g.x = g.x.map((x) => x + d); }); essaie((g) => { g.y += d; }); essaie((g) => { g.h += d; }); if (seul) for (const k of [-0.5, 0.5]) { essaie((g) => { g.h += d; g.y += k * d; }); if (large) essaie((g) => { g.l += d; g.x = g.x.map((x) => x + k * d); }); } if (l) essaie((g) => { g.l += d; }); essaie((g) => { g.p += 1.2 * e * Math.sign(d); }); if (G.x.length > 1) { essaie((g) => { g.b += d / (bout(G.x) - G.x[0]); }); for (let i = 0; i < G.x.length; i++) essaie((g) => { g.x[i] += d; }); } }
    if (!bon) break;
  }
  G.v = s; return G;
}
// La toute dernière mise en place, avec la règle même qui sert à lire : l'endroit où ce nombre se lit le mieux. Un tableau redressé est droit (mesuré : pente de 0,014 au plus, 8 fois sur 10) : à côté d'un « 6 », un « 4 » ou un « 1 » ne dit pas si sa case est plus haute Des lettres juste au-dessus, ou des LED qu'on voit une par une, n'y changent rien
function affine(im, G0, t, avis, peu) {
  const on = [...t].map(chiffre), T = G0.x.map((x) => traverse(im, caseDe(G0, x))), large = net(t), [z0, n0] = (avis && avis.vide) || [0, 0], flou = n0 < 7 ? 0.13 : 0.1; // on sait mieux ce que vaut un trait éteint quand on en a déjà vu
  return monte(G0, (G) => {
    const V = G.x.map((x) => mesure(im, caseDe(G, x)).v), tous = (f) => V.forEach((v, i) => v.forEach((x, q) => f(x, q, on[i][q], T[i][q]))); let a = 0, na = 0, z = 0, nz = 0, s = 0; tous((x, q, la) => { if (la) { a += x / ALLUME[q]; na++; } }); const A = a / na; if (A < 8) return -1e9;
    tous((x, q, la, r) => { if (!la) { z += Math.max(0, x - 0.9 * r); nz++; } }); const e = nz + n0 ? borne((z + z0) / (nz + n0) / A, 0, 0.5) : 0; tous((x, q, la, r) => { const k = Math.min(1, r / A), d = la ? (x / A - ALLUME[q]) / FLOU : (x / A - e - 0.9 * k) / (flou + 0.15 * k); s += Math.min(PLAFOND, (la === d > 0 ? 0.25 : 0.5) * d * d); }); return 10 * Math.log(A) - s - 2 * e - 0.5 * (G.b / 0.015) ** 2 - (avis && avis.q ? 0.5 * (((G.p - avis.p) / 0.03) ** 2 + ((G.l / G.h - avis.q) / 0.04) ** 2) : 0);
  }, { large, l: large || (avis && avis.q), seul: true, mini: 0.05, peu });
}
// On cale sur ce qu'on croit lire, on relit, on recommence ; un chiffre qui colle mal est essayé autrement
function ajuste(im, G0, t0, avis) {
  let best = null; const vus = new Set(), file = [t0];
  while (file.length && vus.size < 7) {
    const t = file.shift(); if (vus.has(t) || !/^\d+$/.test(t)) continue; vus.add(t); const G = cale(im, G0, t, avis), d = decouvre(im, G); if (!d) continue; if (!best || d.note > best.note + 0.5) best = { G, ...d }; if (best.note > -5) break;
    if (d.t !== t) file.unshift(d.t); d.l.forEach((c, i) => { if (c.note < -5) for (const ch of '180369') if (ch !== t[i]) file.push(t.slice(0, i) + ch + t.slice(i + 1)); });
  }
  return best;
}

// Des traits debout allumés que rien n'explique, dans une case, entre deux ou à côté du nombre : le chiffre est mal lu, ou mal posé. deux : après quelle case sont les « : » ; F : ne regarder que dans ce cadre
function restes(im, G, A, m, t, seuil = 0.55, deux = -1, F = null) {
  let n = 0; const q = G.l / G.h / 2, D = q - EP / 2, fond = milieu(m.map((c) => c.fond));
  G.x.forEach((x, i) => { const c = caseDe(G, x), on = SEG[t[i]] || '', fin = i === deux ? q : i + 1 < G.x.length ? (G.x[i + 1] - x) / G.h - q - 0.05 : q + 0.3; [[-0.42, -0.1, 'f', 'b'], [0.1, 0.42, 'e', 'c']].forEach(([v0, v1, g, d]) => { let vu = false;
    for (let u = i ? -q : -q - 0.3; u <= fin; u += 0.025) { const X = c.x + u * c.h; if (Math.abs(X / im.w - 0.5) > 0.485 || (F && (X < F.x || X > F.x + F.w))) continue; let s = 0; for (let k = 0; k < 7; k++) { const v = v0 + (v1 - v0) * k / 6; s += lum(im, c.x + (u - c.p * v) * c.h, c.y + v * c.h); } const la = s / 7 - fond > seuil * A && !(on.includes(g) && Math.abs(u + D) < 0.1) && !(on.includes(d) && Math.abs(u - D) < 0.1); if (la && !vu) n++; vu = la; } }); }); return n;
}
// Un « 8 » mal posé ressemble à un « 3 » : tous les chiffres sont essayés en « 8 », puis chacun autrement, avec sa meilleure pose à lui. C'est celui qui explique toute la lumière qui gagne
const PROCHES = { 0: '8', 1: '74', 2: '8', 3: '89', 4: '9', 5: '968', 6: '85', 7: '190', 8: '0693', 9: '835' };
function defie(im, n, avis) {
  let best = { ...n, s: n.v - 5 * restes(im, n.G, n.A, n.m, n.t) };
  const essaie = (t, k = 1) => { let G = { ...best.G, l: k * best.G.l, x: best.G.x.map((x) => x + (1 - k) * best.G.l / 2) }; for (let i = 0; i < 2; i++) { G = cale(im, G, t, avis); const d = decouvre(im, G); if (!d || d.t.includes(' ')) return; const s = d.v - 5 * restes(im, G, d.A, d.m, d.t); if (s > best.s + 0.5) best = { ...best, G, ...d, s }; if (d.t === t) return; t = d.t; } };
  if (net(best.t)) for (const k of [1, 1.2, 0.85]) essaie(best.t.replace(/[^1]/g, '8'), k); // plus large, plus étroit : le côté droit, presque toujours allumé, ne bouge pas
  for (let i = 0; i < best.t.length; i++) for (const ch of PROCHES[best.t[i]]) essaie(best.t.slice(0, i) + ch + best.t.slice(i + 1)); return best;
}

// Chaque chiffre contre ses sosies, chacun remis à sa meilleure place à lui, à un cinquième de trait près : un « 0 » barré par une corde contre un « 8 ». avis.vide : la lumière des cases éteintes à sa gauche, qui dit ce que vaut un trait éteint. C'est celui qui se lit le mieux qui gagne, et l'écart dit si on peut en être sûr → la lecture, sa grille, et pour chaque chiffre l'avance sur son meilleur sosie
function tranche(im, G0, t0, avis) {
  let t = t0, G = affine(im, G0, t, avis), ecarts;
  for (let tour = 0; tour < 4; tour++) {
    let mieux = null; ecarts = [...t].map((c, i) => Math.min(...[...PROCHES[c]].map((ch) => { const u = t.slice(0, i) + ch + t.slice(i + 1), g = affine(im, G, u, avis, 0.02); if (g.v > (mieux ? mieux.g : G).v) mieux = { u, g }; return G.v - g.v; })));
    if (!mieux) break; t = mieux.u; G = affine(im, mieux.g, t, avis);
  }
  const d = decouvre(im, G, haute(t)); if (!d) return null; // relu une dernière fois, tous les chiffres possibles : ce qui n'est pas d'accord n'est pas sûr
  d.l.forEach((c, i) => { c.marge = c.ch === t[i] ? Math.min(c.marge, Math.max(0, ecarts[i])) : 0; }); return { ...d, G, t, accord: d.t === t, marge: Math.min(...d.l.map((c) => c.marge)) };
}

// ---------- Chercher des chiffres ----------
// L'image est réduite jusqu'à ce qu'un chiffre ait 18 points de haut, puis chaque endroit est comparé aux 13 dessins → [{ c : ressemblance, de 0 à 1, ch, x, y, h, l, p, A }]
const HT = 18, BORD = 2, MOTIFS = DESSINS.filter((D) => D.n);
function cumul(w, h, R, carre) { const w1 = w + 1, S = new Float64Array(w1 * (h + 1)); for (let y = 0; y < h; y++) { let a = 0; for (let x = 0, i = y * w, o = (y + 1) * w1 + 1; x < w; x++, i++, o++) { a += carre ? R[i] * R[i] : R[i]; S[o] = S[o - w1] + a; } } return S; }
function reduit(im, S, k) {
  const w = Math.round(im.w / k), h = Math.round(im.h / k), v = new Float32Array(w * h), W1 = im.w + 1, bords = (n, m) => Int32Array.from({ length: n + 1 }, (_, i) => Math.round(i * m / n)), X = bords(w, im.w), Y = bords(h, im.h);
  for (let y = 0; y < h; y++) { const a = Y[y] * W1, b = Math.max(Y[y] + 1, Y[y + 1]) * W1; for (let x = 0; x < w; x++) { const c = X[x], d = Math.max(c + 1, X[x + 1]); v[y * w + x] = (S[b + d] - S[a + d] - S[b + c] + S[a + c]) / ((b - a) / W1 * (d - c)); } }
  return { w, h, v };
}
const LARGEURS = [8, 10, 12].map((l) => { // d'une case, pour 18 de haut
  const e = 2, m = (HT - e) >> 1, G = [[2, 0, l - 2, e], [l - e, 2, l, m], [l - e, m + e, l, HT - 2], [2, HT - e, l - 2, HT], [0, m + e, e, HT - 2], [0, 2, e, m], [2, m, l - 2, m + e]], n = G.map(([x0, y0, x1, y1]) => (x1 - x0) * (y1 - y0)), N = (l + 2 * BORD) * (HT + 2 * BORD);
  return { l, G, n, N, P: MOTIFS.map(({ on, ch }) => { const b = n.reduce((s, v, i) => s + (on[i] ? v : 0), 0) / N; return { on: on.map(Number), b: b * N, ec: Math.sqrt(b * (1 - b)), ch }; }) }; });
function echelle(im, S0, haut, min, out) {
  const k = haut / HT, { w, h, v } = reduit(im, S0, k), w1 = w + 1, R = new Float32Array(w * h);
  for (const p of [0, 0.1, 0.2]) {
    for (let y = 0; y < h; y++) { const d = p * (h / 2 - y), di = Math.floor(d), f = d - di; for (let x = 0; x < w; x++) { const i = Math.max(0, Math.min(w - 1, x + di)), j = Math.max(0, Math.min(w - 1, x + di + 1)); R[y * w + x] = v[y * w + i] * (1 - f) + v[y * w + j] * f; } }
    const S = cumul(w, h, R), Q = cumul(w, h, R, true);
    for (const { l, G, n, N, P } of LARGEURS) {
      const O = Int32Array.from(G.flatMap(([x0, y0, x1, y1]) => [y1 * w1 + x1, y0 * w1 + x1, y1 * w1 + x0, y0 * w1 + x0])), A = (HT + BORD) * w1 + l + BORD, B = -BORD * w1 + l + BORD, C = (HT + BORD) * w1 - BORD, D = -BORD * w1 - BORD, un = (o, j) => S[o + O[j]] - S[o + O[j + 1]] - S[o + O[j + 2]] + S[o + O[j + 3]];
      for (let y = BORD; y + HT + BORD <= h; y++) for (let x = BORD; x + l + BORD <= w; x++) {
        const o = y * w1 + x, mo = (S[o + A] - S[o + B] - S[o + C] + S[o + D]) / N, va = (Q[o + A] - Q[o + B] - Q[o + C] + Q[o + D]) / N - mo * mo; if (va < 25) continue;
        const b = un(o, 4), c = un(o, 8); if (b < mo * n[1] && c < mo * n[2]) continue; // tout chiffre allume son côté droit, en haut ou en bas
        const a = un(o, 0), d = un(o, 12), e = un(o, 16), f = un(o, 20), g = un(o, 24); let best = 0, qui = -1;
        for (let i = 0; i < P.length; i++) { const M = P[i], q = M.on, t = (q[0] * a + q[1] * b + q[2] * c + q[3] * d + q[4] * e + q[5] * f + q[6] * g - M.b * mo) / M.ec; if (t > best) { best = t; qui = i; } }
        const r = best / N / Math.sqrt(va); if (r > min) { const cy = y + HT / 2; out.push({ c: r, ch: P[qui].ch, x: (x + l / 2 + p * (h / 2 - cy)) * k, y: cy * k, h: haut, l: l * k, p, A: best / N / P[qui].ec }); }
      }
    }
  }
}
function* reperes(im, { de = 0.1 * im.h, a = 0.62 * im.h, min = 0.6 } = {}) { // de, a : hauteurs possibles d'un chiffre
  const S0 = cumul(im.w, im.h, im.v), out = []; for (let haut = de; haut <= a; haut *= 1.1) { echelle(im, S0, haut, min, out); yield; }
  out.sort((p, q) => q.c - p.c); const pris = []; for (const c of out) { if (pris.length >= 120) break; if (pris.every((q) => (q.ch === '1') !== (c.ch === '1') || Math.abs(q.h / c.h - 1) > 0.25 || Math.abs(q.x - c.x) > 0.5 * Math.min(q.l, c.l) || Math.abs(q.y - c.y) > 0.4 * Math.min(q.h, c.h))) pris.push(c); } return pris;
}

// ---------- Des chiffres aux nombres ----------
// À côté d'un chiffre sûr, dans la même ligne, à la même taille et de la même lumière : y en a-t-il un autre ? Le plus proche d'abord. Jusqu'à une demi-hauteur de vide ; au-delà, il faut « : » ou une virgule entre les deux
// graines : les chiffres déjà bien vus, un par un
const PRES = 0.07, LOIN = 0.7; // le vide entre deux chiffres du même nombre, en part de leur hauteur : plus près, ce serait le bord du même chiffre (« 8 » lu « 18 ») ; plus loin, un autre nombre. Mesuré : de 0,12 à 0,5, « : » compris
function etend(im, n, max = 4, avis, graines = []) {
  const P = new Float64Array(11); while (n.t.length < max) {
    const { G } = n; let choix = null; for (const cote of [-1, 1]) {
      const x0 = cote < 0 ? G.x[0] : bout(G.x), vus = [], lieux = []; for (let d = 1.02 * G.l; d <= G.l + LOIN * G.h; d += 0.02 * G.h) { const c = caseDe(G, x0 + cote * d); if (c.x < 0.3 * G.l || c.x + G.l / 2 > im.w + 0.03 * G.h) break; const m = mesure(im, c, true), att = traverse(im, c).map(NEUF); let r = null; for (const k of [0.8, 1, 1.25]) { prix(m, att, n.A * k, n.e, P); const q = mieux(P); if (!r || q.note > r.note) r = q; } if (r.ch !== ' ' && r.note > -8 && r.marge > 3) vus.push({ d, ...r }); }
      for (const g of graines) { const d = (g.G.x[0] - x0) * cote, c = caseDe(G, g.G.x[0]); if (d > G.l && d < G.l + LOIN * G.h && Math.abs(g.G.y - c.y) < 0.15 * G.h && Math.abs(g.G.h / G.h - 1) < 0.15) lieux.push({ d, ch: g.t, l: g.G.l }); }
      for (const v of vus.sort((a, b) => b.note - a.note)) if (lieux.length < 4 && lieux.every((q) => Math.abs(q.d - v.d) > (q.l ? (G.l + q.l) / 2 : 0.15 * G.h))) lieux.push(v); // un chiffre bien vu tient toute sa case
      for (const v of lieux.sort((a, b) => a.d - b.d)) {
        const x = x0 + cote * v.d, r = ajuste(im, { ...G, x: cote < 0 ? [x, ...G.x] : [...G.x, x], y: cote < 0 ? G.y - G.b * v.d : G.y }, cote < 0 ? v.ch + n.t : n.t + v.ch, avis); if (!r || r.note < -7 || r.t.includes(' ')) continue;
        const pts = points(im, r.G, r.A, r.e), sep = separe(r.t, pts), i = cote < 0 ? 0 : r.t.length - 2, ici = pts.filter((p) => p.i === i), deux = ici.length > 1 && bout(ici).v - ici[0].v > 0.12, pas = r.G.x.slice(1).map((v, k) => v - r.G.x[k]), autres = pas.filter((_, k) => k !== i && !(sep && sep.i === k)); if (pas[i] - r.G.l > LOIN * r.G.h) continue; if (!(sep && sep.i === i) && !deux && (pas[i] - r.G.l > 0.48 * r.G.h || autres.some((p) => Math.abs(pas[i] - p) > 0.14 * r.G.h))) continue;
        if (!choix || pas[i] < choix.pas) choix = { ...r, pas: pas[i] }; break;
      }
    }
    if (!choix) break; n = { ...n, ...choix };
  }
  return n;
}
const ROND = [[0, 0], ...[...Array(6)].map((_, i) => [0.022 * Math.cos(i * 1.0472), 0.022 * Math.sin(i * 1.0472)]), ...[...Array(8)].map((_, i) => [0.04 * Math.cos(i * 0.7854), 0.04 * Math.sin(i * 0.7854)])];
// Les points allumés entre deux cases : [{ i : après quelle case, v : hauteur, de -0,5 à 0,5 }]
function points(im, G, A, e = 0.1) {
  const out = []; for (let i = 0; i + 1 < G.x.length; i++) {
    const a = caseDe(G, G.x[i]), b = caseDe(G, G.x[i + 1]), vide = b.x - a.x - G.l; if (vide < 0.08 * G.h) continue;
    const c = { ...a, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, fond = (mesure(im, a).fond + mesure(im, b).fond) / 2, bord = Math.max(0.02, vide / G.h / 2 - 0.04), l = []; let fort = 0;
    for (let v = -0.46; v <= 0.561; v += 0.02) { let m = 0; for (let u = -bord; u <= bord + 1e-6; u += 0.02) m = Math.max(m, (clair(im, c, ROND.map(([p, q]) => [p + u, q + v])) - fond) / A); l.push({ v, f: m }); fort = Math.max(fort, m); }
    const seuil = Math.max(e + 0.3, 0.55 * fort); for (let k = 0; k < l.length; k++) { if (l[k].f < seuil) continue; let q = k; while (q + 1 < l.length && l[q + 1].f >= seuil) q++; const t = 0.02 * (q - k + 1); if (t > 0.05 && t < 0.3) out.push({ i, v: arr((l[k].v + l[q].v) / 2, 3) }); k = q; }
  }
  return out;
}
// « : » : deux ou trois points l'un au-dessus de l'autre (le grain en coupe parfois un en deux), et deux chiffres derrière. Virgule (dix) : un seul, tout en bas, et un chiffre derrière
function separe(t, pts) {
  for (let i = 0; i + 1 < t.length; i++) { if (t[i] === ' ') continue; const p = pts.filter((q) => q.i === i), apres = t.slice(i + 1).trimEnd().length; if (p.length > 1 && p.length < 6 && apres === 2 && bout(p).v - p[0].v > 0.12) return { i, p }; if (p.length === 1 && p[0].v > 0.28 && apres === 1 && t.slice(0, i + 1).trim().length < 3 && (i > 0 || t.length < 3)) return { i, p, dix: true }; }
  return null;
}
// Des lettres ont toujours des voisines : part de noir autour du nombre. cotes : à gauche et à droite aussi, sinon seulement au-dessus et au-dessous
function isole(im, { G, A, m }, cotes = true) {
  const g = caseDe(G, G.x[0]), d = caseDe(G, bout(G.x)), h = G.h, fond = milieu(m.map((m) => m.fond)); let noir = 0, tot = 0;
  const teste = (c, u, v) => { const x = c.x + (u - c.p * v) * h, y = c.y + v * h; if (x < 1 || y < 1 || x > im.w - 2 || y > im.h - 2) return; tot++; if ((lum(im, x, y) - fond) / A < 0.45) noir++; };
  if (cotes) for (const [c, s] of [[g, -1], [d, 1]]) for (const u of [0.12, 0.18, 0.24]) for (let v = -0.5; v <= 0.501; v += 0.05) teste(c, s * (G.l / h / 2 + u), v);
  for (const x of G.x) for (let u = -0.5; u <= 0.501; u += 0.1) for (const v of [-0.66, -0.62, 0.62, 0.66]) teste(caseDe(G, x), u * G.l / h, v); return tot ? noir / tot : 1;
}
// Des LED éteintes bien visibles dessinent un « 8 » : un nombre allumé est aussi vif que ce que le tableau a de plus vif, chacun dans sa couleur (la plus forte des trois). Mesuré : allumé, plus de 0,45 ; éteint, moins de 0,35. De tout près, on voit les LED une par une et le noir entre elles : c'est leur éclat qui compte (le dixième le plus clair d'un trait), plus de 0,94 ; éteintes, moins de 0,78
function vif(b, G, t, part = 0.4) {
  if (!b.data) return true; const n = b.w * b.h, v = new Float32Array(n), d = b.data, H = new Uint32Array(256); for (let i = 0; i < n; i++) { const x = Math.max(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]); v[i] = x; H[x]++; } let s = 0, med = 0, haut = 0; for (let x = 0; x < 256; x++) { s += H[x]; if (s <= 0.5 * n) med = x; if (s <= 0.995 * n) haut = x; }
  const im = { w: b.w, h: b.h, v }, P = places(G.l / G.h).plein, on = (i) => (_, q) => (SEG[t[i]] || '').includes(KS[q]), l = G.x.flatMap((x, i) => mesure(im, caseDe(G, x)).v.filter(on(i))); if (haut - med < 50 || !l.length) return false; if (moy(l) > part * (haut - med)) return true;
  const e = G.x.flatMap((x, i) => { const c = caseDe(G, x); return P.map((p, q) => [p, q % 3 === 0]).filter(on(i)).map(([p, couche]) => {
    const U = p.map((o) => o[0]), V = p.map((o) => o[1]), u0 = Math.min(...U) - 0.015, u1 = Math.max(...U) + 0.015, v0 = Math.min(...V) - 0.015, v1 = Math.max(...V) + 0.015, l = [];
    for (let i = 0; i < 19; i++) for (let j = 0; j < 5; j++) { const u = u0 + (u1 - u0) * (couche ? i / 18 : j / 4), v = v0 + (v1 - v0) * (couche ? j / 4 : i / 18); l.push(lum(im, c.x + (u - c.p * v) * c.h, c.y + v * c.h)); } return l.sort((a, b) => b - a)[9] - med; }); }); return moy(e) > 0.87 * (haut - med);
}
// La case d'à côté, éteinte mais visible : ses 7 traits ressortent un peu, tous. pas : l'écart attendu entre deux cases
function voisine(im, G, A, cote, pas) {
  const x0 = cote < 0 ? G.x[0] : bout(G.x); let best = null;
  for (let d = pas ? pas - 0.05 * G.h : 1.08 * G.l; d <= (pas ? pas + 0.05 * G.h : G.l + 0.6 * G.h); d += 0.015 * G.h) { const c = caseDe(G, x0 + cote * d); if (c.x < G.l / 2 || c.x > im.w - G.l / 2) break; const v = mesure(im, c).v.map((x) => x / A).sort((p, q) => p - q), r = { d, moy: moy(v), bas: (v[0] + v[1]) / 2, haut: v[6] }; if (!best || r.moy + r.bas > best.moy + best.bas) best = r; }
  return best && best.moy > 0.07 && best.bas > 0.3 * best.moy && best.haut < (best.bas > 0.4 * best.moy ? 0.85 : 0.6) ? best.d : 0; // très visible, mais d'un bout à l'autre : éteinte quand même
}

// ---------- Tout le tableau ----------
const forme = (n) => n.G.l / n.G.h, boite = ({ G }) => [G.x[0] - G.l / 2, bout(G.x) + G.l / 2, G.y - G.h / 2, G.y + G.h / 2], complete = (im, n) => { n.sep = separe(n.t, points(im, n.G, n.A, n.e)); n.seul = isole(im, n); return n; };
const dessus = (n, m, part = 0) => { const [x0, x1, y0, y1] = boite(n), [a0, a1, b0, b1] = boite(m); return Math.min(x1, a1) - Math.max(x0, a0) > part * Math.min(x1 - x0, a1 - a0) && Math.min(y1, b1) - Math.max(y0, b0) > part * Math.min(y1 - y0, b1 - b0); };
// Les cases éteintes à gauche du nombre : trois pour un score, deux avant les « : »
function eteintes(im, n, max = 3) {
  const G = { ...n.G, x: [...n.G.x] }, dehors = n.sep && n.sep.i > 0; let pas = n.sep ? (n.sep.i ? G.x[1] - G.x[0] : bout(G.x) - G.x[G.x.length - 2]) : G.x.length > 1 ? G.x[1] - G.x[0] : 0; n.gauche = [];
  while (!dehors && n.gauche.length + n.t.length < (n.sep ? n.t.length + 1 : max)) { const d = voisine(im, G, n.A, -1, pas); if (!d) break; pas = d; n.gauche.unshift(G.x[0] - d); G.y -= G.b * d; G.x.unshift(G.x[0] - d); } n.cases = n.gauche.length + n.t.length; return n;
}
const vide = (im, n) => [n.gauche.reduce((s, x) => { const c = caseDe(n.G, x), r = traverse(im, c); return s + mesure(im, c).v.reduce((t, v, q) => t + Math.max(0, v - 0.9 * r[q]), 0); }, 0), 7 * n.gauche.length];
// Des nombres de la même couleur ont les mêmes LED : ce que les cases éteintes de l'un disent vaut aussi pour l'autre
const partage = (n, l) => l.filter((m) => m === n || (m.c && n.c && semblables(m.c, n.c))).reduce(([s, k], m) => { const f = m === n ? 1 : 0.5; return [s + f * m.vide[0] * n.A / m.A, k + f * m.vide[1]]; }, [0, 0]);
// Souvent, la période est entre les deux scores, à leur taille : « 0 » et « 1 » ne font pas « 01 ». Un chiffre au milieu du tableau, un autre bien à côté et loin de lui : deux nombres. → après combien de chiffres couper, ou 0
function milieuEntre({ G, t, sep }, W) { if (!sep) for (let k = 1; k < t.length; k++) { const [a, b] = [G.x[k - 1], G.x[k]].map((x) => Math.abs(x / W - 0.5)); if (Math.min(a, b) < 0.07 && Math.max(a, b) > 0.12 && G.x[k] - G.x[k - 1] > 1.45 * G.l) return k; } return 0; }
// On part des chiffres qui montrent leur taille, puis on regarde à côté. Les « 1 » et les « 7 » seuls viennent après : c'est aux autres de dire leur largeur et leur penchant
function* nombres(im, board = im) {
  const L = yield* reperes(im), graines = [], trouves = [];
  for (const c of L.filter((c) => c.ch !== '1')) { if (graines.some((n) => Math.abs(n.G.x[0] - c.x) < 0.5 * n.G.l && Math.abs(n.G.y - c.y) < 0.35 * n.G.h)) continue; const n = ajuste(im, { x: [c.x], y: c.y, b: 0, l: c.l, h: c.h, p: c.p }, c.ch); if (n && n.note > -7 && n.marge > 2 && net(n.t) && isole(im, n, false) > 0.85) graines.push({ ...n, c: c.c }); yield; }
  for (const n of graines.sort((a, b) => b.note + b.marge - a.note - a.marge)) { if (trouves.some((m) => dessus(n, m, 0.5))) continue; trouves.push(complete(im, etend(im, n, 4, undefined, graines))); yield; }
  let l = trouves.filter((n) => n.seul > 0.88 && n.note > -7); const avis = famille(l); if (!avis) return [];
  const taille = (n) => n.G.h > 0.5 * avis.h && n.G.h < 2.4 * avis.h, un = [];
  for (const c of L.filter((c) => !net(c.ch) && !avis.l.some((n) => Math.abs(c.y - n.G.y) < 0.5 * n.G.h && c.x > n.G.x[0] - 0.6 * n.G.l && c.x < bout(n.G.x) + 0.6 * n.G.l))) { for (const h of [c.h, proche(avis.l.map((m) => m.G.h), c.h)]) { // la hauteur d'un « 1 » se devine mal : au besoin, celle des autres chiffres
    const n = ajuste(im, { x: [c.x + (c.l - avis.q * h) / 2], y: c.y, b: 0, l: avis.q * h, h, p: avis.p }, c.ch, { ...avis, A: c.A }); yield; if (!n || n.note < -5 || n.marge < 4 || !avis.l.some((m) => n.G.h > 0.88 * m.G.h && n.G.h < 1.12 * m.G.h)) continue; if (!un.some((m) => dessus(n, m, 0.3))) un.push(complete(im, etend(im, { ...n, c: c.c }, 3, { ...avis, A: n.A }))); break; } }
  const l0 = [...l, ...un].filter((n) => taille(n) && Math.abs(n.G.p - avis.p) < 0.18 && Math.abs(forme(n) / avis.q - 1) < 0.35); l = [];
  for (const n0 of l0) { yield; const r = ajuste(im, n0.G, n0.t, { ...avis, A: n0.A }); if (!r || r.t.includes(' ')) continue; const d = defie(im, { ...n0, ...r }, { ...avis, A: r.A }); yield; const n = complete(im, etend(im, d, 4, { ...avis, A: r.A })); if (n.note > -6 && n.seul > 0.92 && Math.abs(n.G.p - avis.p) < 0.07 && vif(board, n.G, n.t)) l.push(n); } yield;
  l.sort((a, b) => b.t.length - a.t.length || b.c - a.c); let pris = []; for (const n of l) { const m = pris.filter((m) => dessus(n, m)); if (m.every((m) => mieuxQue(im, n, m))) pris = [...pris.filter((q) => !m.includes(q)), n]; } // deux lectures du même endroit : la plus longue, sauf si l'autre explique mieux la lumière
  pris = pris.flatMap((n) => { const k = milieuEntre(n, im.w), l = k ? [[0, k], [k, n.t.length]].map(([a, b]) => ajuste(im, { ...n.G, x: n.G.x.slice(a, b), y: n.G.y + n.G.b * (n.G.x[a] - n.G.x[0]) }, n.t.slice(a, b), { ...avis, A: n.A })) : []; return k && l.every((r) => r && !r.t.includes(' ')) ? l.map((r) => complete(im, { ...n, ...r })) : [n]; }); yield;
  for (const n of [...pris]) { const m = yield* pendant(im, board, n, pris); if (m) pris.push(m); yield; }
  if (board.data) { for (const n of pris) n.c = couleur(board, n); pris = pris.filter((n) => !pris.some((m) => m !== n && net(m.t) && n.A < 0.72 * m.A && semblables(n.c, m.c)) || (n.e < 0.24 && /[^18]/.test(n.t))); } // de la même couleur que d'autres, mais bien plus pâle, et sans rien d'éteint à côté de ses traits allumés : éteint, ou imprimé
  for (const n of pris) n.vide = vide(im, eteintes(im, n)); const fins = []; for (const n of pris) { yield; const d = tranche(im, n.G, n.t, { ...avis, vide: partage(n, pris) }); fins.push(d ? complete(im, { ...n, ...d }) : n); } pris = fins; yield; for (const n of pris) eteintes(im, n); roles(pris, im.w, im.h); return pris;
}
const cadreDes = (...l) => { const b = l.map(boite), x = Math.min(...b.map((b) => b[0])), y = Math.min(...b.map((b) => b[2])); return { x, y, w: Math.max(...b.map((b) => b[1])) - x, h: Math.max(...b.map((b) => b[3])) - y }; };
function mieuxQue(im, n, m) { const E = fenetre(im, cadreDes(n, m)), g = (n) => gain({ t: n.t, r: explique(E.petit, E.R, E.vers(n.G), n.t) }); return !!E && g(n) > 1.03 * g(m); }
// Scores et fautes vont par deux : un de chaque côté, sur la même ligne et de la même taille. Celui qui est seul fait chercher l'autre, exprès, en face
function* pendant(im, board, n, l) {
  const W = im.w, cx = (b) => (b[0] + b[1]) / 2 / W, b = boite(n), h = n.G.h, gauche = cx(b) < 0.5, ligne = l.filter((m) => m !== n && Math.abs(m.G.y - n.G.y) < 0.5 * h).map(boite); if (n.sep || !net(n.t) || Math.abs(cx(b) - 0.5) < 0.12 || ligne.some((m) => (cx(m) < 0.5) !== gauche && Math.abs(cx(m) - 0.5) > 0.12)) return null;
  const milieux = ligne.filter((m) => Math.abs(cx(m) - 0.5) <= 0.12), x0 = gauche ? Math.max(0.55 * W, ...milieux.map((m) => m[1] + 0.2 * h)) : 0.01 * W, x1 = gauche ? 0.99 * W : Math.min(0.45 * W, ...milieux.map((m) => m[0] - 0.2 * h)); if (x1 - x0 < h) return null;
  return yield* nombreDans(im, board, { x: x0, y: b[2], w: x1 - x0, h: b[3] - b[2] }, 3, { p: n.G.p, q: forme(n), A: n.A, vide: vide(im, eteintes(im, n)) }, false, (m) => Math.abs(m.G.h / h - 1) < 0.12 && Math.abs(m.G.y - n.G.y) < 0.2 * h && Math.max(m.A / n.A, n.A / m.A) < 1.6 && m.seul > 0.88 && !l.some((q) => dessus(m, q)));
}
// Sa couleur : le rouge, le vert et le bleu de ses traits allumés, au-dessus du fond
function couleur(b, { G, t }) { const P = places(G.l / G.h).traits, som = [0, 0, 0], lu = (x, y, k) => b.data[((Math.max(0, Math.min(b.h - 1, y | 0))) * b.w + Math.max(0, Math.min(b.w - 1, x | 0))) * 4 + k]; G.x.forEach((x, i) => { const c = caseDe(G, x), en = (l, s) => { for (const [u, v] of l) for (let k = 0; k < 3; k++) som[k] += s * lu(c.x + (u - c.p * v) * c.h, c.y + v * c.h, k) / l.length; }; let n = 0; KS.forEach((z, q) => { if ((SEG[t[i]] || '').includes(z)) { en(P[q], 1); n++; } }); en(places(G.l / G.h).creux, -n); }); return som.map((v) => Math.max(0, v)); }
const semblables = (a, b) => { const n = Math.hypot(...a) * Math.hypot(...b); return n > 0 && (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / n > 0.985; };
// Tous les nombres d'un tableau ont le même penchant et à peu près la même forme : on garde les plus partagés, d'abord ceux du chrono, qu'on reconnaît à ses deux points → { p, q, h, l : les nombres qui se ressemblent }
function famille(l) {
  const proche = (a, b) => Math.abs(a.G.p - b.G.p) < 0.07 && Math.abs(forme(a) / forme(b) - 1) < 0.25, heure = (n) => n.sep && n.t.length > (n.sep.dix ? 1 : 2), poids = (n) => n.G.h * n.t.length * (heure(n) ? 2 : 1);
  const coeur = l.map((n) => ({ n, s: l.filter((m) => proche(m, n)).reduce((s, m) => s + poids(m), 0) })).sort((a, b) => b.s - a.s).map((x) => x.n)[0]; if (!coeur) return null;
  const fam = l.filter((n) => proche(n, coeur) && n.G.h > 0.5 * coeur.G.h), ancre = fam.filter(heure).sort((a, b) => b.G.h - a.G.h)[0] || coeur; return { p: milieu(fam.flatMap((n) => n.G.x.map(() => n.G.p))), q: milieu(fam.map(forme)), h: ancre.G.h, l: fam };
}
// Chrono : un séparateur. Scores : la paire de même taille, en miroir, qui a le plus de cases ; fautes : une autre, à un seul chiffre. Période : seule, au milieu
function roles(l, W, H) {
  const cx = (n) => (n.G.x[0] + bout(n.G.x)) / 2 / W, libres = () => l.filter((n) => !n.role), chrono = l.filter((n) => n.sep).sort((a, b) => (b.t.length > 2) - (a.t.length > 2) || Math.abs(cx(a) - 0.5) - Math.abs(cx(b) - 0.5) - 1.5 * (a.G.h - b.G.h) / H)[0]; if (chrono) chrono.role = 'clock';
  const paires = () => { const o = []; for (const a of libres()) for (const b of libres()) { const h = Math.max(a.G.h, b.G.h), e = (bout(a.G.x) + bout(b.G.x) - W) / h; if (cx(a) > 0.45 || cx(b) < 0.55 || a.t.length > 3 || b.t.length > 3 || Math.min(a.G.h, b.G.h) < (net(a.t) && net(b.t) ? 0.85 : 0.75) * h || Math.abs(a.G.y - b.G.y) > 0.4 * h || Math.max(a.A, b.A) > 1.8 * Math.min(a.A, b.A) || Math.abs((a.G.x[0] + bout(b.G.x)) / W - 1) > 0.35) continue; const ecart = 5 * (1 - Math.min(a.G.h, b.G.h) / h) + 2 * Math.abs(a.G.y - b.G.y) / h + Math.abs(Math.log(a.A / b.A)) + 10 * Math.abs(a.G.p - b.G.p), seuls = a.t.length === 1 && b.t.length === 1 && Math.abs(e) < 0.4; if (ecart < 1.2) o.push({ a, b, h, ecart, seuls, v: (seuls ? 0 : 1) + Math.min(a.cases, 3) + Math.min(b.cases, 3) + 4 * h / H }); } const pris = new Set(); return o.sort((p, q) => p.ecart - q.ecart).filter((p) => !pris.has(p.a) && !pris.has(p.b) && pris.add(p.a) && pris.add(p.b)).sort((p, q) => q.v - p.v); }; // chacun avec celui d'en face qui lui ressemble le plus
  const P = paires()[0], seul = P && P.a.t.length + P.b.t.length === 2 && libres().some((n) => n !== P.a && n !== P.b && (net(n.t) || n.cases > 1) && Math.abs(cx(n) - 0.5) > 0.12 && n.G.h > 0.85 * P.h && Math.min(n.cases, 3) >= Math.min(P.a.cases, P.b.cases) && !paires().some((q) => q.a === n || q.b === n)); if (P && !seul) { P.a.role = 'home'; P.b.role = 'away'; } const F = P && !seul ? paires().filter((p) => p.seuls && (net(p.a.t) || net(p.b.t))) : []; if (F.length === 1) { F[0].a.role = 'homeFouls'; F[0].b.role = 'awayFouls'; }
  const per = libres().filter((n) => n.t.length === 1 && n.cases === 1 && Math.abs(cx(n) - 0.5) < 0.12).sort((a, b) => Math.abs(cx(a) - 0.5) - Math.abs(cx(b) - 0.5))[0]; if (per) per.role = 'period';
}
// → [{ role, texte, grille, cadre : { x, y, w, h } autour des chiffres allumés, de 0 à 1 }], par petits morceaux
function* cherche(board) { const im = lumiere(board); return (yield* nombres(im, board)).map((n) => rendu(im, n)); }
const rendu = (im, n) => ({ role: n.role, texte: n.l.map((c, i) => (c.marge < 3 ? '?' : n.t[i])).join(''), doute: n.marge < 3 || undefined, grille: grille(im, n), cadre: cadreDe(im, n.G) });
function cadreDe(im, G) { const m = 0.1 * G.h, d = Math.abs(G.p) * G.h / 2, y = [G.y, G.y + G.b * (bout(G.x) - G.x[0])], x0 = Math.max(0, G.x[0] - G.l / 2 - d - m), x1 = Math.min(im.w, bout(G.x) + G.l / 2 + d + m), y0 = Math.max(0, Math.min(...y) - G.h / 2 - m), y1 = Math.min(im.h, Math.max(...y) + G.h / 2 + m); return { x: arr(x0 / im.w), y: arr(y0 / im.h), w: arr((x1 - x0) / im.w), h: arr((y1 - y0) / im.h) }; }
// Un long calcul, par morceaux : d'une traite, ou en douceur (le direct passe entre deux : chrono, boutons, téléphone)
const tout = (g) => { let r; do r = g.next(); while (!r.done); return r.value; };
async function doucement(g) { for (let t = Date.now(); ;) { const r = g.next(); if (r.done) return r.value; if (Date.now() - t > 15) { await new Promise((f) => setImmediate(f)); t = Date.now(); } } }

// ---------- La grille d'un nombre, et la mémoire de ses traits ----------
// En parts du tableau (0 à 1), pour suivre la caméra quand elle change de place. A : sa lumière, e : un trait éteint, f : le creux de chaque case, pts : les points du chrono,
// m : pour chaque case, chaque trait [éteint, vu combien de fois, allumé, vu combien de fois], en part de A. n : lectures apprises
function grille(im, n) {
  const G = n.G, g0 = { ...G, x: [...n.gauche, ...G.x], y: G.y - G.b * (n.gauche.length ? G.x[0] - n.gauche[0] : 0) }, k = n.gauche.length, W = im.w, H = im.h;
  const g = { x: g0.x.map((v) => arr(v / W)), y: arr(g0.y / H), b: arr(G.b * W / H), l: arr(G.l / W), h: arr(G.h / H), p: arr(G.p * H / W), A: arr(n.A, 1), e: n.e, f: g0.x.map(() => 0), m: g0.x.map(() => KS.map(() => [0, 0, 0, 0])), pts: n.sep && !n.sep.dix ? n.sep.p.map((q) => ({ i: q.i + k, v: q.v })) : [], n: 0 };
  retient(g, g0.x.map((x) => mesure(im, caseDe(g0, x))), ' '.repeat(k) + n.l.map((c, i) => (c.marge > 4 ? n.t[i] : '?')).join(''), n.A, 1); // un chiffre pas tout à fait sûr n'apprend rien
  g.pres = arr(alentour(im, g0, n.A), 3); g.bord = autour(im, g0); return g;
}
const pose = (g, { w, h }) => ({ x: g.x.map((v) => v * w), y: g.y * h, b: g.b * h / w, l: g.l * w, h: g.h * h, p: g.p * w / h }), decale = (G, dx, dy) => ({ ...G, x: G.x.map((v) => v + dx), y: G.y + dy });
function retient(g, M, t, A, jour) {
  M.forEach((c, i) => { const on = SEG[t[i]] || ''; if (t[i] !== '?') KS.forEach((k, q) => { const s = g.m[i][q], o = on.includes(k) ? 2 : 0, n = Math.min(12, s[o + 1] + 1); s[o] = arr(s[o] + (borne(c.v[q] / A, o ? 0.6 : -0.2, o ? 1.5 : 0.85) - s[o]) / n, 3); s[o + 1] = n; }); g.f[i] = arr(g.f[i] ? g.f[i] + (c.fond / jour - g.f[i]) / 6 : c.fond / jour, 1); });
  g.e = arr(moy(g.m.flatMap((c) => c.filter((s) => s[1]).map((s) => s[0])).concat(g.m.some((c) => c.some((s) => s[1])) ? [] : [g.e])), 3);
}
// Un trait jamais vu éteint ressemble au même trait des cases voisines, mais une LED éteinte brille parfois presque autant qu'une allumée : tant qu'on ne l'a pas vue, on n'est pas certain
function attentes(g, corde) {
  const col = KS.map((_, q) => { const l = g.m.filter((c) => c[q][1]).map((c) => c[q][0] - g.e); return l.length ? 0.8 * moy(l) : 0; });
  return g.m.map((c, i) => c.map((s, q) => ({ n: s[1] ? s[0] - g.e : col[q], sn: s[1] ? 0.075 + 0.04 / s[1] : 0.13, a: s[3] ? 0.15 * ALLUME[q] + 0.85 * s[2] : ALLUME[q], sa: s[3] ? 0.1 : FLOU, r: s[1] || !corde ? 0 : corde[i][q], p: s[1] ? PLAFOND : 6 })));
}
// Juste autour du nombre : à gauche et à droite (en haut, en bas), puis au-dessus et au-dessous de chaque case. D'habitude c'est le fond du tableau ; quelqu'un qui passe devant s'y voit
function autour(im, G) {
  const q = G.l / G.h / 2, med = (c, U, V) => { const l = []; for (const u of U) for (const v of V) { const x = c.x + (u - c.p * v) * c.h, y = c.y + v * c.h; if (x > 1 && y > 1 && x < im.w - 2 && y < im.h - 2) l.push(lum(im, x, y)); } return l.length > 5 ? Math.round(milieu(l)) : 0; };
  const cote = [q + 0.1, q + 0.13, q + 0.16], haut = [-0.42, -0.34, -0.26, -0.18, -0.1], bas = haut.map((v) => -v), large = [-0.8, -0.5, -0.2, 0.2, 0.5, 0.8].map((u) => u * q), g = caseDe(G, G.x[0]), d = caseDe(G, bout(G.x)), moins = cote.map((u) => -u);
  return [med(g, moins, haut), med(g, moins, bas), med(d, cote, haut), med(d, cote, bas), ...G.x.flatMap((x) => [med(caseDe(G, x), large, [-0.6, -0.65, -0.7]), med(caseDe(G, x), large, [0.6, 0.65, 0.7])])];
}
// Ce qui brille à côté d'une case, à moins de deux hauteurs : le numéro du joueur sanctionné, sur certains tableaux
function alentour(im, G, A) { const g = caseDe(G, G.x[0]), d = caseDe(G, bout(G.x)), fond = moy([mesure(im, g).fond, mesure(im, d).fond]); let n = 0, tot = 0; for (const [c, s] of [[g, -1], [d, 1]]) for (let u = G.l / G.h / 2 + 0.15; u < 2; u += 0.05) for (let v = -0.45; v <= 0.451; v += 0.05) { const x = c.x + (s * u - c.p * v) * c.h, y = c.y + v * c.h; if (x < 1 || y < 1 || x > im.w - 2 || y > im.h - 2) continue; tot++; if (lum(im, x, y) - fond > 0.6 * A) n++; } return tot ? n / tot : 0; }

// ---------- Lire, image après image ----------
const LUMIERES = [0.74, 0.82, 0.9, 1, 1.1, 1.21, 1.33].map((k) => [k, 0.5 * (Math.log(k) / 0.17) ** 2]), ECARTS = [-0.18, -0.09, 0, 0.09, 0.18].map((d) => [d, 0.5 * (d / 0.12) ** 2]), CASES = { home: 3, away: 3, clock: 4 }, SOMBRE = 0.5;
// zones avec leur grille → { id : { text, digits, seps, sur : lu sans aucun doute, off : case éteinte, near : quelque chose brille à côté, sombre, … } }. Un cadre qui n'a encore rien montré (sans grille) rend celle qu'il vient de trouver.
function lire(board, zones) {
  const im = lumiere(board), out = {}, N = []; for (const z of zones) { out[z.id] = { traits: true, sur: false, ok: false, off: false, near: false, text: '', value: null, conf: 0, digits: [], seps: [] }; if (z.grille) N.push({ z, g: z.grille, G: pose(z.grille, im), att: attentes(z.grille) }); } if (!N.length) return out;
  const cases = (G, haut) => G.x.map((x) => mesure(im, caseDe(G, x), haut)), u = milieu(N.map((n) => n.G.h)), forts = (M) => moy(M.flatMap((c) => c.v).sort((a, b) => b - a).slice(0, 2)) / 1.12, P = new Float64Array(11), lus = N.filter((n) => !/Fouls/.test(n.z.field)), T = lus.length ? lus : N;
  // La lumière du jour (les deux traits les plus forts : un « 1 » n'en a pas plus), puis le tableau remis juste en place : les coins ne sont jamais au point près
  const lueur = (dx, dy) => milieu(T.map((n) => forts(cases(decale(n.G, dx, dy))) / n.g.A)), total = (dx, dy, jour) => { let s = 0; for (const n of N) cases(decale(n.G, dx, dy)).forEach((c, i) => { prix(c, n.att[i], n.g.A * jour, n.g.e, P); s -= Math.min(14, Math.min(...P)); }); return s; };
  let jour = lueur(0, 0), dx = 0, dy = 0, s = total(0, 0, jour);
  for (const e of [0.05, 0.025]) for (let tour = 0; tour < 4; tour++) { let bon = false; for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) { const X = dx + a * e * u, Y = dy + b * e * u; if (Math.abs(X) > 0.16 * u || Math.abs(Y) > 0.16 * u) continue; const t = total(X, Y, jour); if (t > s + 0.01) { s = t; dx = X; dy = Y; bon = true; } } if (!bon) break; jour = lueur(dx, dy); s = total(dx, dy, jour); }
  if (jour < SOMBRE || milieu(N.map((n) => n.g.A)) * jour < 12) { for (const r of Object.values(out)) r.sombre = true; return out; }
  for (const n of N) { // chaque nombre remis juste en place : sa position, sa largeur (réglée sur un « 1 », elle n'est qu'estimée ; mais trop large, un « 8 » ressemble à un « 3 »), puis une case si elle colle mal
    const G0 = decale(n.G, dx, dy), q = 0.02 * G0.h, a0 = n.g.A * jour, att = attentes(n.g, G0.x.map((x) => traverse(im, caseDe(G0, x)))), As = LUMIERES.map(([k, p]) => [a0 * k, p]), Es = ECARTS.map(([d, p]) => [n.g.e + d, p]).filter(([e]) => e > -0.03);
    const flou = vague(n.g), essai = (G) => { const m = cases(G, flou), d = dechiffre(m, att, As, Es); return { ...d, v: d.v - 0.5 * G.x.length * (((G.l / G0.l - 1) / 0.03) ** 2 + ((G.h / G0.h - 1) / 0.04) ** 2), m, G }; }, tente = (G) => { const d = essai(G); if (d.v <= n.d.v + 0.3) return false; n.d = d; return true; }; n.d = essai(G0);
    for (let tour = 0; tour < 3; tour++) { let bon = false; for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) bon = tente(decale(n.d.G, a * q, b * q)) || bon; if (n.g.n < 6) for (const k of [-1, 1]) bon = tente({ ...n.d.G, l: n.d.G.l + k * 1.5 * q }) || bon; if (flou) for (const k of [-1, 1]) bon = tente({ ...n.d.G, h: n.d.G.h + k * 1.5 * q }) || bon; for (let i = 0; i < G0.x.length; i++) for (const k of [-1, 1]) if (n.d.l[i].note < -2) bon = tente({ ...n.d.G, x: n.d.G.x.map((v, j) => (j === i ? v + 1.5 * k * q : v)) }) || bon; if (!bon) break; }
  }
  const ambiant = milieu(N.flatMap((n) => n.d.m.map((c, i) => c.fond / Math.max(4, n.g.f[i])))); for (const n of N) Object.assign(out[n.z.id], conclut(im, n, jour, ambiant));
  const vu = N.some((n) => ['home', 'away', 'clock'].includes(n.z.field) && out[n.z.id].sur); if (!vu) for (const r of Object.values(out)) r.off = false; return out; // une case éteinte ne veut rien dire si le reste du tableau ne se lit pas
}
// Réglé sur « 14 », un nombre n'a encore montré aucune barre tout en haut ou tout en bas : sa hauteur n'est qu'estimée
const vague = (g) => !g.m.some((c) => c[0][3] || c[3][3]);
function conclut(im, { z, g, d }, jour, ambiant) {
  const { G, A, e, m } = d, max = CASES[z.field] || 1, r = { m, t: d.t, G, A, e, jour, note: d.note, marge: d.marge, near: max === 1 && alentour(im, G, A) > (g.pres || 0) + 0.03 }; let t = d.t, x = [...G.x], l = d.l;
  // Autour, ce n'est plus le fond du tableau : quelqu'un est devant. À gauche ou à droite, c'est peut-être seulement un chiffre de plus
  const bord = autour(im, G), cache = g.bord && g.bord.length === bord.length ? bord.map((v, k) => v && g.bord[k] && Math.abs(v - g.bord[k] * ambiant) > Math.max(14, 0.35 * A)) : [], cote = [cache[0] || cache[1], cache[2] || cache[3]]; if (cache.slice(4).some(Boolean)) return { ...r, doute: 'bord' };
  // Une case éteinte se voit éteinte : sinon quelqu'un est devant. Et pas même un « 1 » un peu décalé
  for (let i = 0; i < t.length; i++) if (t[i] === ' ' && (cachee(g, m[i], i, A, e, ambiant) || decalee(im, G, t, i, A))) return { ...r, doute: 'case' };
  for (let i = 0; i < t.length; i++) if (t[i] !== ' ' && voilee(g, m[i], t[i], i, A)) return { ...r, doute: 'case' };
  if (max === 1 && t === ' ') return { ...r, off: true };
  // Une case de plus, qu'on ne connaît pas encore : 9 → 10. Ou deux : réglé sur « 4 », il affiche « 113 »
  if (G.x.length < max) for (const s of [-1, 1]) for (let g = G; x.length < max;) { const v = aCote(im, g, d, s); if (v === null) break; if (!v || t[s < 0 ? 0 : t.length - 1] === ' ') return { ...r, doute: 'à côté' }; t = s < 0 ? v.ch + t : t + v.ch; x = s < 0 ? [v.x, ...x] : [...x, v.x]; l = s < 0 ? [v, ...l] : [...l, v]; r.neuve = r.neuve || { x: v.x, cote: s }; cote[s < 0 ? 0 : 1] = false; g = { ...G, x, y: caseDe(G, x[0]).y }; }
  if (cote[0] || cote[1]) return { ...r, doute: 'bord' };
  const note = Math.min(...l.map((c) => c.note)), marge = Math.min(...l.map((c) => c.marge)), plein = t.trim(), a = t.length - t.trimStart().length; if (!plein || plein.includes(' ') || plein.length > max || note < -10 || marge < 4) return { ...r, doute: 'trait' };
  let sep = null; if (z.kind === 'clock') { const p = points(im, { ...G, x }, A, e); sep = separe(t, p); if (!sep && (plein.length > 2 || p.length)) return { ...r, doute: 'points' }; }
  if (restes(im, { ...G, x }, A, m, t, 0.82, sep ? sep.i : -1)) return { ...r, doute: 'reste' }; // un trait allumé dépasse toujours 0,85, un trait éteint jamais 0,8
  if (t.endsWith(' ') && !(sep && sep.dix)) return { ...r, doute: 'droite' }; // un nombre est calé à droite ; seuls les dixièmes laissent une case vide derrière eux
  return { ...r, sur: true, text: plein, sep, conf: marge > 7 && note > -7 ? 1 : 0.8, digits: [...plein].map((ch, i) => ({ digit: Number(ch), conf: 1, box: { x0: x[a + i], x1: x[a + i], y0: G.y - G.h / 2, y1: G.y + G.h / 2 } })), seps: sep ? [{ x: (x[sep.i] + x[sep.i + 1]) / 2, pos: sep.dix ? 0.9 : 0.5 }] : [] };
}
// Les traits éteints qu'on devine d'habitude ont disparu, ou le creux a changé de lumière : quelqu'un est devant
function cachee(g, c, i, A, e, ambiant) { const s = g.m[i].filter((s) => s[1]), d = s.length ? moy(s.map((s) => s[0])) : g.e, vu = moy(c.v) / A; return (d > 0.1 && vu < 0.4 * d) || Math.abs(c.fond - g.f[i] * ambiant) > Math.max(14, 0.35 * A); }
// Autour d'un chiffre allumé aussi : les traits éteints qu'on y devine d'habitude ont tous disparu, quelqu'un en cache la moitié, et « 4 » se lirait « 1 »
function voilee(g, c, ch, i, A) { const on = chiffre(ch), q = [0, 1, 2, 3, 4, 5, 6].filter((q) => !on[q]), su = q.filter((q) => g.m[i][q][1]), d = su.length ? moy(su.map((q) => g.m[i][q][0])) : 0; return d > 0.12 && moy(su.map((q) => c.v[q])) < 0.35 * d * A && Math.max(...q.map((q) => c.v[q])) < 0.08 * A; }
function decalee(im, G, t, i, A) { for (let u = -0.2; u <= 0.201; u += 0.04) { const x = G.x[i] + u * G.h; if (i + 1 < t.length && t[i + 1] !== ' ' && x + G.l / 2 > G.x[i + 1] - G.l / 2 + 0.02 * G.h) break; const { v } = mesure(im, caseDe(G, x)); if (Math.min(v[1], v[2]) > 0.6 * A) return true; } return false; }
// Un chiffre allumé juste à côté des cases connues → { ch, x, … } ; false : quelque chose, mais quoi ? ; null : rien. L'écart est celui des autres cases, sans le grand vide des « : »
function aCote(im, G, d, cote) {
  const x0 = cote < 0 ? G.x[0] : bout(G.x), pas = G.x.length > 1 ? Math.min(...G.x.slice(1).map((x, i) => x - G.x[i])) : 0, P = new Float64Array(11); let best = null, fort = false;
  for (let k = pas ? 0.85 * pas : G.l + PRES * G.h; k <= (pas ? 1.15 * pas : G.l + 0.55 * G.h); k += 0.025 * G.h) { const c = caseDe(G, x0 + cote * k); if (c.x < 0.3 * G.l || c.x + 0.45 * G.l > im.w) break; const m = mesure(im, c), att = traverse(im, c).map((r, q) => ({ ...NEUF(r, q), p: 6 })); if (Math.max(m.v[1], m.v[2]) > 0.65 * d.A) fort = true; prix(m, att, d.A, Math.max(0.05, d.e), P); const q = mieux(P); if (q.ch !== ' ' && q.note > -8 && q.marge > 4 && (!best || q.note > best.note)) best = { ...q, x: c.x }; }
  if (!best) return fort ? false : null; const q = ajuste(im, { x: [best.x], y: caseDe(G, best.x).y, b: 0, l: G.l, h: G.h, p: G.p }, best.ch, { p: G.p, q: G.l / G.h, A: d.A }); // elle doit se lire pareil toute seule
  return q && q.t === best.ch && q.note > -5 && q.marge > 5 ? best : false;
}
// Une lecture dont on est certain apprend au nombre à quoi ressemblent ses traits, et la largeur exacte de ses cases. La même case nouvelle, trois fois : elle est à lui
function apprend(board, z, r) {
  const g = z.grille, { w } = board, avant = g.m.flat().filter((s) => !s[1]).length + g.m.flat().filter((s) => !s[3]).length; if (!g || !r || !r.m || r.m.length !== g.x.length) return false;
  if (r.neuve) { const x = r.neuve.x / w, n = z.neuve && z.neuve.cote === r.neuve.cote && Math.abs(z.neuve.x - x) < 0.08 * r.G.h / w ? z.neuve.n + 1 : 1; z.neuve = { x, cote: r.neuve.cote, n }; if (n < 3) return false; const bas = r.neuve.cote < 0, vide = KS.map(() => [0, 0, 0, 0]); delete z.neuve; if (bas) g.y = arr(g.y - g.b * (g.x[0] - x)); for (const [k, v] of [['x', arr(x)], ['f', moy(g.f)], ['m', vide]]) g[k][bas ? 'unshift' : 'push'](v); if (bas) g.pts = g.pts.map((p) => ({ ...p, i: p.i + 1 })); g.bord = null; return true; }
  delete z.neuve; if (haute(r.t)) g.h = arr(vague(g) ? r.G.h / board.h : g.h + (r.G.h / board.h - g.h) / Math.min(8, g.n + 2)); retient(g, r.m, r.t, r.A, r.jour); const bord = autour(lumiere(board), r.G); g.bord = g.bord && g.bord.length === bord.length ? g.bord.map((v, k) => arr(v + (bord[k] / r.jour - v) / 6, 1)) : bord.map((v) => arr(v / r.jour, 1)); g.n = Math.min(99, g.n + 1); if (/[023568]/.test(r.t)) g.l = arr(g.l + (r.G.l / w - g.l) / Math.min(8, g.n + 1)); if (r.sep && !r.sep.dix && !g.pts.length) g.pts = r.sep.p;
  return g.m.flat().filter((s) => !s[1]).length + g.m.flat().filter((s) => !s[3]).length < avant;
}

// ---------- Un cadre posé à la main ----------
const avisDe = (im, cadre, zones) => { const l = zones.filter((z) => z.grille && z.grille !== cadre.grille).map((z) => pose(z.grille, im)); return l.length ? { p: milieu(l.map((G) => G.p)), q: milieu(l.map((G) => G.l / G.h)) } : null; };
// Le nombre qui s'y trouve, même si le cadre est un peu grand, un peu petit ou de travers. role : ce que tu dis qu'il est ; zones : les autres cadres, pour connaître le penchant et la forme des chiffres de ce tableau
// doute : il y a bien un nombre, à cette place, mais il manque de quoi être sûr d'un de ses chiffres (« ? »)
// point : un simple clic, à cet endroit. Le cadre n'est alors qu'un gabarit posé autour : le nombre peut en sortir, mais il doit être là où tu as cliqué
function* dans(board, cadre, role, zones = [], point = null) {
  const im = lumiere(board), avis = avisDe(im, cadre, zones), n = yield* entier(im, board, { x: cadre.x * im.w, y: cadre.y * im.h, w: cadre.w * im.w, h: cadre.h * im.h }, CASES[role] || 1, avis, role === 'clock', point && [point[0] * im.w, point[1] * im.h], zones); return n && { ...rendu(im, n), role, note: n.note, marge: n.marge, r: n.r };
}
// Un cadre tracé vite coupe un chiffre : « 81 » y ressemble à « 31 », « 42 » à « 4 ». Il est donc aussi relu un peu plus large, et ce regard-là, qui voit les chiffres en entier, l'emporte s'ils touchent tous le cadre. Puis il s'élargit tant qu'un chiffre touche son bord, ou qu'un voisin y entre. Un voisin tout à fait dehors n'est pas à lui
function* entier(im, board, F0, max, avis, heure, point, zones) {
  const lit = (F) => nombreDans(im, board, F, max, avis, heure), H = F0.h, large = (F, g, d = g) => ({ ...F, x: F.x - g, w: F.w + g + d }), touche = (x, l) => x + 0.9 * l > F0.x && x - 0.9 * l < F0.x + F0.w; // l : la moitié d'une case
  const pris = zones.filter((z) => z.grille).map((z) => pose(z.grille, im)), ailleurs = (x, y) => pris.some((G) => Math.abs(y - G.y) < G.h / 2 && G.x.some((X) => Math.abs(X - x) < G.l / 2));
  const sien = ({ G }) => (point ? point[0] > G.x[0] - G.l / 2 - 0.35 * G.h && point[0] < bout(G.x) + G.l / 2 + 0.35 * G.h && Math.abs(point[1] - G.y) < 0.7 * G.h : G.x.every((x) => touche(x, G.l / 2)));
  let F = F0, n = yield* lit(F); if (n && !sien(n)) n = null; const L = large(F, point && n && !haute(n.t) ? H : 0.5 * H), m = yield* lit(L); // un « 1 » tout seul ne dit pas où sont son haut et son bas : on ne verrait pas son voisin, il faut regarder plus loin
  if (m && sien(m)) { if (n && m.t.length < n.t.length) return { ...n, F, marge: 0 }; n = m; F = L; } else if (!n) return null;
  for (let tour = 0; tour < 4; tour++) {
    const e = max > 1 ? etend(im, n, max, { p: n.G.p, q: forme(n), A: n.A }) : n, a = n.G.x[0], z = bout(n.G.x), l = n.G.l / 2, h = n.G.h, x = e.G.x.filter((x) => (x > a - l && x < z + l) || (!ailleurs(x, n.G.y) && (point || touche(x, l)))), g = F.x + 0.1 * h - (x[0] - l), d = bout(x) + l + 0.1 * h - F.x - F.w; if (g <= 0 && d <= 0) return { ...n, F };
    F = large(F, g > 0 ? g + 0.15 * h : 0, d > 0 ? d + 0.15 * h : 0); const m = yield* lit(F); if (!m || !sien(m)) break; const pareil = m.t === n.t && Math.abs(m.G.x[0] - a) < 0.1 * h; n = m; if (pareil && x.length === n.t.length) return { ...n, F }; // le même, en entier
  }
  return { ...n, F, marge: 0 }; // il s'élargit toujours, ou ne se lit plus : pas sûr
}
// Tu dis ce que le tableau affiche dans ce cadre (vrai : « 14 », « 9:45 », « 31.4 ») : la grille se pose sur ces chiffres-là, même là où je n'arrivais pas à les lire.
// → comme dans(), ou { eteint } : rien n'est allumé ici, ou { refus } : ce n'est pas ce qu'on y voit (refus : ce que j'y lis, ou « ? »)
function* impose(board, cadre, role, vrai, zones = []) {
  const im = lumiere(board), t = String(vrai).replace(/\D/g, ''), F = { x: cadre.x * im.w, y: cadre.y * im.h, w: cadre.w * im.w, h: cadre.h * im.h }, avis = avisDe(im, cadre, zones), max = CASES[role] || 1; if (!fenetre(im, F) || !t || t.length > max) return { refus: '?' };
  const n = yield* entier(im, board, F, max, avis, role === 'clock', null, zones), E = fenetre(im, n ? n.F : F), lu = n && rendu(im, n).texte, pareil = n && lu.length === t.length && [...lu].every((c, i) => c === '?' || c === t[i]); if (n && !pareil && !n.doute && !lu.includes('?')) return { refus: lu };
  const G0 = pareil ? n.G : yield* place(E, t, vrai, avis); if (!G0) return { refus: '?' }; const G = affine(im, G0, t, avis || undefined), m = G.x.map((x) => mesure(im, caseDe(G, x))), T = G.x.map((x) => traverse(im, caseDe(G, x)));
  const on = [...t].map(chiffre), clairs = m.flatMap((c, i) => c.v.filter((_, q) => on[i][q])), noirs = m.flatMap((c, i) => c.v.map((v, q) => v - 0.9 * T[i][q]).filter((_, q) => !on[i][q])), A = moy(clairs) / 1.05, e = noirs.length ? borne(moy(noirs.map((v) => Math.max(0, v))) / A, 0, 0.5) : 0.1;
  const r = explique(E.petit, E.R, E.vers(G), t), P = new Float64Array(11), ecart = Math.max(...m.map((c, i) => { prix(c, T[i].map(NEUF), A, e, P); return P[CH.indexOf(t[i])] - Math.min(...P); }));
  const bon = Math.min(...clairs) > 0.5 * A && Math.max(0, ...noirs) < 0.85 * A && ecart < 0.8 && (pareil || !n || gain({ t, r }) > 0.9 * gain(n)); // mesuré : dit juste, l'écart est nul (0,6 au plus)
  if (A < 8 || !vif(board, G, t, bon && noirs.length ? 0.28 : 0.4)) return { eteint: true }; if (!bon) return { refus: lu || '?' }; // des traits allumés à côté de traits éteints : c'est allumé, même pâle (mesuré : éteint, 0,20 au plus ; allumé, 0,38 au moins)
  const f = { t, G, A, e, m, note: 0, marge: PLAFOND, l: [...t].map((ch) => ({ ch, note: 0, marge: PLAFOND })), r }; f.sep = role === 'clock' ? separe(t, points(im, G, A, e)) : null; if (max > 1) eteintes(im, f, max); else { f.gauche = []; f.cases = 1; } return { ...rendu(im, f), role, r };
}
// Où sont ces chiffres dans le cadre ? Toutes les tailles et toutes les places possibles, puis les meilleures sont ajustées : celle qui explique le mieux la lumière du cadre
function* place({ petit, R, f, revient }, t, vrai, avis) {
  const l = [], k = t.length, deux = String(vrai).search(/\D/) - 1; for (const h of [0.62, 0.7, 0.78, 0.86, 0.94]) for (const q of avis ? [avis.q] : [0.46, 0.55, 0.64]) for (const vide of k > 1 ? [0.14, 0.24, 0.36] : [0]) for (const p of avis ? [avis.p] : [0, 0.12]) {
    const H = h * f.h, L = q * H, x = [0]; for (let i = 1; i < k; i++) x.push(x[i - 1] + L + vide * H + (i - 1 === deux ? 0.16 * H : 0)); const large = bout(x) + L; if (large > 1.15 * f.w + (t[0] === '1' ? 0.7 * L : 0)) continue; yield;
    for (const u of [0, 0.25, 0.5, 0.75, 1]) for (const v of [0.3, 0.5, 0.7]) { const x0 = f.x - (t[0] === '1' ? 0.7 * L : 0) + L / 2 + u * (f.w + (t[0] === '1' ? 0.7 * L : 0) - large), G = { x: x.map((v) => v + x0), y: f.y + H / 2 + v * (f.h - H), b: 0, l: L, h: H, p }; l.push({ G, r: explique(petit, R, G, t) }); }
  }
  let mieux = null; for (const c of l.sort((a, b) => b.r - a.r).slice(0, 6)) { yield; const G = cale(petit, c.G, t, avis, R), r = explique(petit, R, G, t); if (!mieux || r > mieux.r) mieux = { G, r }; } return mieux && revient(mieux.G);
}
// Un cadre F, et sa lumière réduite pour que les LED, une à une de tout près, se fondent en traits
function fenetre(im, F) {
  const m = 0.3 * F.h, x0 = Math.max(0, Math.floor(F.x - m)), y0 = Math.max(0, Math.floor(F.y - m)), w = Math.min(im.w, Math.ceil(F.x + F.w + m)) - x0, h = Math.min(im.h, Math.ceil(F.y + F.h + m)) - y0; if (w < 8 || h < 12) return null;
  const v = new Float32Array(w * h); for (let y = 0; y < h; y++) v.set(im.v.subarray((y + y0) * im.w + x0, (y + y0) * im.w + x0 + w), y * w);
  const k = Math.max(1, F.h / 60), petit = k > 1 ? reduit({ w, h, v }, cumul(w, h, v), k) : { w, h, v }, kx = w / petit.w, ky = h / petit.h, f = { x: (F.x - x0) / kx, y: (F.y - y0) / ky, w: F.w / kx, h: F.h / ky }, bord = 0.12 * f.h;
  return { x0, y0, w, h, v, petit, f, R: region(petit, Math.max(0, f.x - bord), Math.max(0, f.y - bord), Math.min(petit.w, f.x + f.w + bord), Math.min(petit.h, f.y + f.h + bord)),
    vers: (G) => ({ x: G.x.map((x) => (x - x0) / kx), y: (G.y - y0) / ky, b: G.b, l: G.l / kx, h: G.h / ky, p: G.p }), revient: (G) => ({ x: G.x.map((x) => x * kx + x0), y: G.y * ky + y0, b: G.b, l: G.l * kx, h: G.h * ky, p: G.p }) };
}
function* nombreDans(im, board, F, max, avis, heure, bon = () => true) {
  const E = fenetre(im, F); if (!E) return null; const { x0, y0, petit, R, vers, revient } = E;
  const L = yield* reperes(E, { de: 0.5 * F.h, a: Math.min(E.h, 1.25 * F.h), min: 0.5 }), dans = (F) => (G) => G.x.every((x) => x > F.x - 0.15 * G.h && x < F.x + F.w + 0.15 * G.h) && Math.abs(G.y - F.y - F.h / 2) < 0.35 * F.h && G.h > 0.5 * F.h && G.h < 1.3 * F.h, dedans = dans(F), vus = [];
  for (const c of [...L.filter((c) => c.ch !== '1').slice(0, 10), ...L.filter((c) => c.ch === '1').slice(0, 6)]) {
    yield; const x = c.x + x0, y = c.y + y0; if (vus.some((n) => n.G.x.some((X) => Math.abs(X - x) < 0.4 * n.G.l) && Math.abs(n.G.y - y) < 0.3 * n.G.h && Math.abs(c.h / n.G.h - 1) < 0.15)) continue;
    const seul = c.ch === '1', q = avis ? avis.q : 0.56, G0 = seul ? { x: [x + (c.l - q * c.h) / 2], y, b: 0, l: q * c.h, h: c.h, p: avis ? avis.p : c.p } : { x: [x], y, b: 0, l: c.l, h: c.h, p: c.p }, a = seul || avis ? { p: avis ? avis.p : c.p, q, A: c.A } : undefined; let n = ajuste(im, G0, c.ch, a); if (!n || n.t.includes(' ')) continue;
    if (max > 1) n = etend(im, n, max, a); while (n.t.length > 1 && !dedans(n.G)) { const g = n.G.x[0] < F.x - 0.15 * n.G.h, x = g ? n.G.x.slice(1) : n.G.x.slice(0, -1), r = ajuste(im, { ...n.G, x, y: g ? n.G.y + n.G.b * (n.G.x[1] - n.G.x[0]) : n.G.y }, g ? n.t.slice(1) : n.t.slice(0, -1), a); if (!r) break; n = { ...n, ...r }; } if (dedans(n.G)) { n.r = explique(petit, R, vers(n.G), n.t); vus.push(n); }
  }
  // Le bon nombre est celui qui explique toute la lumière du cadre
  const la = []; for (const n of vus.sort((a, b) => b.r - a.r).filter((n, i, l) => l.findIndex((m) => m.t === n.t) === i).slice(0, 4)) la.push({ ...(yield* acheve(petit, R, { ...n, G: vers(n.G) }, max, avis && { ...avis, A: n.A }, dans(E.f))), A: n.A }); la.sort((a, b) => gain(b) - gain(a)); if (!la.length) return null; yield;
  // Puis la grille est posée au plus juste, et chaque chiffre relu de près : une corde devant un « 0 » n'en fait pas un « 8 ». Un seul trait de travers coûte au moins 5 %
  const finit = (b) => {
    const n0 = { ...b, G: revient(b.G) }; n0.sep = heure ? separe(b.t, points(im, n0.G, b.A)) : null; const v = vide(im, eteintes(im, n0, max)), d = tranche(im, n0.G, b.t, { ...avis, vide: v[1] || !avis || !avis.vide ? v : avis.vide.map((x, i) => (i ? 0.5 * x : 0.5 * x * b.A / avis.A)) }), r = d && (d.t === b.t ? b.r : explique(petit, R, vers(d.G), d.t)); if (!d || !d.accord || r < 0.96 * b.r) return null;
    const n = { ...b, ...d, r }; n.sep = heure ? separe(n.t, points(im, n.G, n.A, n.e)) : null; n.seul = isole(im, n);
    return restes(im, n.G, n.A, n.m, n.t, 0.82, n.sep ? n.sep.i : -1, F) || (avis && avis.q && net(n.t) && Math.abs(forme(n) / avis.q - 1) > 0.2) || !bon(n) ? null : n; };
  let best = finit(la[0]); if (!best) for (const k of [1.15, 0.87, 1.3]) { const m = yield* acheve(petit, R, { ...la[0], G: { ...la[0].G, l: k * la[0].G.l }, t: '8'.repeat(la[0].t.length) }, max, avis && { ...avis, A: la[0].A }, dans(E.f)); if (gain(m) > gain(la[0]) && (best = finit({ ...m, A: la[0].A }))) break; } // rien ne va, ou un trait allumé reste sans explication : le nombre est peut-être plus large, ou plus étroit
  for (const m of la.slice(1)) if (!best && m.t !== la[0].t && gain(m) > 0.5 * gain(la[0])) { yield; best = finit(m); } // ou c'est un autre
  // Il doit être seul (des lettres ont des voisines), et allumé
  if (!best || best.note < (best.marge < 3 ? -4 : -7) || best.seul < (net(best.t) ? 0.75 : 0.92) || !vif(board, best.G, best.t)) return null;
  if (max > 1) eteintes(im, best, max); else { best.gauche = []; best.cases = 1; } return best;
}
module.exports = { cherche, dans, impose, tout, doucement, lire, apprend, lumiere, cadreDe };
