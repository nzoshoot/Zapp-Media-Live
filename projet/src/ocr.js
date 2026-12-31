'use strict';
// TABLO — moteur de lecture des tableaux de score.
// Pipeline : image source -> redressement (4 coins) -> zones -> seuillage -> fusion des points LED
// -> découpe des chiffres -> lecture (7 segments ou apprentissage) -> valeur.

const jpeg = require('jpeg-js'), traits = require('./traits');

function decodeJpeg(buf) {
  const r = jpeg.decode(buf, { useTArray: true, maxMemoryUsageInMB: 2048 });
  return { w: r.width, h: r.height, data: r.data };
}

function encodeJpeg(img, quality = 85) {
  return jpeg.encode({ width: img.w, height: img.h, data: img.data }, quality).data;
}

// ---------- Redressement perspective ----------
// Calcule l'homographie qui envoie les 4 points dst vers les 4 points src.
function homography(dst, src) {
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = dst[i], [u, v] = src[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  // Élimination de Gauss
  const n = 8;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k < n; k++) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  const h = b.map((v, i) => v / A[i][i]);
  return [...h, 1];
}

function boardSize(img, corners) {
  const px = corners.map(([x, y]) => [x * img.w, y * img.h]);
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const wpx = (d(px[0], px[1]) + d(px[3], px[2])) / 2;
  const hpx = (d(px[0], px[3]) + d(px[1], px[2])) / 2;
  const W = 900;
  const H = Math.max(50, Math.round(W * hpx / Math.max(1, wpx)));
  return { W, H };
}

// corners : [[x,y] x4] normalisés 0..1 dans l'ordre haut-gauche, haut-droit, bas-droit, bas-gauche.
function warp(img, corners, W, H) {
  if (!W) ({ W, H } = boardSize(img, corners));
  const src = corners.map(([x, y]) => [x * img.w, y * img.h]);
  const dst = [[0, 0], [W, 0], [W, H], [0, H]];
  const m = homography(dst, src);
  const out = new Uint8ClampedArray(W * H * 4);
  const sw = img.w, sh = img.h, sd = img.data;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const X = x + 0.5, Y = y + 0.5;
      const z = m[6] * X + m[7] * Y + m[8];
      const u = (m[0] * X + m[1] * Y + m[2]) / z - 0.5;
      const v = (m[3] * X + m[4] * Y + m[5]) / z - 0.5;
      const o = (y * W + x) * 4;
      if (u < 0 || v < 0 || u >= sw - 1 || v >= sh - 1) { out[o + 3] = 255; continue; }
      const x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0;
      const i00 = (y0 * sw + x0) * 4, i10 = i00 + 4, i01 = i00 + sw * 4, i11 = i01 + 4;
      for (let c = 0; c < 3; c++) {
        out[o + c] = (sd[i00 + c] * (1 - fx) + sd[i10 + c] * fx) * (1 - fy) +
                     (sd[i01 + c] * (1 - fx) + sd[i11 + c] * fx) * fy;
      }
      out[o + 3] = 255;
    }
  }
  return { w: W, h: H, data: out };
}

// ---------- Outils image ----------
function crop(img, r) {
  const x0 = Math.max(0, Math.round(r.x * img.w)), y0 = Math.max(0, Math.round(r.y * img.h));
  const x1 = Math.min(img.w, Math.round((r.x + r.w) * img.w)), y1 = Math.min(img.h, Math.round((r.y + r.h) * img.h));
  const w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0);
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const so = ((y0 + y) * img.w + x0) * 4;
    data.set(img.data.subarray(so, so + w * 4), y * w * 4);
  }
  return { w, h, data };
}

function rgbToHue(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (d === 0) return { h: 0, s: 0, v: mx };
  let h;
  if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
  h *= 60; if (h < 0) h += 360;
  return { h, s: d / mx, v: mx };
}

function otsu(values) {
  const hist = new Array(256).fill(0);
  for (const v of values) hist[v]++;
  const total = values.length;
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = 0, thr = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t]; if (!wB) continue;
    const wF = total - wB; if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) { best = between; thr = t; }
  }
  return thr;
}

// Masque binaire des pixels "allumés".
// zone.color : null (toutes couleurs) ou teinte en degrés (0 rouge, 30 orange, 120 vert, 210 bleu...)
// zone.sensitivity : 0..100 (50 par défaut). Plus haut = plus de pixels acceptés.
// fixe : seuil déjà connu (celui du cadre, pour regarder autour avec la même exigence)
function litMask(img, zone, fixe) {
  const n = img.w * img.h, v = new Uint8Array(n), mask = new Uint8Array(n), d = img.data;
  const hue = zone.color === null || zone.color === undefined || zone.color === '' ? null : Number(zone.color);
  for (let i = 0, p = 0; i < n; i++, p += 4) v[i] = Math.max(d[p], d[p + 1], d[p + 2]);
  const sens = zone.sensitivity === undefined ? 50 : Number(zone.sensitivity);
  // sens 50 -> seuil Otsu ; 100 -> seuil * 0.55 ; 0 -> seuil * 1.45
  const jour = zone.lumiere || 1, thr = fixe || Math.max(otsu(v) * (1 + (50 - sens) / 110), zone.minBrightness !== undefined ? zone.minBrightness * jour : 70);
  let pale = false; const vif = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (v[i] < thr) continue; // la teinte ne se calcule que pour les points assez clairs
    if (hue === null) { mask[i] = 1; continue; }
    const c = rgbToHue(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
    let dh = Math.abs(c.h - hue); if (dh > 180) dh = 360 - dh;
    // Les LED très lumineuses saturent vers le blanc : on tolère une faible saturation si très brillant.
    if (dh < 45 && c.s > 0.25) mask[i] = vif[i] = 1; else if (c.v > 235 * Math.min(1, jour) && c.s > 0.08 && dh < 70) { mask[i] = 1; pale = true; }
  }
  if (pale) sansPeinture(mask, vif, img.w, img.h);
  return { mask, thr, threshold: Math.round(thr) };
}

// Une LED éblouissante est blanche au centre, mais colorée autour. Un morceau clair sans aucune couleur, c'est du lettrage peint
// (VISITEURS, juste au-dessus du chrono) : collé à un chiffre, il en ferait un autre.
function sansPeinture(mask, vif, w, h) {
  const vu = new Uint8Array(w * h), pile = [];
  for (let i = 0; i < w * h; i++) {
    if (!mask[i] || vu[i]) continue; const bout = [i]; let couleur = 0; vu[i] = 1; pile.push(i);
    while (pile.length) {
      const p = pile.pop(), x = p % w; couleur += vif[p];
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (q >= 0 && q < w * h && mask[q] && !vu[q]) { vu[q] = 1; bout.push(q); pile.push(q); }
    }
    if (couleur < 0.04 * bout.length) for (const q of bout) mask[q] = 0;
  }
}

// Dilatation carrée séparable (fusionne les points LED d'un même segment)
function dilate(mask, w, h, r) {
  if (r <= 0) return mask;
  const tmp = new Uint8Array(w * h), out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    let run = 0;
    const row = y * w;
    // fenêtre glissante horizontale
    for (let x = -r; x < w; x++) {
      const add = x + r; if (add < w && mask[row + add]) run++;
      const rem = x - r - 1; if (rem >= 0 && mask[row + rem]) run--;
      if (x >= 0) tmp[row + x] = run > 0 ? 1 : 0;
    }
  }
  for (let x = 0; x < w; x++) {
    let run = 0;
    for (let y = -r; y < h; y++) {
      const add = y + r; if (add < h && tmp[add * w + x]) run++;
      const rem = y - r - 1; if (rem >= 0 && tmp[rem * w + x]) run--;
      if (y >= 0) out[y * w + x] = run > 0 ? 1 : 0;
    }
  }
  return out;
}

function erode(mask, w, h, r) {
  if (r <= 0) return mask;
  const inv = new Uint8Array(w * h);
  for (let i = 0; i < inv.length; i++) inv[i] = mask[i] ? 0 : 1;
  const d = dilate(inv, w, h, r);
  for (let i = 0; i < d.length; i++) d[i] = d[i] ? 0 : 1;
  return d;
}

function components(mask, w, h) {
  const lab = new Int32Array(w * h), comps = [];
  const stack = [];
  for (let i = 0; i < w * h; i++) {
    if (!mask[i] || lab[i]) continue;
    const id = comps.length + 1;
    let x0 = w, y0 = h, x1 = 0, y1 = 0, area = 0;
    lab[i] = id; stack.push(i);
    while (stack.length) {
      const p = stack.pop(), x = p % w, y = (p / w) | 0;
      area++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      const nb = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1];
      for (const q of nb) if (q >= 0 && mask[q] && !lab[q]) { lab[q] = id; stack.push(q); }
    }
    comps.push({ x0, y0, x1, y1, area });
  }
  comps.lab = lab; return comps; // lab : le numéro du morceau de chaque point, à partir de 1
}

// ---------- Lecture 7 segments ----------
const SEGS = {
  a: [0.32, 0.68, 0.0, 0.13], b: [0.76, 1.0, 0.16, 0.42], c: [0.76, 1.0, 0.58, 0.84],
  d: [0.32, 0.68, 0.87, 1.0], e: [0.0, 0.24, 0.58, 0.84], f: [0.0, 0.24, 0.16, 0.42],
  g: [0.34, 0.66, 0.45, 0.55],
};
const PATTERNS = [
  ['abcdef', 0], ['bc', 1], ['abdeg', 2], ['abcdg', 3], ['bcfg', 4], ['acdfg', 5],
  ['acdefg', 6], ['cdefg', 6], ['abc', 7], ['abcf', 7], ['abcdefg', 8], ['abcdfg', 9], ['abcfg', 9],
];
const SEG_KEYS = 'abcdefg';

function segFill(mask, w, box, seg) {
  const [ax, bx, ay, by] = SEGS[seg];
  const bw = box.x1 - box.x0 + 1, bh = box.y1 - box.y0 + 1;
  const X0 = box.x0 + Math.floor(ax * bw), X1 = box.x0 + Math.max(Math.floor(ax * bw) + 1, Math.ceil(bx * bw));
  const Y0 = box.y0 + Math.floor(ay * bh), Y1 = box.y0 + Math.max(Math.floor(ay * bh) + 1, Math.ceil(by * bh));
  let on = 0, tot = 0;
  for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) { tot++; if (mask[y * w + x]) on++; }
  return tot ? on / tot : 0;
}

function readSevenSeg(mask, w, box, narrow) {
  if (narrow) return { digit: 1, conf: 1, segs: 'bc' };
  const fills = {}; let lit = '';
  for (const s of SEG_KEYS) { fills[s] = segFill(mask, w, box, s); if (fills[s] > 0.45) lit += s; }
  const near = [];
  for (const [p, d] of PATTERNS) {
    let dist = 0, soft = 0;
    for (const s of SEG_KEYS) { const on = p.includes(s); if (on !== lit.includes(s)) dist++; soft += Math.abs((on ? 1 : 0) - fills[s]); }
    if (dist === 0) return { digit: d, conf: 1, segs: lit };
    if (dist === 1) near.push({ d, soft });
  }
  // À un trait près, plusieurs chiffres sont parfois possibles : la quantité de lumière départage ; si elle ne tranche pas, rien n'est lu
  near.sort((a, b) => a.soft - b.soft);
  const other = near.find((n) => n.d !== near[0].d);
  if (!near.length || (other && other.soft - near[0].soft < 0.3)) return { digit: null, conf: 0, segs: lit };
  return { digit: near[0].d, conf: 0.6, segs: lit };
}

// ---------- Apprentissage (police personnalisée) ----------
const GW = 8, GH = 12;
function glyphFeatures(mask, w, box) {
  const bw = box.x1 - box.x0 + 1, bh = box.y1 - box.y0 + 1;
  const f = new Array(GW * GH + 1);
  for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
    const X0 = box.x0 + Math.floor(gx * bw / GW), X1 = box.x0 + Math.max(Math.floor(gx * bw / GW) + 1, Math.floor((gx + 1) * bw / GW));
    const Y0 = box.y0 + Math.floor(gy * bh / GH), Y1 = box.y0 + Math.max(Math.floor(gy * bh / GH) + 1, Math.floor((gy + 1) * bh / GH));
    let on = 0, tot = 0;
    for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) { tot++; if (mask[y * w + x]) on++; }
    f[gy * GW + gx] = tot ? on / tot : 0;
  }
  f[GW * GH] = Math.min(1, bw / bh) * 4; // forme (largeur/hauteur), pondérée
  return f;
}

function readLearned(feat, samples) {
  if (!samples || !samples.length) return { digit: null, conf: 0 };
  const dists = samples.map((s) => {
    let d = 0; for (let i = 0; i < feat.length; i++) d += Math.abs(feat[i] - s.f[i]);
    return { d, digit: s.digit };
  }).sort((a, b) => a.d - b.d);
  const best = dists[0];
  const other = dists.find((x) => x.digit !== best.digit);
  const margin = other ? other.d - best.d : best.d + 10;
  const conf = Math.max(0, Math.min(1, margin / (best.d + 1)));
  if (best.d > 30) return { digit: null, conf: 0 };
  return { digit: best.digit, conf };
}

// ---------- Analyse d'une zone ----------
// zone : { x,y,w,h (normalisés dans le tableau redressé), kind: 'score'|'clock'|'period'|..., mode: 'segments'|'learned',
//          color, sensitivity, join (0..1, fusion des points), samples: [{digit,f}] }
function shearMask(m, w, h, s) {
  if (!s) return { m, w, h };
  const pad = Math.ceil(Math.abs(s) * h / 2) + 1, W = w + pad * 2, out = new Uint8Array(W * h);
  for (let y = 0; y < h; y++) {
    const dx = Math.round(s * (y - h / 2)) + pad;
    for (let x = 0; x < w; x++) if (m[y * w + x]) out[y * W + x + dx] = 1;
  }
  return { m: out, w: W, h };
}

// Chiffres en italique : on essaie plusieurs redressements. Le bon est celui où les chiffres sont les plus étroits (un « 8 » penché, lu
// de travers, a tout d'un « 2 », et « 18 » d'un seul gros « 8 »). Rend les redressements à égalité ou presque, le plus étroit d'abord.
const SHEARS = [0, 0.08, -0.08, 0.16, -0.16, 0.24, -0.24];
function upright(m, w, h, zone) {
  if (zone.mode === 'learned') return [Number(zone.shear) || 0];
  if (zone.shear !== undefined && zone.shear !== null && zone.shear !== 'auto') return [Number(zone.shear)];
  const runs = []; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) { const a = x; while (x < w && m[y * w + x]) x++; runs.push([y, a, x]); }
  const tries = SHEARS.map((sh) => { const on = new Uint8Array(w + h); let cols = 0; for (const [y, a, b] of runs) { const k = Math.round(sh * (y - h / 2)) + (h >> 1); for (let x = a + k; x < b + k; x++) if (!on[x]) { on[x] = 1; cols++; } } return { sh, cols }; });
  const least = Math.min(...tries.map((t) => t.cols)); return tries.filter((t) => t.cols <= least + 0.04 * h).map((t) => t.sh);
}

// Trouve les chiffres dans un masque binaire (W x H)
function extractDigits(m, W, H, zone) {
  let comps = components(m, W, H).filter((c) => c.area > W * H * 0.0015 && !(zone.bas && c.y1 >= zone.bas[1] && c.y0 > zone.bas[0] - 0.1 * H)); // le bout d'un câble n'est pas une virgule
  const maxArea = comps.reduce((a, c) => Math.max(a, c.area), 0);
  // Écarte les parasites : petits morceaux collés au bord de la zone (câble, reflet, logo voisin)
  const touches = (c) => c.x0 === 0 || c.y0 === 0 || c.x1 === W - 1 || c.y1 === H - 1;
  const solid = comps.filter((c) => !touches(c) && c.y1 - c.y0 + 1 >= H * 0.2);
  comps = comps.filter((c) => {
    if (c.area < maxArea * 0.03) return false;
    if (!touches(c) || c.y1 - c.y0 + 1 >= H * 0.3) return true;
    // petit morceau au bord : gardé seulement s'il prolonge un chiffre (chevauchement horizontal)
    return solid.some((S) => Math.min(S.x1, c.x1) - Math.max(S.x0, c.x0) > (c.x1 - c.x0) * 0.5);
  });
  // Points isolés (« : » du chrono, point décimal) : petits et à peu près carrés, jamais fusionnés à un chiffre
  const bigH = comps.reduce((a, c) => Math.max(a, c.y1 - c.y0 + 1), 0);
  const dots = [];
  comps = comps.filter((c) => {
    const w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1;
    const isDot = h < 0.3 * bigH && w < 0.3 * bigH && w / h > 0.4 && w / h < 2.5;
    if (isDot) dots.push(c);
    return !isDot;
  });
  // Regroupe les morceaux qui se chevauchent horizontalement (segments d'un même chiffre)
  comps.sort((a, b) => a.x0 - b.x0);
  const groups = [];
  for (const c of comps) {
    const g = groups.find((G) => Math.min(G.x1, c.x1) - Math.max(G.x0, c.x0) > -1);
    if (g) { g.x0 = Math.min(g.x0, c.x0); g.x1 = Math.max(g.x1, c.x1); g.y0 = Math.min(g.y0, c.y0); g.y1 = Math.max(g.y1, c.y1); g.area += c.area; }
    else groups.push({ ...c });
  }
  // Fusion en cascade (un regroupement peut en rapprocher d'autres)
  let merged = true;
  while (merged) {
    merged = false;
    for (let i = 0; i < groups.length - 1; i++) {
      const a = groups[i], b = groups[i + 1];
      if (b.x0 <= a.x1) { a.x1 = Math.max(a.x1, b.x1); a.y0 = Math.min(a.y0, b.y0); a.y1 = Math.max(a.y1, b.y1); a.area += b.area; groups.splice(i + 1, 1); merged = true; break; }
    }
  }
  if (zone.bas) for (const g of groups) if (g.y1 >= zone.bas[1]) g.y1 = Math.min(g.y1, zone.bas[0]); // un câble passe derrière ce chiffre et continue dessous
  const maxH = groups.reduce((m2, g) => Math.max(m2, g.y1 - g.y0 + 1), 0);
  const digits = [], seps = [];
  const tall = groups.filter((g) => g.y1 - g.y0 + 1 >= 0.55 * maxH);
  const maxW = tall.reduce((m2, g) => Math.max(m2, g.x1 - g.x0 + 1), 0);
  for (const g of groups) {
    const gh = g.y1 - g.y0 + 1, gw = g.x1 - g.x0 + 1;
    if (gh >= 0.55 * maxH && gh >= H * 0.25) {
      const narrow = gw / gh < 0.4 || (maxW / maxH > 0.45 && gw < 0.6 * maxW);
      let res;
      const feat = glyphFeatures(m, W, g);
      if (zone.mode === 'learned') res = readLearned(feat, zone.samples);
      else res = readSevenSeg(m, W, g, narrow);
      digits.push({ box: { x0: g.x0, y0: g.y0, x1: g.x1, y1: g.y1 }, digit: res.digit, conf: res.conf, segs: res.segs, feat });
    } else if (maxH && gh < 0.5 * maxH) {
      seps.push({ x: (g.x0 + g.x1) / 2, cy: ((g.y0 + g.y1) / 2) / H });
    }
  }
  // Un « : » donne deux points superposés : on les réunit en un seul séparateur centré
  dots.sort((a, b) => a.x0 - b.x0);
  for (let i = 0; i < dots.length; i++) {
    const a = dots[i], b = dots[i + 1];
    if (b && Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0) {
      seps.push({ x: (Math.min(a.x0, b.x0) + Math.max(a.x1, b.x1)) / 2, cy: ((a.y0 + b.y1) / 2) / H }); i++;
    } else seps.push({ x: (a.x0 + a.x1) / 2, cy: ((a.y0 + a.y1) / 2) / H });
  }
  seps.sort((a, b) => a.x - b.x);
  // Position verticale relative des séparateurs par rapport à la hauteur des chiffres
  // (valeur du milieu : un bout de lettrage collé à un seul chiffre ne doit pas tout décaler)
  const mid = (v) => { v.sort((a, b) => a - b); return (v[(v.length - 1) >> 1] + v[v.length >> 1]) / 2; };
  const dTop = digits.length ? mid(digits.map((d) => d.box.y0)) : 0;
  const dBot = digits.length ? mid(digits.map((d) => d.box.y1)) : H;
  for (const s of seps) s.pos = (s.cy * H - dTop) / Math.max(1, dBot - dTop);
  // ne garder que les séparateurs situés entre des chiffres
  const sepsIn = seps.filter((s) => digits.some((d) => d.box.x1 < s.x) && digits.some((d) => d.box.x0 > s.x));

  return { digits, seps: sepsIn, maxH };
}

function joinDots(mask, w, h, zone) { // réunit les points LED d'un même segment
  const r = Math.max(0, Math.round(h * (zone.join === undefined ? 0.04 : Number(zone.join))));
  return erode(dilate(mask, w, h, r), w, h, Math.max(0, Math.round(r * 0.6)));
}

// Chiffres d'un masque (brut, et points réunis) pour un redressement donné. Réunir les points soude parfois un « 1 » au chiffre d'à côté, et « 10 »
// devient un gros « 0 » : trop large, ou avec trois traits debout côte à côte, ce qu'aucun chiffre n'a. On le coupe en deux s'il y a, dans
// l'image brute, un vide bien plus grand que celui entre deux LED.
const LARGE = 0.72;
function ratio(d) { // largeur de la case par rapport à sa hauteur : 4 n'a ni barre en haut ni barre en bas, 3 et 7 rien à gauche
  const q = (d.box.x1 - d.box.x0 + 1) / (d.box.y1 - d.box.y0 + 1); return d.digit === 4 ? q / 1.2 : d.digit === 3 || d.digit === 7 ? q + 0.08 : q;
}
function doubled(m, W, b) { // trois traits debout côte à côte, ou un trait deux fois trop épais, au-dessus ou au-dessous de la barre du milieu
  const h = b.y1 - b.y0 + 1, w = b.x1 - b.x0, at = (v, q) => v.sort((p, r) => p - r)[Math.floor(q * v.length)], bars = [];
  for (let x = b.x0 + Math.round(0.4 * w); x <= b.x0 + 0.6 * w; x++) { let n = 0, thin = h; for (let y = b.y0; y <= b.y1 + 1; y++) if (y <= b.y1 && m[y * W + x]) n++; else { if (n) thin = Math.min(thin, n); n = 0; } bars.push(thin); }
  const bands = [[0.2, 0.4], [0.6, 0.8]].map(([p, q]) => { const rows = []; for (let y = b.y0 + Math.round(p * h); y <= b.y0 + q * h; y++) { const runs = []; let n = 0; for (let x = b.x0; x <= b.x1 + 1; x++) if (x <= b.x1 && m[y * W + x]) n++; else { if (n) runs.push(n); n = 0; } if (runs.length) rows.push(runs); } return rows; });
  const thin = Math.min(at(bars, 0.5), ...bands.filter((r) => r.length).map((r) => at(r.map((runs) => Math.min(...runs)), 0.5)));
  // sur les trois quarts des lignes au moins : les deux points du chrono qui touchent un chiffre ne comptent pas
  return bands.some((r) => r.length && at(r.map((runs) => (runs.length > 2 || Math.max(...runs) > 1.6 * thin + 1 ? 1 : 0)), 0.25));
}
function segment(raw, m, w, h, sh, zone) {
  const S = shearMask(m, w, h, sh), look = (M) => {
    const ex = extractDigits(M, S.w, h, zone); if (zone.mode === 'learned') return ex;
    const full = ex.digits.filter((d) => ratio(d) > 0.4), slim = (l) => Math.min(...l.map(ratio)); // dans un nombre, tous les chiffres ont la même largeur, sauf le 1
    for (const d of full) d.twin = doubled(M, S.w, d.box);
    // un trait de plus sans que le chiffre soit plus large que ses voisins : un câble passe devant, ce n'est pas un « 1 » collé
    const clean = full.filter((d) => !d.twin), usual = (q) => clean.length > 0 && q < 1.1 * slim(clean);
    for (const d of full) { const q = ratio(d); d.stuck = q > 0.8 || q > (d.conf < 1 ? 1.25 : 1.45) * slim(full) || (d.twin && !usual(q)); d.wide = d.stuck || q > LARGE; }
    return ex;
  }, ex = look(S.m);
  if (!ex.digits.some((d) => d.wide)) return { S, ...ex };
  const R = shearMask(raw, w, h, sh), T = { ...S, m: Uint8Array.from(S.m) }; let net = null;
  for (const { box: b } of ex.digits.filter((d) => d.wide)) { // chacun pour soi : un voisin illisible n'empêche pas de séparer deux chiffres nets
    const bh = b.y1 - b.y0 + 1, holes = []; let n = 0;
    for (let x = b.x0 + 2; x < b.x1; x++) { let on = 0; for (let y = b.y0; y <= b.y1; y++) on += R.m[y * S.w + x]; if (on <= 0.01 * bh) n++; else { if (n) holes.push({ n, x: x - 1 - (n >> 1) }); n = 0; } }
    holes.sort((p, q) => q.n - p.n); const [big, other] = holes; if (!big || big.n < Math.max(3, 0.035 * bh) || (other && big.n < 1.8 * other.n)) continue;
    const M = Uint8Array.from(T.m); for (let y = b.y0; y <= b.y1; y++) for (let x = big.x - 1; x <= big.x + 1; x++) M[y * S.w + x] = 0;
    const cut = look(M), bouts = cut.digits.filter((d) => d.box.x0 >= b.x0 && d.box.x1 <= b.x1); if (bouts.length === 2 && bouts.every((d) => d.conf === 1 && !d.wide)) { T.m = M; net = cut; }
  }
  // pas de vide net : un chiffre un peu large mais bien formé reste possible, deux chiffres collés non
  const fin = net || ex; for (const d of fin.digits) if (d.stuck || (d.wide && d.conf < 1)) { d.digit = null; d.conf = 0; }
  return { S: net ? T : S, ...fin };
}

// ---------- Où tombent les chiffres ----------
// Dans un nombre, tous les chiffres ont le même haut et le même bas. L'appli retient ces deux lignes sur une lecture nette (zone.lignes, de 0 à 1 sur
// la hauteur du tableau, voir « apprend »). Ensuite, ce qui est peint au-dessus ou au-dessous ne compte plus, et des chiffres qui ne sont plus à leur
// place ne se lisent pas : la caméra a bougé, ou ce n'est pas ce tableau.
const AUTOUR = 0.035, ECART = 0.07; // en part de la hauteur des chiffres : ce qu'on garde au-delà des lignes, et l'écart toléré
const hautDe = (zone, board) => Math.max(0, Math.round(zone.y * board.h)), lignesDe = (zone, board) => zone.lignes && zone.lignes.map((v) => v * board.h - hautDe(zone, board));
function surLignes(zone) { // le cadre va des lignes à 12 % au-delà, comme celui de l'assistant
  if (!zone.lignes) return zone; const [a, b] = zone.lignes, m = 0.12 * (b - a), y = Math.max(0, a - m); return { ...zone, y, h: Math.min(1, b + m) - y };
}
function horsLignes(mask, w, h, zone, board) { // efface, dans le masque d'un cadre, ce qui dépasse des chiffres ; sous le chrono on laisse la place de la virgule
  const l = lignesDe(zone, board); if (!l) return mask;
  const e = AUTOUR * (l[1] - l[0]), y0 = Math.round(l[0] - e), y1 = Math.round(l[1] + (zone.kind === 'clock' ? 0.12 * (l[1] - l[0]) : e));
  if (y0 > 0) mask.fill(0, 0, Math.min(h, y0) * w); if (y1 < h) mask.fill(0, Math.max(0, y1) * w); return mask;
}
// Sous le chrono : [la ligne du bas, la limite de ce qu'on garde]. Une virgule s'arrête avant la limite, un câble qui pend devant le tableau la touche.
const sousLigne = (zone, board) => { const l = zone.kind === 'clock' && lignesDe(zone, board); return l ? { ...zone, bas: [Math.round(l[1]), Math.round(l[1] + 0.12 * (l[1] - l[0])) - 3] } : zone; };
// 1, 4 et parfois 6 n'ont pas de barre en haut ; 1, 4, 7 et parfois 9 pas de barre en bas : ils s'arrêtent un peu avant la ligne
const barre = (d, s) => (d.segs ? d.segs.includes(s) : !(s === 'a' ? [1, 4, 6] : [1, 4, 7, 9]).includes(d.digit));
const aligne = (D, [a, b], e) => { const h = b - a, bon = (v, bar) => v > -e * h && v < (bar ? e : e + 0.1) * h; return D.every((d) => bon(d.box.y0 - a, barre(d, 'a')) && bon(b - d.box.y1 - 1, barre(d, 'd'))); };
const bord = (d, H) => (d.box.y0 <= 0 ? -1 : 0) || (d.box.y1 >= H - 1 ? 1 : 0); // touche le haut ou le bas du cadre
function enPlace(res, zone, board) {
  const l = lignesDe(zone, board), D = res.digits, H = res.size.h; if (l) return aligne(D, l, ECART);
  if (zone.minBrightness === undefined || !D.length) return true; // cadre dessiné à la main, au plus près des chiffres
  // Lignes pas encore connues : un chiffre qui touche le bord du cadre s'arrête juste après, sinon il est soudé à autre chose ; et tous ont le même haut et le même bas
  const suite = (d, dir) => { const h = 0.1 * H / board.h, y = dir < 0 ? zone.y - 2 * h : zone.y + zone.h + h, c = crop(board, { x: (d.box.x0 + res.dx) / board.w, w: (d.box.x1 - d.box.x0 + 1) / board.w, y, h }); return y > 0 && y + h < 1 && litMask(c, zone, res.thr).mask.some(Boolean); };
  const libre = D.filter((d) => !bord(d, H)); if (D.some((d) => bord(d, H) && suite(d, bord(d, H)))) return false;
  return !libre.length || aligne(libre, [Math.min(...libre.map((d) => d.box.y0)), Math.max(...libre.map((d) => d.box.y1)) + 1], 0.12);
}
// Ce que l'appli retient de chaque cadre sur une lecture nette : { id : { clarte, lignes : [haut, bas] } }. Au moindre doute, le nombre est laissé de côté : on réessaiera.
function apprend(board, tous) {
  tous = tous.filter((z) => !parTraits(z)); // les autres retiennent leurs traits eux-mêmes, pendant le match (voir traits.js)
  const out = {}, moy = (v) => v.reduce((a, b) => a + b, 0) / v.length, jour = lumiere(board, tous), zones = tous.map((z) => ({ ...z, lumiere: jour })); if (jour < 0.85) return out; // trop sombre pour apprendre
  for (const { lignes, ...z } of zones) {
    const lit = (cadre) => (isFoul(z) ? readFoul : nombre)(board, cadre, zones); if (temoin(z) && lit(z).ok) out[z.id] = { clarte: clarte(board, z) / jour };
    for (const plus of [0.12, 0]) { // un peu plus haut et plus bas d'abord : réglé sur un 1, un 4 ou un 7, le cadre est trop court
      const y = Math.max(0, z.y - plus * z.h), cadre = { ...z, y, h: Math.min(1, z.y + (1 + plus) * z.h) - y }, r = lit(cadre), top = hautDe(cadre, board); if (!r.digits.length || r.digits.some((d) => d.digit === null)) continue;
      const net = r.digits.filter((d) => !bord(d, r.size.h)), A = net.filter((d) => barre(d, 'a')).map((d) => d.box.y0), B = net.filter((d) => barre(d, 'd')).map((d) => d.box.y1 + 1); if (!A.length || !B.length || net.some((d) => d.conf < 1)) continue;
      const l = [moy(A), moy(B)], h = l[1] - l[0]; if (!aligne(net, l, 0.04) || !r.digits.every(({ box }) => box.y0 < l[0] + 0.17 * h && box.y1 > l[1] - 0.17 * h)) continue;
      (out[z.id] ??= {}).lignes = l.map((v) => (top + v) / board.h); break;
    }
  }
  return out;
}

function analyzeZone(board, zone) {
  const img = crop(board, zone), { mask, thr, threshold } = litMask(img, zone), w = img.w, h = img.h, left = Math.max(0, Math.round(zone.x * board.w)), m0 = joinDots(horsLignes(mask, w, h, zone, board), w, h, zone);
  // à largeur presque égale, on garde la lecture la plus cohérente
  let best = null; const uns = [];
  for (const sh of upright(m0, w, h, zone)) {
    const r = segment(mask, m0, w, h, sh, sousLigne(zone, board)), cost = r.digits.reduce((c, d) => c + (d.digit === null ? 3 : (1 - d.conf) * 2), 0) + Math.abs(sh) * 1.2 + (r.digits.length ? 0 : 99);
    if (!best || cost < best.cost) best = { cost, sh, ...r }; if (r.digits.length && r.digits.every((d) => d.digit === 1)) uns.push({ sh, ...r });
  }
  // Que des « 1 » : seule leur finesse dit leur penchant. Pris droit alors qu'il penche, le bas d'un « 1 » n'est plus à sa place, et il serait refusé
  const fin = (r) => Math.abs(r.sh) * 1.2 + 2 * r.digits.reduce((s, { box: d }) => s + (d.x1 - d.x0 + 1) / (d.y1 - d.y0 + 1), 0) / r.digits.length;
  if (best.digits.length && best.digits.every((d) => d.digit === 1)) best = uns.filter((r) => r.digits.length === best.digits.length).sort((p, q) => fin(p) - fin(q))[0];
  let cut = false; for (let y = 0; y < h && !cut; y++) cut = !!(m0[y * w] || m0[y * w + w - 1]); // une lumière traverse le bord gauche ou droit
  const { digits, seps, S } = best, ok = digits.length > 0 && digits.every((d) => d.digit !== null);
  const text = digits.map((d) => (d.digit === null ? '?' : d.digit)).join('');
  // dx : décalage des boîtes vers le tableau
  return { text, ok, digits, seps, threshold, thr, cadre: zone, shear: best.sh, size: { w: S.w, h }, mask: S.m, cut, dx: left - (S.w - w) / 2, value: ok ? parseValue(zone.kind, digits, seps) : null, conf: digits.length ? Math.min(...digits.map((d) => d.conf)) : 0 };
}

function parseValue(kind, digits, seps) {
  const ds = digits.map((d) => d.digit);
  if (kind !== 'clock') return Number(ds.join(''));
  if (!ds.length) return null;
  // « : » est suivi de deux chiffres, la virgule des dixièmes d'un seul : on compte. La hauteur seule trompe, car sur
  // certains tableaux les deux points se touchent et tombent presque aussi bas qu'une virgule (9:59 devenait 9,5 s).
  const after = (s) => digits.filter((d) => (d.box.x0 + d.box.x1) / 2 > s.x).length;
  const colon = seps.some((s) => after(s) === 2 && s.pos <= 0.85); // tout en bas avec deux chiffres : centièmes
  const dot = !colon && seps.find((s) => after(s) === 1 || (after(s) === 2 && s.pos > 0.85));
  if (dot) {
    if (dot.pos <= 0.68) return null; // « 10:0 » : il manque un chiffre, mieux vaut ne rien lire que lire faux
    const n = ds.length - after(dot), s = Number(ds.slice(0, n).join(''));
    if (s >= 60) return null;
    return { seconds: s + ds[n] / 10, format: 'tenths' };
  }
  if (ds.length <= 2) return { seconds: Number(ds.join('')), format: 'ss' };
  const mm = Number(ds.slice(0, -2).join('')), ss = Number(ds.slice(-2).join(''));
  if (ss >= 60) return null;
  return { seconds: mm * 60 + ss, format: 'mmss' };
}

// Allumé de haut en bas dans la toute dernière colonne de l'image redressée : c'est le mur derrière le tableau, pas un chiffre
function atEdge(on, y0, y1) { const ys = []; for (let y = y0; y <= y1; y++) if (on(y)) ys.push(y); return ys.length > 0.15 * (y1 - y0) && ys[ys.length - 1] - ys[0] > 0.5 * (y1 - y0); }

// ---------- Le cadre suit le nombre ----------
// Une salle se règle souvent avant le match, à 0-0 : chaque cadre ne couvre alors que les chiffres allumés ce jour-là. À 10, le nouveau
// chiffre s'allume à côté du cadre. On regarde donc sur la même ligne, de chaque côté : un chiffre coupé par le bord est repris en entier,
// et les chiffres voisins de même taille et de même couleur sont ajoutés. Jamais au-dessus ni au-dessous : c'est là qu'il y a du lettrage.
// Au moindre doute, rien n'est lu : un score qui manque se voit, un score faux passe à l'antenne.
function around(board, zone, base) {
  const px = zone.h * board.h / board.w, a = Math.max(0, zone.x - 2.2 * px), b = Math.min(1, zone.x + zone.w + 2.2 * px), X = Math.round(a * board.w);
  const top = Math.max(0, Math.round(zone.y * board.h)), H = base.size.h, haut = Math.min(top, Math.round(0.2 * H)), tall = crop(board, { x: a, y: (top - haut) / board.h, w: b - a, h: (haut + 1.2 * H) / board.h });
  const lit = litMask(tall, zone, base.thr).mask, w = tall.w, on = (x, y) => x >= 0 && x < w && lit[(y + haut) * w + x], raw = horsLignes(lit.slice(haut * w, (haut + H) * w), w, H, zone, board); let m = null;
  return {
    dark(x0, x1) { // rien d'allumé sur la ligne entre ces deux abscisses
      let n = 0; for (let y = 0; y < H; y++) for (let x = Math.max(0, Math.round(x0) - X); x < Math.min(w, Math.round(x1) - X); x++) n += raw[y * w + x]; return n < 0.0015 * H * H;
    },
    view(sh) { // les chiffres de la ligne, en pixels du tableau redressé (hauteurs : celles du cadre)
      m = m || joinDots(raw, w, H, zone); const { S, digits, seps } = segment(raw, m, w, H, sh, sousLigne(zone, board)), pad = (S.w - w) / 2, dx = X - pad, tilt = Math.abs(sh) * H / 2;
      // Un « 1 » s'arrête en haut et en bas ; un câble ou un montant continue des deux côtés, aussi fin
      const goes = (d, y0, y1) => { const e = Math.round(0.1 * H); let n = 0; for (let y = y0; y < y1; y++) { if (y + haut < 0 || y + haut >= tall.h) { n++; continue; } const k = Math.round(sh * (y - H / 2)) + pad, X0 = d.x0 - k, X1 = d.x1 - k; if (on(X0 - e, y) || on(X1 + e, y)) continue; for (let x = X0 - 1; x <= X1 + 1; x++) if (on(x, y)) { n++; break; } } return n > (y1 - y0) / 2; };
      const line = (d) => { const h = d.y1 - d.y0, e = Math.round(0.05 * h), f = Math.round(0.15 * h); return d.x1 - d.x0 < 0.4 * h && goes(d, d.y0 - f, d.y0 - e) && goes(d, d.y1 + e, d.y1 + f); };
      const wall = (d) => { const col = X === 0 && d.x0 - pad <= 1 + tilt ? 0 : X + w >= board.w && d.x1 - pad >= w - 2 - tilt ? w - 1 : -1; return col >= 0 && d.x1 - d.x0 < 0.4 * H && atEdge((y) => on(col, y), d.y0, d.y1); };
      return { digits: digits.map(({ box: d }) => ({ x0: d.x0 + dx, x1: d.x1 + dx, y0: d.y0, y1: d.y1, w: d.x1 - d.x0 + 1, h: d.y1 - d.y0 + 1, line: line(d), wall: wall(d) })), seps: seps.map((p) => ({ x: p.x + dx, y: p.cy * H })) };
    },
  };
}

function readNumber(board, cadre, others) {
  const zone = surLignes(cadre), r = nombre(board, zone, others); return r.ok && !(enPlace(r, zone, board) && confirme(r, board)) ? { ...r, ok: false, value: null } : r;
}
// Deuxième lecture, sans seuil. La première en a un : un trait trop pâle ce jour-là passe pour éteint, et « 4 » devient « 1 ». Ici, chaque trait est comparé au creux
// d'à côté (le vide au milieu du haut ou du bas du chiffre) : allumé, il en ressort ; éteint, non, que l'image soit sombre, claire, ou que les LED bavent.
// Un trait entre les deux peut être l'un ou l'autre. Un nombre n'est gardé que si chaque chiffre lu est le seul possible.
const CREUX = [[0.36, 0.64, 0.22, 0.36], [0.36, 0.64, 0.64, 0.78]], RESSORT = 0.38, PLAT = 0.3;
function confirme(r, board) {
  if (r.cadre.minBrightness === undefined) return true; // cadre dessiné à la main : son seuil suit déjà la lumière
  const D = r.digits, top = hautDe(r.cadre, board), px = board.data, cell = Math.max(...D.map((d) => d.box.x1 - d.box.x0 + 1), 0.56 * Math.max(...D.map((d) => d.box.y1 - d.box.y0 + 1)));
  const clair = (b, [ax, bx, ay, by]) => { // clarté moyenne d'une partie du chiffre
    const w = b.x1 - b.x0 + 1, h = b.y1 - b.y0 + 1; let somme = 0, n = 0;
    for (let y = Math.round(b.y0 + ay * h); y < b.y0 + by * h; y++) for (let x = Math.round(b.x0 + ax * w); x < b.x0 + bx * w; x++) { const X = Math.round(x + r.dx - r.shear * (y - r.size.h / 2)), Y = y + top, i = (Y * board.w + X) * 4; n++; if (X >= 0 && Y >= 0 && X < board.w && Y < board.h) somme += Math.max(px[i], px[i + 1], px[i + 2]); }
    return n ? somme / n : 0;
  };
  return D.every(({ box, digit, segs }) => {
    if (!segs) return true; // police apprise : pas de traits
    const un = segs === 'bc', b = un ? { ...box, x0: box.x1 + 1 - cell } : box, [haut, bas] = CREUX.map((c) => clair(b, c)), c = {}; // un « 1 » n'allume que le côté droit de sa case
    for (const s of SEG_KEYS) c[s] = clair(b, SEGS[s]) - (s === 'g' ? Math.max(haut, bas) : 'abf'.includes(s) ? haut : bas);
    const lus = [...segs].map((s) => c[s]).sort((p, q) => p - q), mi = lus[lus.length >> 1], flou = (s) => (un && 'ef'.includes(s)) || (c[s] > PLAT * mi && c[s] < RESSORT * mi); // à gauche d'un « 1 », le chiffre voisin peut être tout proche
    return mi > 0 && PATTERNS.some(([p, d]) => d === digit && [...SEG_KEYS].every((s) => flou(s) || p.includes(s) === c[s] > PLAT * mi)) && !PATTERNS.some(([p, d]) => d !== digit && [...SEG_KEYS].every((s) => flou(s) || p.includes(s) === c[s] > PLAT * mi));
  });
}
function nombre(board, zone, others) {
  const base = analyzeZone(board, zone), clock = zone.kind === 'clock', rien = (r) => ({ ...r, ok: false, value: null });
  if (zone.field === 'none' || !base.digits.length) return base;
  const W = board.w, X0 = zone.x * W, X1 = (zone.x + zone.w) * W, mid = (d) => (d.x0 + d.x1) / 2, reach = zone.field === 'period' ? 0 : clock ? 0.95 : 0.75, sure = base.ok && !base.cut;
  if (sure && !reach) return base;
  const { dark, view } = around(board, zone, base), tall = Math.max(...base.digits.map((d) => d.box.y1 - d.box.y0 + 1));
  if (sure && dark(X0 - (reach + 0.45) * tall, X0) && dark(X1, X1 + ((clock ? reach : 0.45) + 0.55) * tall)) return finish(base, zone, board); // rien d'allumé à côté : le cas ordinaire
  // Le redressement du cadre d'abord ; si un chiffre paraît trop large (deux chiffres qui se touchent), celui qui l'affine le plus.
  // Un voisin grand comme un chiffre mais impossible à reconnaître : dans le doute, rien
  let v = null;
  for (const sh of zone.mode === 'learned' ? [base.shear] : [base.shear, ...SHEARS.filter((q) => q !== base.shear)]) {
    if (v && v.wide <= LARGE) break;
    const { digits, seps } = view(sh), own = digits.filter((d) => !d.wall && Math.min(d.x1, X1) - Math.max(d.x0, X0) > 0.3 * Math.min(d.w, X1 - X0)).sort((a, b) => a.x0 - b.x0); if (!own.length) continue;
    const { h, y0 } = [...own].sort((a, b) => a.h - b.h)[own.length >> 1], like = (d) => d.w < 0.95 * h && d.h > 0.75 * h && d.h < 1.3 * h && Math.abs(d.y0 - y0) < 0.25 * h;
    const close = (d) => (mid(d) < mid(own[0]) ? own[0].x0 - d.x1 < (reach + (own[0].w < 0.4 * h ? 0.45 : 0)) * h : d.x0 - own[own.length - 1].x1 < (clock ? reach : 0.45) * h);
    if (own.some((d) => d.w > 0.95 * h || d.line) || digits.some((d) => !own.includes(d) && !d.line && !d.wall && !like(d) && d.h > 0.6 * h && reach && close(d))) continue;
    const wide = Math.max(...own.map((d) => d.w)) / h; if (!v || wide < v.wide - 0.05) v = { sh, digits, seps, own, h, y0, like, wide };
  }
  if (!v) return rien(base);
  const { digits, seps, own, h, y0, like, sh } = v, near = (a, b) => Math.abs(a - b) < 0.08 * h;
  const seen = own.map((d) => sh === base.shear && base.digits.find(({ box }) => near(d.x0, box.x0 + base.dx) && near(d.x1, box.x1 + base.dx))), whole = own.length === base.digits.length && seen.every(Boolean);
  const row = digits.filter((d) => own.includes(d) || (!d.line && !d.wall && like(d))).sort((a, b) => a.x0 - b.x0);
  // Un « 1 » n'allume que le côté droit de sa case : l'écart se mesure de case à case
  const full = own.filter((d) => d.w >= 0.45 * h), cell = full.length ? Math.max(...full.map((d) => d.w)) : 0.62 * h, one = (d) => d.w < 0.4 * h, left = (d) => (one(d) ? Math.min(d.x0, d.x1 - cell) : d.x0);
  const next = others.filter((o) => o.id !== zone.id && Math.min(o.y + o.h, zone.y + zone.h) - Math.max(o.y, zone.y) > 0.3 * Math.min(o.h, zone.h));
  const taken = (d) => next.some((o) => mid(d) > o.x * W && mid(d) < (o.x + o.w) * W);
  // La période, entre les deux scores et à leur taille, n'a pas toujours de cadre : au milieu du tableau, et loin du chiffre d'à côté, elle n'est pas la suite du score (« 8 », période 2 : ce n'est pas « 82 »)
  const au = (d) => Math.abs((d.x1 - cell / 2) / W - 0.5), seule = (d, c) => !clock && au(c) < 0.07 && au(d) > 0.12 && Math.abs(c.x1 - d.x1) > 1.45 * cell;
  // Les chiffres qui se suivent d'un côté. Si on arrive au nombre d'à côté, la coupure est au plus grand écart (à égalité, au nombre de droite : ils sont calés à droite)
  const follow = (dir, limit) => {
    const out = [], gaps = []; let d = dir < 0 ? own[0] : own[own.length - 1];
    for (let i = row.indexOf(d) + dir; row[i]; i += dir) {
      const c = row[i], gap = dir < 0 ? left(d) - c.x1 : left(c) - d.x1; if (gap > limit * h || seule(d, c)) break;
      gaps.push(gap); if (taken(c)) { const big = Math.max(...gaps) * 0.85, k = gaps.map((g) => g >= big); return out.slice(0, dir < 0 ? k.lastIndexOf(true) : k.indexOf(true)); }
      out.push(c); d = c;
    }
    return out;
  };
  let chain = own;
  if (clock) {
    const after = (l, p) => l.filter((d) => mid(d) > p.x).length, at = (p) => (p.y - y0) / h;
    const p = seps.filter((q) => q.x > own[0].x0 - 1.2 * h && q.x < own[own.length - 1].x1 + 1.2 * h && after(own, q) <= 2 && own.length - after(own, q) <= 2).sort((a, b) => Math.abs(a.x - (own[0].x0 + own[own.length - 1].x1) / 2) - Math.abs(b.x - (own[0].x0 + own[own.length - 1].x1) / 2))[0];
    const L = follow(-1, 0.95), R = follow(1, 0.95);
    if (p) { // deux chiffres après « : », un seul après la virgule, deux au plus avant
      const r = R.slice(0, Math.max(0, (at(p) > 0.85 ? 1 : 2) - after(own, p)));
      chain = [...L.slice(0, Math.max(0, 2 - (own.length - after(own, p)))).reverse(), ...own, ...r];
    } else if (own.length + L.length + R.length <= 4) chain = [...L.reverse(), ...own, ...R];
  } else if (zone.field !== 'period') {
    const pitch = () => chain[1].x1 - chain[0].x1, same = (d) => zone.mode === 'learned' || (d > 0.7 * pitch() && d < 1.3 * pitch());
    for (const c of follow(-1, 0.75)) if (chain.length < 2 || (chain.length === 2 && one(c) && same(chain[0].x1 - c.x1))) chain = [c, ...chain]; else break; // les centaines : toujours un « 1 »
    for (const c of follow(1, 0.45)) if (chain.length < 2 || (chain.length === 2 && one(chain[0]) && same(c.x1 - chain[1].x1))) chain = [...chain, c]; else break; // nombres calés à gauche
  }
  if (whole && base.ok && !base.cut && chain.length === own.length) return finish(base, zone, board); // un chiffre à cheval sur le bord du cadre se relit en entier
  const first = chain[0], last = chain[chain.length - 1], before = digits.filter((d) => d.x1 < first.x0).pop(), behind = digits.find((d) => d.x0 > last.x1), m = 0.15 * h, tilt = Math.abs(sh) * h / 2;
  const x0 = Math.max(0, first.x0 - tilt - (before ? Math.min(m, (first.x0 - before.x1) / 2) : m)), x1 = Math.min(W, last.x1 + 1 + tilt + (behind ? Math.min(m, (behind.x0 - last.x1) / 2) : m));
  const wide = { ...zone, x: x0 / W, w: (x1 - x0) / W }, res = analyzeZone(board, wide);
  // autant de chiffres que prévu, et ceux qui se lisaient déjà en entier se relisent pareil
  if (res.digits.length !== chain.length || own.some((d, i) => seen[i] && seen[i].digit !== null && res.digits[chain.indexOf(d)].digit !== seen[i].digit)) return rien(res);
  return finish(res, wide, board);
}

// 1, 4 et 7 n'ont pas de barre en bas : un cadre réglé sur « 7:14 » coupe presque la virgule de « 31.4 », qui deviendrait « 3:14 ».
// Sans « : » ni virgule, si une lumière dépasse en bas entre deux chiffres, on regarde un peu plus bas ; et si le doute reste, rien n'est lu.
function finish(res, zone, board) {
  if (zone.kind !== 'clock' || !res.ok || res.seps.length) return res;
  const { w, h: H } = res.size, D = res.digits, h = Math.max(...D.map((d) => d.box.y1 - d.box.y0 + 1)), low = Math.max(...D.map((d) => d.box.y1)); let lit = 0;
  for (let i = 1; i < D.length; i++) for (let y = Math.round(low - 0.2 * h); y < H; y++) for (let x = D[i - 1].box.x1 + 2; x < D[i].box.x0 - 1; x++) lit += res.mask[y * w + x];
  if (lit < 0.002 * h * h) return res;
  const again = analyzeZone(board, { ...zone, h: zone.h + 0.14 * h / board.h, shear: res.shear });
  return again.text === res.text ? again : { ...res, ok: false, value: null };
}

// ---------- Fautes d'équipe ----------
// Un seul chiffre, toujours dans la même case : rien à chercher autour. Case éteinte : off. Si d'autres chiffres sont allumés juste à côté
// (le numéro du joueur sanctionné) : near, car sur certains tableaux la case montre alors ses fautes à lui, pas celles de l'équipe.
const parTraits = (z) => z.mode === 'traits', isFoul = (zone) => zone.field === 'homeFouls' || zone.field === 'awayFouls';
function readFoul(board, cadre) {
  const zone = surLignes(cadre), z = { ...zone, kind: 'score', minBrightness: Math.max(120, Number(zone.minBrightness) || 0) }, res = analyzeZone(board, z), H = res.size.h; // des LED éteintes se devinent : jamais sous 120
  const count = (img, skip = () => false) => { const { mask } = litMask(img, z, res.thr); let n = 0; for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) if (mask[y * img.w + x] && !skip(x)) n++; return n; };
  const px = 2 * zone.h * board.h / board.w, a = Math.max(0, zone.x - px), b = Math.min(1, zone.x + zone.w + px), X = Math.round(a * board.w), cell = crop(board, z), left = Math.round(zone.x * board.w) - X;
  const near = count(crop(board, { ...z, x: a, w: b - a }), (x) => x > left - 3 && x < left + cell.w + 3) > 0.02 * H * H, base = { ...res, near, off: false, ok: false, value: null };
  if (count(cell) < 0.004 * cell.w * cell.h) return { ...base, text: '', off: true };
  if (!res.ok || res.digits.length !== 1 || !enPlace(res, zone, board) || !confirme(res, board)) return base;
  const { box, digit } = res.digits[0], mid = (box.x0 + box.x1) / 2 - (res.size.w - cell.w) / 2;
  // trop petit : un reflet ; de haut en bas du cadre : un câble ; un « 1 » n'allume que le côté droit de sa case
  if (box.y1 - box.y0 + 1 < 0.55 * H || (box.y0 === 0 && box.y1 === H - 1) || (digit === 1 && mid < 0.5 * cell.w)) return base;
  return { ...base, ok: true, value: digit };
}

// ---------- La lumière du jour ----------
// D'un match à l'autre, la caméra peut être réglée plus sombre ou plus claire. Le seuil d'un cadre vaut pour la lumière du réglage : il suit celle des LED,
// sinon un « 66 » dont la moitié des traits passe sous le seuil devient « 1 ».
const SOMBRE = 0.6; // en dessous, on ne distingue plus une LED allumée d'une LED éteinte : rien n'est lu
function clarte(board, zone) { // celle des points les plus clairs, de la bonne couleur
  const im = crop(board, zone), d = im.data, n = im.w * im.h, hist = new Uint32Array(256), hue = Number(zone.color);
  for (let i = 0; i < n; i++) { const c = rgbToHue(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]), dh = hueGap(c.h, hue); if ((dh < 45 && c.s > 0.25) || (c.v > 235 && c.s > 0.08 && dh < 70)) hist[c.v]++; }
  let v = 255, somme = hist[255]; while (v > 0 && somme < 0.02 * n) somme += hist[--v]; return v;
}
const temoin = (z) => ['home', 'away', 'clock'].includes(z.field) && z.color !== '' && z.color !== null && z.color !== undefined; // toujours allumés pendant le match
function lumiere(board, zones) { // par rapport au réglage : 1, la même
  const l = zones.filter((z) => temoin(z) && z.clarte).map((z) => clarte(board, z) / z.clarte).sort((a, b) => a - b); return l.length ? l[l.length >> 1] : 1;
}

// ---------- Profil complet ----------
function readZones(board, zones) {
  const results = {}, couleur = zones.filter((z) => !parTraits(z)), jour = lumiere(board, couleur), vus = couleur.map((z) => ({ ...z, lumiere: jour }));
  for (const z of vus) {
    try { results[z.id] = isFoul(z) ? readFoul(board, z) : readNumber(board, z, vus); } catch (e) { results[z.id] = { ok: false, error: e.message }; }
  }
  if (couleur.length < zones.length) { const l = traits.lire(board, zones.filter(parTraits)); for (const z of zones) { const r = l[z.id]; if (!r) continue; if (r.sur) { r.value = parseValue(z.kind, r.digits, r.seps); r.ok = r.value !== null; } results[z.id] = r; } }
  // Que des 8 partout : l'essai des voyants à l'allumage, ou un tableau éteint dont les LED se devinent. Ce n'est pas un score.
  const lus = zones.map((z) => results[z.id]).filter((r) => r.digits && r.digits.length && !r.off), n = lus.reduce((s, r) => s + r.digits.length, 0);
  const voyants = n >= 4 && lus.every((r) => r.digits.every((d, i) => d.digit === 8 || (i === 0 && d.digit === 1 && r.digits.length === 3)));
  if (jour < SOMBRE || voyants) for (const r of Object.values(results)) Object.assign(r, { ok: false, value: null, off: false, ...(jour < SOMBRE && { sombre: true }) });
  return results;
}

function readBoard(img, profile) {
  const board = warp(img, profile.corners);
  return { board, results: readZones(board, profile.zones || []) };
}

// Rend un aperçu du masque d'une zone (pour l'interface de calibrage)
function maskToJpeg(res) {
  const { w, h } = res.size, data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { const v = res.mask[i] ? 255 : 20; data[i * 4] = v; data[i * 4 + 1] = v; data[i * 4 + 2] = v; data[i * 4 + 3] = 255; }
  for (const d of res.digits) {
    const col = d.digit === null ? [255, 60, 60] : [232, 255, 58];
    for (let x = d.box.x0; x <= d.box.x1; x++) for (const y of [d.box.y0, d.box.y1]) { const o = (y * w + x) * 4; data[o] = col[0]; data[o + 1] = col[1]; data[o + 2] = col[2]; }
    for (let y = d.box.y0; y <= d.box.y1; y++) for (const x of [d.box.x0, d.box.x1]) { const o = (y * w + x) * 4; data[o] = col[0]; data[o + 1] = col[1]; data[o + 2] = col[2]; }
  }
  return encodeJpeg({ w, h, data }, 80);
}

// ---------- Détection automatique des nombres du tableau (calibrage en 3 gestes) ----------
// Cherche sur le tableau redressé les groupes de chiffres allumés et devine leur rôle.
const hueGap = (a, b) => { const d = Math.abs(a - b); return d > 180 ? 360 - d : d; };
function findNumbers(board, opts = {}) {
  const W = board.w, H = board.h, n = W * H;
  // Pixels allumés et colorés (les LED) : on écarte le lettrage blanc peint (LOCAUX, VISITEURS...)
  const hue = new Float32Array(n), sat = new Float32Array(n), mask = new Uint8Array(n);
  const vals = new Uint8Array(n);
  for (let i = 0; i < n; i++) { const c = rgbToHue(board.data[i * 4], board.data[i * 4 + 1], board.data[i * 4 + 2]); hue[i] = c.h; vals[i] = c.v; sat[i] = c.s; }
  const white = !!opts.white, clairs = new Uint32Array(256); for (let i = 0; i < n; i++) if (white || sat[i] > 0.35) clairs[vals[i]]++;
  let led = 255, somme = clairs[255]; while (led > 0 && somme < 0.005 * n) somme += clairs[--led]; // clarté des LED sur cette image
  const thr = Math.max(Math.min(150, 0.6 * led), otsu(vals) * 1.25); // assez haut pour ignorer les reflets, sans couper des chiffres en deux sur une image sombre
  for (let i = 0; i < n; i++) mask[i] = vals[i] >= thr && (white || sat[i] > 0.35) ? 1 : 0;
  const r = Math.max(1, Math.round(H * 0.012));
  let m = dilate(mask, W, H, r); m = erode(m, W, H, Math.max(0, Math.round(r * 0.6)));
  const meanHue = (c) => {
    let sx = 0, sy = 0;
    for (let y = c.y0; y <= c.y1; y += 2) for (let x = c.x0; x <= c.x1; x += 2) { const i = y * W + x; if (mask[i]) { const a = hue[i] * Math.PI / 180; sx += Math.cos(a); sy += Math.sin(a); } }
    return ((Math.atan2(sy, sx) * 180 / Math.PI) + 360) % 360;
  };
  const wall = (c) => c.x1 - c.x0 < 0.4 * (c.y1 - c.y0) && ((c.x0 <= 1 && atEdge((y) => mask[y * W], c.y0, c.y1)) || (c.x1 >= W - 2 && atEdge((y) => mask[y * W + W - 1], c.y0, c.y1)));
  const morceaux = components(m, W, H), tout = morceaux.map((c, i) => ({ ...c, ids: [i + 1], w: c.x1 - c.x0 + 1, h: c.y1 - c.y0 + 1 })), comps = empile(tout.filter((c) => c.area > 30 && c.h < H * 0.65).map((c) => ({ ...c, hue: meanHue(c) })))
    .filter((c) => c.h > H * 0.07 && c.h < H * 0.65 && c.w < c.h * 2.9 && c.area > c.w * c.h * 0.12 && !wall(c)); // jusqu'à trois chiffres serrés qui se touchent : la lecture les séparera
  // Grands chiffres : le haut et le bas d'un « 1 » (ou d'un « 0 ») ne se touchent pas toujours. Deux morceaux l'un sur l'autre, presque collés, sont un seul chiffre
  function empile(l) {
    for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
      const a = l[i], b = l[j], x0 = Math.min(a.x0, b.x0), x1 = Math.max(a.x1, b.x1), y0 = Math.min(a.y0, b.y0), y1 = Math.max(a.y1, b.y1), h = y1 - y0 + 1, vide = Math.max(a.y0, b.y0) - Math.min(a.y1, b.y1) - 1;
      if (Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) + 1 < 0.5 * Math.min(a.w, b.w) || vide > Math.min(0.12 * h, 0.03 * H) || h > 0.65 * H || !(white || hueGap(a.hue, b.hue) < 25)) continue;
      l[i] = { ...(a.area > b.area ? a : b), x0, x1, y0, y1, w: x1 - x0 + 1, h, area: a.area + b.area, ids: [...a.ids, ...b.ids] }; l.splice(j, 1); i = -1; break;
    }
    return l;
  }
  comps.sort((a, b) => a.x0 - b.x0);
  // D'un chiffre au suivant, l'écart se mesure de case à case : dans un nombre il reste sous la moitié de la hauteur, un peu plus s'il y a « : » au milieu.
  // Au-delà commence un autre nombre : sur certains tableaux ils se touchent presque. 1, 3 et 7 n'allument pas le côté gauche de leur case : on prend la
  // largeur du chiffre le plus large de cette taille, sur tout le tableau.
  // Chiffres penchés : on prend l'angle qui aligne le mieux les bords droits (tout chiffre allume son côté droit, en haut ou en bas), et tout se mesure redressé.
  // Chaque chiffre ne compte que ses points à lui : penché, le haut d'un « 1 » entre dans la case du « 2 » d'à côté. Élargi, ce « 2 » attirerait la période, et « 12 » deviendrait « 122 »
  const sien = (c, i) => c.ids.includes(morceaux.lab[i]);
  for (const c of comps) { c.g = []; c.d = []; for (let y = c.y0; y <= c.y1; y++) { let u = c.x0, v = c.x1; while (u <= v && !sien(c, y * W + u)) u++; while (v >= u && !sien(c, y * W + v)) v--; if (u <= v) { c.g.push([u, y - H / 2]); c.d.push([v, y - H / 2]); } } }
  let sh = 0, top = -1; for (let k = -5; k <= 30; k++) { let bon = 0; for (const c of comps) { const v = c.d.map(([x, y]) => x + k / 100 * y), mx = Math.max(...v); for (const x of v) if (x > mx - 0.005 * H) bon++; } if (bon > top) { top = bon; sh = k / 100; } }
  for (const c of comps) { c.a = Math.min(...c.g.map(([x, y]) => x + sh * y)); c.b = Math.max(...c.d.map(([x, y]) => x + sh * y)); c.l = c.b - c.a + 1; }
  const plein = (d, h) => d.l >= 0.35 * h && d.l < h, largeur = (h) => Math.max(0, ...comps.filter((d) => plein(d, h) && Math.abs(d.h - h) < 0.15 * h).map((d) => d.l)) || 0.56 * h;
  // Souvent, la période est entre les deux scores, à leur taille : un chiffre au milieu du tableau, loin de ses deux voisins, est un nombre à lui tout seul
  const seule = (c) => {
    const cell = largeur(c.h), au = (d) => Math.abs((d.b - cell / 2) / W - 0.5), ligne = comps.filter((d) => Math.abs(d.h - c.h) < 0.2 * c.h && Math.min(d.y1, c.y1) - Math.max(d.y0, c.y0) > 0.6 * c.h);
    const cotes = [ligne.filter((d) => d.b < c.b).pop(), ligne.find((d) => d.b > c.b)]; return au(c) < 0.07 && cotes.every((d) => d && au(d) > 0.12 && Math.abs(d.b - c.b) > 1.45 * cell);
  };
  const memeNombre = (g, c) => {
    const h0 = Math.max(...g.l.map((d) => d.h), c.h), h = [...g.l, c].some((d) => plein(d, d.h)) ? h0 : 1.12 * h0; // un « 1 » est un peu moins haut
    const cell = largeur(h), der = g.l[g.l.length - 1]; if (seule(c) || seule(der)) return false;
    const dans = (p, d) => p.x0 >= d.x0 && p.x1 <= d.x1 && p.y0 >= d.y0 && p.y1 <= d.y1; // la moitié d'un « 1 » n'est pas un point
    const points = tout.some((p) => !dans(p, c) && !dans(p, der) && p.x0 > der.x1 - 0.1 * h && p.x1 < c.x0 + 0.1 * h && p.y0 > der.y0 + 0.15 * h && p.y1 <= der.y1 + 0.2 * h && p.w < 0.3 * h && p.h < 0.6 * h && p.h > 0.04 * h);
    return (Math.min(c.a, c.b + 1 - cell) - der.b - 1) / h < (points ? 0.9 : 0.44);
  };
  const groups = [];
  for (const c of comps) {
    const g = groups.find((g) => {
      // on compare à la bande de hauteur du premier chiffre (évite d'avaler les reflets)
      const ov = Math.min(g.ry1, c.y1) - Math.max(g.ry0, c.y0);
      const rh = g.ry1 - g.ry0 + 1, hh = Math.min(rh, c.h);
      return ov > hh * 0.6 && Math.max(rh, c.h) / hh < 1.6 && (white || hueGap(g.hue, c.hue) < 25) && memeNombre(g, c);
    });
    if (g) { g.l.push(c); g.x0 = Math.min(g.x0, c.x0); g.x1 = Math.max(g.x1, c.x1); g.y0 = Math.min(g.y0, c.y0); g.y1 = Math.max(g.y1, c.y1); g.h = g.y1 - g.y0 + 1; g.n++; }
    else groups.push({ x0: c.x0, x1: c.x1, y0: c.y0, y1: c.y1, ry0: c.y0, ry1: c.y1, h: c.h, n: 1, hue: c.hue, l: [c] });
  }
  // Un « 1 » seul dont une moitié est trop pâle : on la cherche juste au-dessus et juste au-dessous, sinon le cadre n'aurait que la moitié de la hauteur
  for (const g of groups) for (const c of g.l.some((d) => d.l >= 0.35 * d.h) ? [] : [...g.l]) for (const bas of [false, true]) {
    const [x0, y] = c.g[bas ? c.g.length - 1 : 0], x1 = c.d[bas ? c.d.length - 1 : 0][0], de = Math.round(y + H / 2); let vus = 0, bout = de;
    for (let k = 1; k <= 1.1 * c.h && k - Math.abs(bout - de) < 0.2 * c.h; k++) {
      const Y = bas ? de + k : de - k, dx = Math.round(sh * (de - Y)); if (Y < 0 || Y >= H) break; let n = 0;
      for (let x = Math.max(0, x0 + dx); x <= Math.min(W - 1, x1 + dx); x++) { const i = Y * W + x; if (vals[i] >= 0.4 * led && (white || (sat[i] > 0.35 && hueGap(hue[i], g.hue) < 25))) n++; }
      if (n > 0.25 * (x1 - x0 + 1)) { vus++; bout = Y; } // des points de LED : pas toutes les lignes
    }
    if (vus >= 0.4 * c.h) { g.y0 = Math.min(g.y0, bout); g.y1 = Math.max(g.y1, bout); g.h = g.y1 - g.y0 + 1; }
  }
  // Les voyants (temps morts) l'un sous l'autre, les deux points du chrono : deux ou trois ronds bien pleins. Les traits d'un chiffre, eux, sont longs : ce n'est ni un « 1 », ni une faute, ni une période
  const voyants = (g) => {
    const w = g.x1 - g.x0 + 1, h = g.y1 - g.y0 + 1, c = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) c[y * w + x] = mask[(g.y0 + y) * W + g.x0 + x];
    const l = components(c, w, h), grand = Math.max(...l.map((p) => p.area)), gros = l.filter((p) => p.area > 0.1 * grand); return gros.length < 4 && gros.every((p) => { const a = p.x1 - p.x0 + 1, b = p.y1 - p.y0 + 1; return a > 0.65 * b && a < 1.55 * b && p.area > 0.55 * a * b; });
  };
  const found = [];
  for (const g of groups) {
    if (g.h > H * 0.6 || g.x1 - g.x0 < g.h * 0.15 || (g.l.length === 1 && voyants(g))) continue;
    const mg = g.h * (opts.margin ?? 0.12);
    const x0 = Math.max(0, g.x0 - mg), y0 = Math.max(0, g.y0 - mg), x1 = Math.min(W, g.x1 + mg), y1 = Math.min(H, g.y1 + mg);
    const zone = { x: x0 / W, y: y0 / H, w: (x1 - x0) / W, h: (y1 - y0) / H, color: white ? '' : String(Math.round(g.hue / 5) * 5), sensitivity: 50, mode: 'segments', join: 0.04 };
    zone.minBrightness = white ? 200 : Math.round(Math.min(230, thr * (opts.mbk ?? 1.0)));
    const res = analyzeZone(board, { ...zone, kind: 'clock' });
    if (!res.ok || res.digits.length > 4) continue;
    const edge = g.x0 <= W * 0.01 || g.x1 >= W * 0.99 || g.y0 <= H * 0.005 && g.x1 - g.x0 < g.h * 0.4;
    found.push({ zone, text: res.text, dixiemes: !!res.value && res.value.format === 'tenths', digits: res.digits.length, seps: res.seps.length, h: g.h, cx: (x0 + x1) / 2 / W, edge, conf: res.conf, hue: g.hue, box: g });
  }
  return found;
}

// Les deux compteurs de fautes : un chiffre net de chaque côté, en miroir, de même taille, de même couleur, sur la même ligne.
// Si plusieurs paires conviennent (les temps morts aussi en chiffres, par exemple), aucune n'est choisie.
function foulPair(found, board) {
  const one = found.filter((f) => !f.guess && f.digits === 1 && f.conf === 1 && !f.edge), mid = (f) => (f.box.y0 + f.box.y1) / 2, pairs = [];
  for (const a of one) for (const b of one) {
    const h = Math.max(a.h, b.h);
    if (a.cx < 0.4 && b.cx > 0.6 && Math.abs(a.cx + b.cx - 1) < 0.1 && Math.min(a.h, b.h) > 0.75 * h && Math.abs(mid(a) - mid(b)) < 0.5 * h && hueGap(a.hue, b.hue) < 25) pairs.push([a, b]);
  }
  if (pairs.length !== 1) return null;
  // le cadre couvre toute la case, même si un « 1 » n'en allume que le côté droit
  const [a, b] = pairs[0], h = Math.max(a.h, b.h), w = Math.max(0.72 * h, ...[a, b].filter((f) => f.text !== '1').map((f) => f.box.x1 - f.box.x0 + 1)), m = 0.12 * h, W = board.w, H = board.h;
  for (const [f, guess] of [[a, 'homeFouls'], [b, 'awayFouls']]) {
    const x0 = Math.max(0, Math.min(f.box.x0, f.box.x1 - w) - m), x1 = Math.min(W, f.box.x1 + m), y0 = Math.max(0, mid(f) - h / 2 - m), y1 = Math.min(H, mid(f) + h / 2 + m);
    f.guess = guess; f.zone = { ...f.zone, x: x0 / W, w: (x1 - x0) / W, y: y0 / H, h: (y1 - y0) / H };
  }
  return pairs[0];
}
// En plein match, dans une salle réglée sans les fautes : la paire, ou rien. Tout ce qui touche un nombre déjà réglé est écarté.
function findFouls(board, zones) {
  if (zones.some(parTraits)) return null;
  const found = findNumbers(board);
  for (const f of found) if (zones.some((z) => { const px = 0.8 * z.h * board.h / board.w, a = f.zone; return a.x < z.x + z.w + px && a.x + a.w > z.x - px && Math.min(a.y + a.h, z.y + z.h) - Math.max(a.y, z.y) > 0.3 * Math.min(a.h, z.h); })) f.guess = 'taken';
  const pair = foulPair(found, board); return pair && pair.map((f) => ({ field: f.guess, text: f.text, ...f.zone }));
}

function parCouleur(board, opts = {}) {
  const H = board.h, found = findNumbers(board, opts), white = !!opts.white;
  // Devine. Chrono : 3-4 chiffres et un séparateur, à défaut l'un des deux ; puis le plus grand et le plus au centre.
  const central = (f, k = 120) => f.h - Math.abs(f.cx - 0.5) * k - (f.edge ? 60 : 0), full = (f) => (f.digits >= 3 && f.seps ? 1 : 0);
  const clock = found.filter((f) => f.digits >= 3 || f.seps).sort((a, b) => full(b) - full(a) || central(b) - central(a))[0];
  if (clock) clock.guess = 'clock';
  // Scores : on choisit la paire. Grands, de même taille, sur la même ligne, chacun de son côté : un compteur de fautes
  // aussi haut que les scores n'y ressemble pas, et un score qui touche le bord (coins posés trop serrés) reste un score.
  // Un score caché ou éteint : sa place reste vide, ni la période ni une faute ne la prennent. Chrono au milieu : le tableau est en miroir, un nombre au milieu n'est pas un score.
  const miroir = clock && Math.abs(clock.cx - 0.5) < 0.15, my = (f) => (f.zone.y + f.zone.h / 2) * H, rest = found.filter((f) => !f.guess && f.digits <= 3 && !(miroir && Math.abs(f.cx - 0.5) < 0.1));
  const taille = (f) => (/^1+$/.test(f.text) ? 1.12 : 1) * f.h, petit = (h) => rest.some((f) => !f.edge && f.text !== '1' && h < 0.9 * f.h && h > 0.6 * f.h); // à côté d'un nombre un peu plus grand, ce n'est pas un score. Bien plus grand : deux nombres qui se touchent ; un « 1 » seul : peut-être un reflet
  let pair = null, best = -Infinity;
  for (const a of rest) for (const b of rest) {
    const h = Math.max(taille(a), taille(b));
    if (a === b || a.cx > b.cx || (miroir && (a.cx > 0.5 || b.cx < 0.5)) || Math.abs(my(a) - my(b)) > 0.5 * h || Math.min(taille(a), taille(b)) < 0.7 * h || petit(h)) continue;
    const v = Math.min(taille(a), taille(b)) - Math.max(0, Math.abs(a.h - b.h) - 0.12 * Math.max(a.h, b.h)) - Math.abs(my(a) - my(b)) * 0.5 - (a.cx > 0.5 || b.cx < 0.5 ? 60 : 0)
      + 25 * (Math.min(2, a.digits) + Math.min(2, b.digits)) - 20 * ((a.edge ? 1 : 0) + (b.edge ? 1 : 0)) - (my(a) + my(b)) * 0.05 - 80 * Math.abs(a.cx + b.cx - 1) + 60 * (b.cx - a.cx); // en miroir et loin l'un de l'autre : sur certains tableaux la période est aussi grande, entre les deux
    if (v > best) { best = v; pair = [a, b]; }
  }
  if (pair) { pair[0].guess = 'home'; pair[1].guess = 'away'; }
  else { const seul = rest.filter((f) => !f.edge && Math.abs(f.cx - 0.5) >= 0.1 && !petit(taille(f))).sort((a, b) => b.digits - a.digits || a.h - b.h)[0]; if (seul) seul.guess = seul.cx < 0.5 ? 'home' : 'away'; }
  if (opts.fouls && !white) foulPair(found, board); // avant la période : une faute ne doit pas être prise pour elle
  // période : chiffre seul hors du chrono, au centre avant tout (souvent plus petit que les fautes), jamais un reflet collé au bord
  const inClock = (f) => clock && f.cx > clock.zone.x && f.cx < clock.zone.x + clock.zone.w && f.zone.y + f.zone.h / 2 > clock.zone.y && f.zone.y + f.zone.h / 2 < clock.zone.y + clock.zone.h;
  const per = found.filter((f) => !f.guess && f.digits === 1 && !f.edge && !inClock(f)).sort((a, b) => central(b, 240) - central(a, 240))[0];
  if (per) per.guess = 'period';
  for (const f of found) if (!f.guess) f.guess = 'none';
  if (!found.length && !white) return parCouleur(board, { ...opts, white: true }); // tableau à LED blanches
  return found.filter((f) => f.guess !== 'none' || !inClock(f)).map(({ zone, text, guess }) => ({ zone, text, guess })); // les deux points du chrono ne sont pas un nombre
}

// Un beau tableau se lit par sa couleur, un tableau de mauvaise qualité trait par trait. Laquelle croire ? La même image est un peu décalée, plus claire ou plus sombre, avec du grain, six fois :
// sur un mauvais tableau, la couleur tombe parfois juste au réglage et se trompe ensuite pendant tout le match ; sur un beau tableau, ce sont les traits qui voient des « 1 » partout.
const SURS = ['home', 'away', 'clock'], COUPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 1], [-2, -1]], ALLUMES = [6, 2, 5, 5, 4, 5, 6, 3, 7, 6]; // ALLUMES : combien de traits brillent dans chaque chiffre
function abime({ w, h, data }, k) {
  const d = Buffer.alloc(data.length, 255), [a, b] = COUPS[k], f = k % 2 ? 0.56 : 0.44; let g = 77 + k;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, j = (Math.max(0, Math.min(h - 1, y + b)) * w + Math.max(0, Math.min(w - 1, x + a))) * 4; for (let c = 0; c < 3; c++) { g = (Math.imul(g, 1103515245) + 12345) >>> 0; d[i + c] = Math.max(0, Math.min(255, (data[i + c] + data[j + c]) * f + ((g >>> 16) % 25) - 12)); } }
  return { w, h, data: d };
}
// Combien de fois chaque nombre se relit pareil (tenu, de 0 à 6), et ce que vaut l'ensemble : les traits allumés qu'il explique à chaque fois. Un nombre qui change d'une fois à l'autre compte dix fois moins
function* tenue(copies, found) {
  const zones = found.map((f, i) => ({ id: String(i), field: f.guess, kind: f.guess === 'clock' ? 'clock' : 'score', ...f.zone })); for (const f of found) f.tenu = 0; if (!found.length) return { rates: 0, poids: 0 };
  for (const c of copies) { yield; const l = readZones(c, zones); for (const [i, f] of found.entries()) if (l[i].ok && l[i].text === f.text) f.tenu++; }
  return { rates: found.reduce((s, f) => s + copies.length - f.tenu, 0), poids: found.reduce((s, f) => s + f.tenu * (f.tenu > 4 ? 1 : 0.1) * [...f.text].reduce((t, c) => t + (ALLUMES[c] || 0), 0), 0) };
}
const milieu = (z) => ({ x: z.x + z.w / 2, y: z.y + z.h / 2 }), central = (f) => Math.abs(milieu(f.zone).x - 0.5) < 0.25, touche = (a, b) => { const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); return w > 0 && h > 0 && w * h > 0.2 * Math.min(a.w * a.h, b.w * b.h); };
// Ce nombre peut-il tenir le rôle qui manque ? Le chrono a trois chiffres ou plus, vers le milieu ; un score est de la taille de l'autre, sur sa ligne et de son côté, si l'autre est sûr : le numéro d'un joueur n'en est pas un
function convient(f, base) {
  if (base.some((b) => b.guess !== 'none' && touche(b.zone, f.zone))) return false; const grand = Math.max(0, ...base.filter((b) => b.guess === 'home' || b.guess === 'away').map((b) => b.zone.h)); if (f.guess === 'clock') return f.text.length > 2 && f.zone.h > 0.7 * grand && central(f);
  const autre = base.find((b) => b.guess === (f.guess === 'home' ? 'away' : 'home')); if (!autre || autre.tenu < 4) return false; const a = milieu(autre.zone), b = milieu(f.zone), h = autre.zone.h;
  return Math.abs(a.y - b.y) < 0.35 * h && Math.max(h, f.zone.h) < 1.5 * Math.min(h, f.zone.h) && (b.x < a.x) === (f.guess === 'home');
}
// Sur un beau tableau, un nombre trouvé trait par trait se lit aussi par sa couleur, dans un cadre un peu plus large. Les deux lectures d'accord ? C'est la couleur qui le suivra : elle le relit mieux quand la lumière change
function* enCouleur({ w: L, h: H }, copies, f) {
  for (const m of [0.15, 0.05]) { const { x, y, w, h } = f.zone, b = m * h, a = b * H / L, c = { ...f, doute: undefined, zone: { x: x - a, y: y - b, w: w + 2 * a, h: h + 2 * b } }; yield* tenue(copies, [c]); if (c.tenu > 4) return c; }
  return f;
}
// Mesuré sur 630 tableaux : trois nombres sûrs par la couleur, c'est un beau tableau (sur un mauvais, elle rate au moins deux relectures). Sinon, les scores sont les plus grands nombres : si la couleur en voit de plus grands que les traits, ceux des traits sont
// des numéros de joueurs, et le vrai score est caché ou éteint. Sinon encore, la lecture qui explique le plus de traits l'emporte. Ce qui lui manque, ou ne se relit pas, est pris dans l'autre ; un nombre qui ne se relit pas, ou un chrono loin du milieu, est à vérifier (doute). Pas un seul de sûr ? Ce que la couleur a cru voir n'est pas un nombre : des voyants, un reflet. Un nombre sans rôle qui ne se relit pas non plus
// Par petits morceaux : le direct ne s'arrête pas pendant qu'on cherche
const hauts = (l) => Math.max(0, ...l.filter((f) => f.guess !== 'clock' && f.tenu > 2).map((f) => f.zone.h)); // autour d'un même nombre, le cadre de la couleur est plus grand : jusqu'à 1,14 fois
// La couleur est sûre d'elle : on la croit. Sauf si les traits lisent les mêmes nombres, donnent un autre rôle à un score, et expliquent davantage du tableau : elle n'avait pas vu le vrai score, et prenait les fautes pour lui
function* autreRole(copies, couleur, autres) {
  const vus = couleur.filter((f) => SURS.includes(f.guess)), leur = autres.filter((n) => n.guess !== 'none'), memes = vus.map((f) => leur.find((n) => n.text === f.text && touche(n.zone, f.zone)));
  if (!memes.every(Boolean) || memes.every((n, i) => n.guess === vus[i].guess)) return false;
  const q = (yield* tenue(copies, leur)).poids; return memes.every((n) => n.tenu > 4) && q > (yield* tenue(copies, couleur.map((f) => ({ ...f })))).poids;
}
function* detecte(board, opts = {}) {
  const surs = (l) => l.filter((f) => SURS.includes(f.guess)), vieux = parCouleur(board, opts), vus = surs(vieux), copies = []; for (const k of COUPS.keys()) { yield; copies.push(abime(board, k)); }
  const a = yield* tenue(copies, vus), fin = (l) => (l.some((f) => f.guess !== 'none' && f.tenu > 3) ? l : l.filter((f) => f.zone.mode === 'traits')).filter((f) => f.guess !== 'none' || f.tenu > 3).map(({ tenu, ...f }) => ({ ...f, ...((tenu < 4 || (f.guess === 'clock' && !central(f))) && { doute: true }) }));
  const lue = yield* traits.cherche(board), neuf = lue.map((n) => ({ zone: { ...n.cadre, mode: 'traits', grille: n.grille }, text: n.texte, doute: n.doute, guess: n.role && (opts.fouls || !/Fouls/.test(n.role)) ? n.role : 'none' })), lus = surs(neuf);
  const sure = vus.length === SURS.length && a.rates < 2, litige = sure && (yield* autreRole(copies, vieux, neuf.map((f, i) => ({ ...f, guess: lue[i].role || 'none' }))));
  if (sure && !litige) { yield* tenue(copies, vieux.filter((f) => f.guess === 'none')); return fin(vieux); }
  const b = yield* tenue(copies, lus), beau = !litige && ((hauts(lus) && hauts(vus) > 1.2 * hauts(lus)) || a.poids >= b.poids);
  let base = beau ? vieux : neuf; for (const l of beau ? lus : vus) {
    if (base.some((x) => x.guess === l.guess && x.tenu > 3)) continue; const f = beau ? yield* enCouleur(board, copies, l) : l, reste = base.map((x) => (x.guess === f.guess ? { ...x, guess: 'none' } : x));
    if (!f.doute && f.tenu > 4 && convient(f, reste)) base = [...reste.filter((x) => !touche(x.zone, f.zone)), f];
  }
  yield* tenue(copies, base.filter((f) => f.tenu === undefined)); return fin(base);
}
const autoDetect = (board, opts) => traits.tout(detecte(board, opts));
// Un cadre posé à la main : ce qu'on y lit → { zone, text, ok, doute : un nombre est bien là, mais « ? » pour un chiffre pas sûr }. Rien ne s'y allume encore : il est gardé, et il apprendra pendant le match
// vrai : ce que le tableau y affiche, dit par celui qui règle. eteint : rien n'est allumé ici ; refus : ce n'est pas ce qu'on y voit. point : un simple clic, le cadre se resserre autour du nombre qui est là. Un nombre coupé par son cadre : le cadre s'agrandit. Sinon il reste exactement où il a été posé
function* cale(board, { x, y, w, h }, role, zones = [], vrai = '', point = null) {
  const ici = { x, y, w, h }, d = (vrai ? yield* traits.impose(board, ici, role, vrai, zones) : yield* traits.dans(board, ici, role, zones, point)) || {}, c = d.cadre, m = c && c.h / 6, r = board.h / board.w; // m : un cadre à peine trop juste reste où il a été posé
  const tient = c && x < c.x + m * r && y < c.y + m && x + w > c.x + c.w - m * r && y + h > c.y + c.h - m, a = c && { x: Math.min(x, c.x), y: Math.min(y, c.y) }, ou = !c || (tient && !point) ? ici : point ? c : { ...a, w: Math.max(x + w, c.x + c.w) - a.x, h: Math.max(y + h, c.y + c.h) - a.y }; return { zone: { ...ou, mode: 'traits', ...(d.grille && { grille: vrai ? { ...d.grille, dit: 1 } : d.grille }) }, text: d.texte || '', ok: !!d.grille && !d.doute, ...(d.doute && { doute: true }), ...(d.eteint && { eteint: true }), ...(d.refus && { refus: d.refus }) };
}
// Réglé à 0-0, un cadre n'entoure qu'un chiffre : il va jusqu'au bout du nombre qu'on y lit maintenant (« 14 »). Trait par trait, il a pu être posé à la main : à peine trop juste, il reste où il est
function jusquAuBout(z, r, { w, h }) {
  const t = parTraits(z), c = t ? traits.cadreDe({ w, h }, { ...r.G, x: r.digits.map((d) => d.box.x0) }) : r.cadre, x = Math.min(z.x, c.x), l = Math.max(z.x + z.w, c.x + c.w) - x, H = z.h * h;
  return (t ? (l - z.w) * w > H / 6 : r.digits.some(({ box: d }) => Math.min(d.x0 + r.dx - z.x * w, (z.x + z.w) * w - d.x1 - r.dx) < 0.05 * H)) ? { ...z, x, w: l } : z;
}
// Des cadres déjà posés, sur une nouvelle image : ce qu'on y lit maintenant → { id : comme cale() }. Rien de sûr dans un cadre lu trait par trait ? Ses chiffres y sont cherchés à nouveau, sauf si tu as dit toi-même ce qu'il affiche
function* relit(board, zones) {
  const lu = readZones(board, zones), out = {}; for (const z of zones) {
    yield; const r = lu[z.id] || {}, traits = parTraits(z), sur = !!(traits ? r.sur : r.ok); if (sur || r.off || !traits || (z.grille && z.grille.dit)) { out[z.id] = { zone: sur ? jusquAuBout(z, r, board) : z, text: sur ? r.text : '', ok: sur, ...(r.off && { eteint: true }) }; continue; }
    const d = yield* cale(board, z, z.field, zones); out[z.id] = { ...d, zone: d.ok || !z.grille ? d.zone : z };
  }
  return out;
}
const cadre = (...a) => traits.tout(cale(...a));

// ---------- La preuve par les nombres ----------
// On cherche les nombres du tableau sans rien savoir de la salle : tombent-ils pile sur les cadres du score, de la même couleur, avec les mêmes chiffres ? C'est bien ce tableau, bien placé.
// → ce que cette image apprend de chaque nombre : { id: { color, minBrightness, clarte, lignes } }, ou null.
// place : on sait déjà où est le tableau, le score suffit, et le chrono a le droit d'être caché. Sinon il faut les trois, au bon endroit : des cadres décalés d'un chiffre liraient « 2 » au lieu de « 27 », coupé au bord du tableau.
// Les témoins : la période et le chrono finissent toujours au même endroit (sauf le chrono qui montre des dixièmes, un chiffre plus à gauche sur bien des tableaux). Un score aussi, ou bien il commence au même endroit.
// Cadres dessinés à la main : on ne sait pas les retrouver, ils doivent au moins se lire.
function preuve(board, zones, opts = {}) {
  const neufs = zones.filter(parTraits), autres = zones.filter((z) => !parTraits(z)); if (!neufs.length) return prouve(board, zones, opts);
  const l = readZones(board, neufs), il = neufs.filter((z) => SURS.includes(z.field)), score = zones.filter((z) => ['home', 'away'].includes(z.field)).length > 1; if (!zones.some((z) => SURS.includes(z.field))) return null;
  if (!il.every((z) => (opts.place && score && z.field === 'clock') || (l[z.id].ok && l[z.id].conf === 1 && (z.field !== 'clock' || l[z.id].text.length > 2)))) return null;
  return autres.some((z) => SURS.includes(z.field)) ? prouve(board, autres, opts) : {};
}
function prouve(board, zones, { vus = findNumbers(board), place: sure } = {}) {
  const les = (...f) => zones.filter((z) => f.includes(z.field)), score = les('home', 'away'), surs = !sure || score.length < 2 ? les('home', 'away', 'clock') : score, colore = (z) => z.color !== '' && z.color !== null && z.color !== undefined; if (!surs.length) return null;
  const entier = (z, t) => z.field !== 'clock' || t.length > 2; // « 4:12 » dont on ne voit que le « 2 » n'est pas un chrono
  if (!surs.every(colore)) { const l = readZones(board, zones); return surs.every((z) => l[z.id].ok && entier(z, l[z.id].text)) ? {} : null; }
  const commun = (z, f, x, w) => Math.min(z[x] + z[w], f[x] + f[w]) - Math.max(z[x], f[x]), neuf = {}, vu = {}, cale = {}; // cale : quel bord de ce nombre est à sa place
  const place = ({ zone: f, text }) => { const case1 = text[0] === '1' ? 0.45 * f.h * board.h / board.w : 0; return { ...f, x: f.x - case1, w: f.w + case1 }; }; // un « 1 » n'allume que le côté droit de sa case
  for (const z of zones.filter(colore)) {
    const f = vus.find((v) => { const f = place(v), haut = commun(z, f, 'y', 'h'); return commun(z, f, 'x', 'w') > 0.5 * Math.min(z.w, f.w) && (haut > 0.75 * Math.max(z.h, f.h) || (haut > 0.9 * f.h && f.h > 0.5 * z.h)) && hueGap(Number(z.color), Number(f.color)) <= 30; });
    if (f) { neuf[z.id] = { color: f.zone.color, minBrightness: f.zone.minBrightness, clarte: undefined, lignes: undefined }; vu[z.id] = f; const pas = 0.62 * f.zone.h * board.h / board.w, la = (a, b) => Math.abs(a - b) < 0.3 * pas; cale[z.id] = la(f.zone.x + f.zone.w, z.x + z.w) ? 'droite' : la(f.zone.x, z.x) || la(place(f).x, z.x) ? 'gauche' : ''; } else if (surs.includes(z)) return null;
  }
  const droite = (z) => cale[z.id] === 'droite', fixes = [...les('clock').filter((z) => !z.dixiemes), ...les('period')], temoins = fixes.filter((z) => vu[z.id] && !(z.field === 'clock' && vu[z.id].dixiemes));
  if (!sure && !(temoins.every(droite) && (temoins.length ? score.every((z) => cale[z.id]) : !fixes.length && score.every(droite)))) return null;
  const essai = (l) => l.map((z) => ({ ...z, ...neuf[z.id] })), appris = apprend(board, essai(zones)); for (const id of Object.keys(neuf)) Object.assign(neuf[id], appris[id]);
  const lu = readZones(board, essai(zones)), bon = (z) => lu[z.id].ok && lu[z.id].text === vu[z.id].text; if (!surs.every((z) => bon(z) && entier(z, vu[z.id].text))) return null;
  for (const z of zones) if (neuf[z.id] && !bon(z)) delete neuf[z.id]; return neuf;
}

module.exports = { homography, apprend, retient: traits.apprend, preuve, nombres: findNumbers, autoDetect, detecte, cadre, cale, relit, doucement: traits.doucement, parTraits, findFouls, isFoul, decodeJpeg, encodeJpeg, crop, warp, boardSize, analyzeZone, readZones, readBoard, maskToJpeg, glyphFeatures, parseValue };
