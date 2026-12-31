'use strict';
// Retrouver un tableau déjà réglé dans une image prise d'ailleurs : la caméra a reçu un coup, ou elle est posée à une autre place pour ce match.
// Le modèle est la photo du réglage, sans ses chiffres (ils changent tout le temps) : il reste les inscriptions, le bord du tableau et un peu de mur.
// « cherche » promène ce modèle, tout petit, partout dans l'image ; les meilleures places sont ajustées de plus en plus grand ; puis, morceau par morceau,
// est-ce vraiment lui ? Au moindre doute, il n'est pas trouvé : des cadres mal placés liraient n'importe quoi.
const { boardSize, homography } = require('./ocr');

const MARGE = 0.1, PLUS = 1 + 2 * MARGE; // ce qu'on garde autour du tableau, en part de sa largeur (et de sa hauteur)
const TAILLES = [40, 80, 160, 320]; // le modèle à quatre grandeurs : largeur du tableau, en points
const PETIT = 170; // largeur de l'image où l'on cherche partout

// ---------- L'image ----------
// En gris, à toutes les tailles, les LED allumées remplacées par ce qu'il y a de plus sombre autour : [{ w, h, g : gris, led, W, H, X, Y }], de la plus grande à la plus petite
// large : la largeur donnée à l'image entière. ici : n'en garder qu'un morceau [x0, y0, x1, y1], de 0 à 1 ; W, H : l'image entière à cette taille ; X, Y : où commence le morceau
// Chaque point prend la moyenne de ses voisins : moins de grain, et sur une petite caméra une lettre blanche redevient blanche ; prise pour une LED, elle serait effacée, et c'est elle qu'on suit
function vue(img, large = 960, ici = [0, 0, 1, 1]) {
  const s = Math.max(1, img.w / large), W = Math.round(img.w / s), H = Math.round(img.h / s), bas = (v, m) => Math.max(0, Math.floor(v * m / 8) * 8), X = bas(ici[0], W), Y = bas(ici[1], H), w = Math.min(W, Math.ceil(ici[2] * W)) - X, h = Math.min(H, Math.ceil(ici[3] * H)) - Y;
  const n = Math.max(1, Math.min(4, Math.round(s))), d = img.data, C = [0, 1, 2].map(() => new Float32Array(w * h)), led = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, v = 0, b = 0, vive = 0; const o = y * w + x;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const p = (Math.min(img.h - 1, Math.floor((y + Y + (j + 0.5) / n) * s)) * img.w + Math.min(img.w - 1, Math.floor((x + X + (i + 0.5) / n) * s))) * 4, R = d[p], V = d[p + 1], B = d[p + 2], fort = Math.max(R, V, B);
      r += R; v += V; b += B; if (fort > 130 && fort - Math.min(R, V, B) > 0.35 * fort) vive = 1;
    }
    C[0][o] = r / n / n; C[1][o] = v / n / n; C[2][o] = b / n / n; led[o] = vive;
  }
  const [R, V, B] = C.map((c) => fondu(c, w, h)), g = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) { g[i] = 0.3 * R[i] + 0.59 * V[i] + 0.11 * B[i]; const fort = Math.max(R[i], V[i], B[i]); if (led[i] && fort - Math.min(R[i], V[i], B[i]) < 0.25 * fort) led[i] = 0; }
  const v = [{ w, h, g: eteint(g, led, w, h, W), led, W, H, X, Y }]; while (v[v.length - 1].w > 70) v.push(moitie(v[v.length - 1])); return v;
}
function fondu(c, w, h) {
  const t = new Float32Array(w * h), r = new Float32Array(w * h); for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) t[i] = c[i] + c[x ? i - 1 : i] + c[x < w - 1 ? i + 1 : i];
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) r[i] = (t[i] + t[y ? i - w : i] + t[y < h - 1 ? i + w : i]) / 9; return r;
}
function eteint(g, led, w, h, W) {
  // Le plus sombre tout près, puis le plus clair de ces sombres : un trait fin, comme ceux des chiffres, disparaît ; un mur clair et coloré, qui passe aussi pour une LED, reste jusqu'au bord du tableau.
  // La même distance en part de l'image, grande ou petite
  const R = Math.max(3, Math.round(W / 120)); let a = g;
  for (const plus of [false, true]) for (let r = 1, reste = R; reste > 0; reste -= r, r = Math.min(2 * r, reste)) for (const [dx, dy] of [[r, 0], [0, r]]) {
    const b = new Float32Array(w * h), pas = dy * w + dx;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; let m = a[i]; if (x >= dx && y >= dy && a[i - pas] > m === plus) m = a[i - pas]; if (x + dx < w && y + dy < h && a[i + pas] > m === plus) m = a[i + pas]; b[i] = m; }
    a = b;
  }
  const out = new Float32Array(g);
  for (let i = 0; i < w * h; i++) if (led[i]) { out[i] = a[i]; for (const k of [i + 1, i - 1, i + w, i - w]) if (k >= 0 && k < w * h && !led[k]) out[k] = Math.min(out[k], (g[k] + a[k]) / 2); } // et le halo à moitié
  return out;
}
function moitie({ w, h, g, led, W, H, X, Y }) {
  const l = w >> 1, k = h >> 1, G = new Float32Array(l * k), L = new Uint8Array(l * k);
  for (let y = 0; y < k; y++) for (let x = 0; x < l; x++) { const a = 2 * (y * w + x), i = y * l + x; G[i] = (g[a] + g[a + 1] + g[a + w] + g[a + w + 1]) / 4; L[i] = led[a] | led[a + 1] | led[a + w] | led[a + w + 1]; }
  return { w: l, h: k, g: G, led: L, W: W / 2, H: H / 2, X: X / 2, Y: Y / 2 };
}

// ---------- La place du tableau ----------
// H va du tableau (de -1 à 1 en largeur, de -r à r en hauteur) à l'image (de 0 à 1)
const cadre = (r) => [[-1, -r], [1, -r], [1, r], [-1, r]];
const place = (coins, r) => homography(cadre(r), coins);
const point = (H, x, y) => { const z = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / z, (H[3] * x + H[4] * y + H[5]) / z]; };
const coinsDe = (H, r) => cadre(r).map(([x, y]) => point(H, x, y));
const fois = (A, B) => { const C = []; for (let i = 0; i < 9; i += 3) for (let j = 0; j < 3; j++) C.push(A[i] * B[j] + A[i + 1] * B[3 + j] + A[i + 2] * B[6 + j]); return C.map((v) => v / C[8]); };
const largeur = (c, forme) => (Math.hypot(c[1][0] - c[0][0], (c[1][1] - c[0][1]) * forme) + Math.hypot(c[2][0] - c[3][0], (c[2][1] - c[3][1]) * forme)) / 2; // en part de l'image ; forme : sa hauteur / sa largeur
const taille = (v, H, r, px) => { const l = largeur(coinsDe(H, r), v[0].H / v[0].W); let k = 0; while (k < v.length - 1 && l * v[k].W > 1.45 * px) k++; return v[k]; }; // l'image où le tableau a à peu près la grandeur du modèle
// Le tableau et sa marge, redressés en w x h. Hors de l'image : NaN
function redresse(im, H, w, h, r) {
  const g = new Float32Array(w * h), led = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const X = ((2 * x + 1) / w - 1) * PLUS, Y = ((2 * y + 1) / h - 1) * PLUS * r, z = H[6] * X + H[7] * Y + H[8], u = (H[0] * X + H[1] * Y + H[2]) / z * im.W - im.X - 0.5, v = (H[3] * X + H[4] * Y + H[5]) / z * im.H - im.Y - 0.5, i = y * w + x;
    if (!(z > 0 && u >= 0 && v >= 0 && u < im.w - 1 && v < im.h - 1)) { g[i] = NaN; continue; }
    const a = u | 0, b = v | 0, fx = u - a, fy = v - b, p = b * im.w + a, q = p + im.w;
    g[i] = (im.g[p] * (1 - fx) + im.g[p + 1] * fx) * (1 - fy) + (im.g[q] * (1 - fx) + im.g[q + 1] * fx) * fy; led[i] = im.led[p] | im.led[p + 1] | im.led[q] | im.led[q + 1];
  }
  return { g, led };
}

// ---------- Le modèle ----------
// L'image autour du tableau seulement, à la taille qu'il faut : même tout petit dans une grande image, il garde assez de points (px, sa largeur), et le reste ne coûte rien
function pres(img, coins, px = 176) {
  const l = largeur(coins, img.h / img.w), [xs, ys] = [0, 1].map((k) => coins.map((c) => c[k])), dx = 0.35 * l, dy = dx * img.w / img.h; return vue(img, Math.max(64, Math.min(img.w, px / l)), [Math.max(0, Math.min(...xs) - dx), Math.max(0, Math.min(...ys) - dy), Math.min(1, Math.max(...xs) + dx), Math.min(1, Math.max(...ys) + dy)]);
}
function modele(img, coins, zones) {
  const { W, H: haut } = boardSize(img, coins), r = haut / W, grande = pres(img, coins, 330), suivie = pres(img, coins), H = place(coins, r), tailles = [];
  // Les LED se voient à leur couleur. Un cadre dessiné à la main ne dit pas la sienne : il est effacé en entier, avec la place des chiffres qui manquent
  const vides = zones.filter((z) => z.color === '' || z.color === null || z.color === undefined).map((z) => { const p = z.h * r, avant = ['home', 'away'].includes(z.field) ? 1.7 * p : z.field === 'clock' ? 0.9 * p : 0.1 * p; return [z.x - avant, z.y - 0.08 * z.h, z.x + z.w + 0.12 * p, z.y + 1.08 * z.h]; });
  let lettre = false; // des inscriptions ?
  for (const px of [...TAILLES].reverse()) {
    const w = Math.round(px * PLUS), h = Math.max(8, Math.round(px * r * PLUS)), { g, led } = redresse(taille(px > 200 ? grande : suivie, H, r, px), H, w, h, r), sert = new Uint8Array(w * h);
    const U = (x) => (x + 0.5) / w * PLUS - MARGE, V = (y) => (y + 0.5) / h * PLUS - MARGE; // de 0 à 1 sur le tableau
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, a = U(x), b = V(y); sert[i] = g[i] === g[i] && !(led[i] && a > 0.01 && a < 0.99 && b > 0.01 && b < 0.99) && !vides.some(([x0, y0, x1, y1]) => a > x0 && a < x1 && b > y0 && b < y1) ? 1 : 0; }
    if (px === 320) lettre = inscriptions(g, sert, w, h) >= 8;
    // En grand, le mur ne compte pas : il n'est pas à la même distance que le tableau. Avec des inscriptions, même son bord est inutile. En petit, on garde les deux : seul, sans le mur
    const seul = new Uint8Array(sert), bord = lettre ? -0.012 : 0.025; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = U(x), b = V(y); if (a < -bord || a > 1 + bord || b < -bord / r || b > 1 + bord / r) seul[y * w + x] = 0; }
    tailles.unshift({ px, w, h, g, sert: px < 100 ? sert : seul, seul });
  }
  return { coins, r, H, tailles, lettre, forme: img.h / img.w };
}
function inscriptions(g, sert, w, h) { // combien de morceaux du tableau portent un dessin net ?
  const c = 20, x0 = Math.round(w * MARGE / PLUS) + 6, y0 = Math.round(h * MARGE / PLUS) + 6; let n = 0;
  for (let Y = y0; Y + c < h - y0; Y += c) for (let X = x0; X + c < w - x0; X += c) {
    let k = 0, a = 0, b = 0; for (let y = Y; y < Y + c; y++) for (let x = X; x < X + c; x++) { const i = y * w + x; if (sert[i]) { k++; a += g[i]; b += g[i] * g[i]; } }
    if (k > c * c / 2 && b / k - (a / k) ** 2 > 200) n++;
  }
  return n;
}

// ---------- Ajuster ----------
function resous(A, b) {
  const n = b.length;
  for (let c = 0; c < n; c++) {
    let p = c; for (let l = c + 1; l < n; l++) if (Math.abs(A[l][c]) > Math.abs(A[p][c])) p = l;
    if (!(Math.abs(A[p][c]) > 1e-12)) return null; [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
    for (let l = c + 1; l < n; l++) { const f = A[l][c] / A[c][c]; for (let k = c; k < n; k++) A[l][k] -= f * A[c][k]; b[l] -= f * b[c]; }
  }
  for (let c = n - 1; c >= 0; c--) { for (let k = c + 1; k < n; k++) b[c] -= A[c][k] * b[k]; b[c] /= A[c][c]; }
  return b;
}
// Déplace H, tour après tour, pour que l'image redressée ressemble le plus au modèle (nu : sans regarder le mur) → { H, sosie : ressemblance, de -1 à 1, fixe : il ne bougeait plus }
function ajuste(m, v, H, t, tours, nu) {
  const { px, w, h, g: T, sert: tout, seul } = m.tailles[t], sert = nu ? seul : tout, n = w * h, q = w / 2 / PLUS; let meilleur = { H, sosie: -1 }, total = 0, fixe = false; for (let i = 0; i < n; i++) total += sert[i];
  for (let tour = 0; tour <= tours; tour++) {
    const { g: J } = redresse(taille(v, H, m.r, px), H, w, h, m.r), ok = new Uint8Array(n); let k = 0, a = 0, b = 0, aa = 0, bb = 0, ab = 0;
    for (let i = 0; i < n; i++) if (sert[i] && J[i] === J[i]) { ok[i] = 1; k++; a += T[i]; b += J[i]; aa += T[i] * T[i]; bb += J[i] * J[i]; ab += T[i] * J[i]; }
    if (k < 0.4 * total || k < 60) break;
    a /= k; b /= k; const sa = Math.sqrt(Math.max(1e-6, aa / k - a * a)), sb = Math.sqrt(Math.max(1e-6, bb / k - b * b)), sosie = (ab / k - a * b) / sa / sb;
    if (sosie > meilleur.sosie) meilleur = { H, sosie }; if (tour === tours || sb < 0.5) break;
    const A = Array.from({ length: 8 }, () => new Array(8).fill(0)), B = new Array(8).fill(0), D = new Float64Array(8);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x; if (!ok[i] || !ok[i - 1] || !ok[i + 1] || !ok[i - w] || !ok[i + w]) continue;
      const gx = ((T[i + 1] - T[i - 1]) / sa + (J[i + 1] - J[i - 1]) / sb) / 4 * q, gy = ((T[i + w] - T[i - w]) / sa + (J[i + w] - J[i - w]) / sb) / 4 * q; if (Math.abs(gx) + Math.abs(gy) < 0.02) continue;
      const e = (T[i] - a) / sa - (J[i] - b) / sb, poids = 1 / (1 + 2 * e * e), X = (x + 0.5 - w / 2) / q, Y = (y + 0.5 - h / 2) / q, s = gx * X + gy * Y; // un point qui ne ressemble pas du tout (quelqu'un devant) compte peu
      D[0] = gx * X; D[1] = gx * Y; D[2] = gx; D[3] = gy * X; D[4] = gy * Y; D[5] = gy; D[6] = -s * X; D[7] = -s * Y;
      for (let u = 0; u < 8; u++) { const f = poids * D[u]; B[u] += f * e; for (let l = u; l < 8; l++) A[u][l] += f * D[l]; }
    }
    const moy = A.reduce((s, l, i) => s + l[i], 0) / 8; for (let u = 0; u < 8; u++) { for (let l = 0; l < u; l++) A[u][l] = A[l][u]; A[u][u] += 1e-3 * moy + 1e-9; }
    const d = resous(A, B); if (!d || !d.every(Number.isFinite)) break;
    const grand = Math.max(...d.map(Math.abs)), f = Math.min(1, 0.35 / grand); H = fois(H, [1 + d[0] * f, d[1] * f, d[2] * f, d[3] * f, 1 + d[4] * f, d[5] * f, d[6] * f, d[7] * f, 1]);
    if (grand * q < 0.03) { fixe = true; tours = tour + 1; }
  }
  return { ...meilleur, fixe };
}

// ---------- Est-ce bien lui ? ----------
// Morceau par morceau, le tableau ressemble-t-il à sa photo ? → { n : morceaux comparés, part : ceux qui collent, nets : ceux qui sont identiques, moy : ressemblance moyenne }
// Une lettre bien nette en dit long, un morceau presque uni ne montre guère que le grain de l'image : chacun compte selon son contraste
function accord(m, v, H, t = 2) {
  const { px, w, h, g: T, sert } = m.tailles[t], { g: J } = redresse(taille(v, H, m.r, px), H, w, h, m.r), c = Math.max(6, Math.round(w / 16)), l = [];
  for (let Y = 0; Y + c <= h; Y += c) for (let X = 0; X + c <= w; X += c) {
    let tot = 0, t = 0, tt = 0, k = 0, a = 0, b = 0, aa = 0, bb = 0, ab = 0;
    for (let y = Y; y < Y + c; y++) for (let x = X; x < X + c; x++) { const i = y * w + x; if (!sert[i]) continue; tot++; t += T[i]; tt += T[i] * T[i]; if (J[i] !== J[i]) continue; k++; a += T[i]; b += J[i]; aa += T[i] * T[i]; bb += J[i] * J[i]; ab += T[i] * J[i]; }
    const dit = tt / tot - (t / tot) ** 2; if (tot < 0.35 * c * c || !(dit >= 16)) continue; const poids = dit / (dit + 64); if (k < 0.25 * c * c) { l.push([0, poids]); continue; } // ce morceau est hors de l'image
    const va = aa / k - (a / k) ** 2, vb = bb / k - (b / k) ** 2; l.push([(ab / k - a * b / k / k) / Math.sqrt(Math.max(1, va) * Math.max(1, vb)), poids]);
  }
  const n = l.length, total = l.reduce((s, x) => s + x[1], 0) || 1, de = (f) => l.reduce((s, x) => s + f(x[0]) * x[1], 0) / total; return { n, part: de((x) => (x > 0.5 ? 1 : 0)), nets: de((x) => (x > 0.9 ? 1 : 0)), moy: de((x) => Math.max(0, x)) };
}

const lui = (a) => a.n >= 8 && a.part >= 0.6 && a.moy >= 0.5; // un autre tableau ne colle presque nulle part, sauf un tableau tout nu, qui ressemble à tous les tableaux nus : ses chiffres trancheront

// ---------- Chercher partout ----------
// Le tableau peut être ailleurs dans l'image, plus petit ou plus grand. Par petits morceaux : entre deux, le direct continue.
function* cherche(m, v) {
  const im = v.find((x) => x.w <= PETIT), { w, h, g, sert } = m.tailles[1], mil = [0, 1].map((k) => m.coins.reduce((s, c) => s + c[k], 0) / 4), pts = [], places = [];
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (sert[y * w + x]) { const [a, b] = point(m.H, ((2 * x + 1) / w - 1) * PLUS, ((2 * y + 1) / h - 1) * PLUS * m.r); pts.push([a - mil[0], b - mil[1], g[y * w + x]]); }
  const n = pts.length, moy = pts.reduce((s, p) => s + p[2], 0) / n, ec = Math.sqrt(pts.reduce((s, p) => s + (p[2] - moy) ** 2, 0) / n), val = Float32Array.from(pts, (p) => (p[2] - moy) / ec), forme = im.h / im.w / m.forme;
  for (let e = Math.min(0.35, 0.16 / largeur(m.coins, m.forme)); e < 2.6; e *= 1.13) { // de trois fois plus petit (ou d'un sixième de l'image : la photo du téléphone est souvent prise de tout près) à presque trois fois plus grand
    const X = pts.map((p) => Math.round(p[0] * e * im.w)), Y = pts.map((p) => Math.round(p[1] * e / forme * im.h)), bornes = (l) => [Math.min(...l), Math.max(...l)], [x0, x1] = bornes(X), [y0, y1] = bornes(Y), saut = Int32Array.from(X, (x, i) => Y[i] * im.w + x), pas = Math.max(1, Math.round((x1 - x0) / 60)), l = [];
    for (let y = -y0; y < im.h - y1; y += pas) for (let x = -x0; x < im.w - x1; x += pas) { // presque tout entier dans l'image
      const o = y * im.w + x; let b = 0, bb = 0, ab = 0; for (let i = 0; i < n; i++) { const p = im.g[o + saut[i]]; b += p; bb += p * p; ab += p * val[i]; }
      const vb = bb / n - (b / n) ** 2, s = ab / n / Math.sqrt(vb); if (vb > 9 && s > 0.25) l.push([s, x, y]);
    }
    l.sort((p, q) => q[0] - p[0]); const pris = [], loin = (p, q) => Math.abs(p[1] - q[1]) >= Math.max(2, (x1 - x0) * 0.06) || Math.abs(p[2] - q[2]) >= Math.max(2, (y1 - y0) * 0.06);
    for (const p of l) { if (pris.length === 4) break; if (pris.every((q) => loin(p, q))) pris.push(p); }
    for (const [s, x, y] of pris) places.push({ s, coins: m.coins.map(([a, b]) => [(a - mil[0]) * e + (x + 0.5) / im.w, (b - mil[1]) * e / forme + (y + 0.5) / im.h]) });
    yield;
  }
  const bonnes = places.sort((p, q) => q.s - p.s).slice(0, 20), fin = [];
  for (const nu of [false, true]) { // avec le mur, puis sans : une banderole, un tableau suspendu, et le mur ne ressemble plus à rien
    let l = bonnes.map((p) => ({ H: place(p.coins, m.r) }));
    for (const [t, garde] of [[0, 8], [1, 4], [2, 4]]) { const suite = []; for (const x of l) { suite.push(ajuste(m, v, x.H, t, 12, nu)); yield; } l = suite.sort((p, q) => q.sosie - p.sosie).slice(0, garde); }
    fin.push(...l);
  }
  let mieux = null; const juge = (x) => { const a = accord(m, v, x.H); if (!mieux || a.moy > mieux.moy) mieux = { H: x.H, ...a }; }; for (const x of fin) juge(x); if (!mieux) return null; yield;
  if (mieux.moy < 0.85) for (const nu of [false, true]) { let x = mieux; for (const t of [0, 1, 2]) { x = ajuste(m, v, x.H, t, 20, nu); yield; } juge(x); } // tout près, mais coincé (la caméra est passée de l'autre côté du tableau) : un tour de plus, depuis là
  const { H } = ajuste(m, v, mieux.H, 3, 8); return lui(accord(m, v, H)) ? { coins: coinsDe(H, m.r) } : null;
}

// ---------- Suivre ----------
// Le tableau est-il toujours à cette place, à peu de chose près ? À faire avant chaque lecture. Seuls ses alentours sont regardés, préparés comme la photo du réglage.
// → { coins, bouge : nettement déplacé } ou null : parti trop loin, ou caché. Seulement à moitié caché, sans que la caméra ait bougé, il compte encore : ce qui dépasse se lit.
// neuf : cette place vient d'être trouvée, il faut le voir en entier pour y croire.
function suit(m, img, coins, neuf) {
  const v = pres(img, coins), H = place(coins, m.r), l = largeur(coins, m.forme), [part, moy] = m.lettre ? [0.85, 0.7] : [0.9, 0.85]; let mieux = null; // des inscriptions ne ressemblent à rien d'autre : même brouillées par une mauvaise caméra, elles suffisent
  for (const tailles of [[2], [0, 1, 2]]) { // sur place ; sinon, après un coup, en petit d'abord : de loin, un coin ne reste pas accroché une lettre à côté
    let x = { H }; for (const t of tailles) x = ajuste(m, v, x.H, t, 10);
    const a = accord(m, v, x.H); if (!(x.fixe && a.n >= 8 && a.part >= part && a.moy >= moy) || (mieux && a.moy <= mieux.moy)) continue; // il doit se voir en entier
    const c = coinsDe(x.H, m.r), bouge = c.some(([x1, y1], i) => Math.hypot(x1 - coins[i][0], (y1 - coins[i][1]) * m.forme) > 0.004 * l); mieux = { coins: bouge || m.lettre ? c : coins, bouge, moy: a.moy }; if (!bouge) break;
  }
  if (mieux) return { coins: mieux.coins, bouge: mieux.bouge }; if (neuf) return null; const { n, nets } = accord(m, v, H); return n >= 8 && nets >= (m.lettre ? 0.4 : 0.55) ? { coins, bouge: false } : null; // des morceaux intacts, exactement à leur place
}
module.exports = { vue, modele, suit, cherche };
