'use strict';
// TABLO — moteur de lecture des tableaux de score.
// Pipeline : image source -> redressement (4 coins) -> zones -> seuillage -> fusion des points LED
// -> découpe des chiffres -> lecture (7 segments ou apprentissage) -> valeur.

const jpeg = require('jpeg-js');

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
  const thr = fixe || Math.max(otsu(v) * (1 + (50 - sens) / 110), zone.minBrightness !== undefined ? zone.minBrightness : 70);
  for (let i = 0; i < n; i++) {
    if (v[i] < thr) continue; // la teinte ne se calcule que pour les points assez clairs
    if (hue === null) { mask[i] = 1; continue; }
    const c = rgbToHue(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
    let dh = Math.abs(c.h - hue); if (dh > 180) dh = 360 - dh;
    // Les LED très lumineuses saturent vers le blanc : on tolère une faible saturation si très brillant.
    if ((dh < 45 && c.s > 0.25) || (c.v > 235 && c.s > 0.08 && dh < 70)) mask[i] = 1;
  }
  return { mask, thr, threshold: Math.round(thr) };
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
  return comps;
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
  let comps = components(m, W, H).filter((c) => c.area > W * H * 0.0015);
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
  const R = shearMask(raw, w, h, sh), T = { ...S, m: Uint8Array.from(S.m) }; let cuts = 0;
  for (const { box: b } of ex.digits.filter((d) => d.wide)) {
    const bh = b.y1 - b.y0 + 1, holes = []; let n = 0;
    for (let x = b.x0 + 2; x < b.x1; x++) { let on = 0; for (let y = b.y0; y <= b.y1; y++) on += R.m[y * S.w + x]; if (on <= 0.01 * bh) n++; else { if (n) holes.push({ n, x: x - 1 - (n >> 1) }); n = 0; } }
    holes.sort((p, q) => q.n - p.n); const [big, other] = holes; if (!big || big.n < Math.max(3, 0.035 * bh) || (other && big.n < 1.8 * other.n)) continue;
    for (let y = b.y0; y <= b.y1; y++) for (let x = big.x - 1; x <= big.x + 1; x++) T.m[y * S.w + x] = 0; cuts++;
  }
  if (cuts) { const cut = look(T.m); if (cut.digits.length === ex.digits.length + cuts && cut.digits.every((d) => d.conf === 1 && !d.wide)) return { S: T, ...cut }; }
  // pas de vide net : un chiffre un peu large mais bien formé reste possible, deux chiffres collés non
  for (const d of ex.digits) if (d.stuck || (d.wide && d.conf < 1)) { d.digit = null; d.conf = 0; }
  return { S, ...ex };
}

function analyzeZone(board, zone) {
  const img = crop(board, zone), { mask, thr, threshold } = litMask(img, zone), w = img.w, h = img.h, left = Math.max(0, Math.round(zone.x * board.w)), m0 = joinDots(mask, w, h, zone);
  // à largeur presque égale, on garde la lecture la plus cohérente
  let best = null;
  for (const sh of upright(m0, w, h, zone)) {
    const r = segment(mask, m0, w, h, sh, zone), cost = r.digits.reduce((c, d) => c + (d.digit === null ? 3 : (1 - d.conf) * 2), 0) + Math.abs(sh) * 1.2 + (r.digits.length ? 0 : 99);
    if (!best || cost < best.cost) best = { cost, sh, ...r };
  }
  let cut = false; for (let y = 0; y < h && !cut; y++) cut = !!(m0[y * w] || m0[y * w + w - 1]); // une lumière traverse le bord gauche ou droit
  const { digits, seps, S } = best, ok = digits.length > 0 && digits.every((d) => d.digit !== null);
  const text = digits.map((d) => (d.digit === null ? '?' : d.digit)).join('');
  // dx : décalage des boîtes vers le tableau
  return { text, ok, digits, seps, threshold, thr, shear: best.sh, size: { w: S.w, h }, mask: S.m, cut, dx: left - (S.w - w) / 2, value: ok ? parseValue(zone.kind, digits, seps) : null, conf: digits.length ? Math.min(...digits.map((d) => d.conf)) : 0 };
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
  const lit = litMask(tall, zone, base.thr).mask, w = tall.w, on = (x, y) => x >= 0 && x < w && lit[(y + haut) * w + x], raw = lit.slice(haut * w, (haut + H) * w); let m = null;
  return {
    dark(x0, x1) { // rien d'allumé sur la ligne entre ces deux abscisses
      let n = 0; for (let y = 0; y < H; y++) for (let x = Math.max(0, Math.round(x0) - X); x < Math.min(w, Math.round(x1) - X); x++) n += lit[(y + haut) * w + x]; return n < 0.0015 * H * H;
    },
    view(sh) { // les chiffres de la ligne, en pixels du tableau redressé (hauteurs : celles du cadre)
      m = m || joinDots(raw, w, H, zone); const { S, digits, seps } = segment(raw, m, w, H, sh, zone), pad = (S.w - w) / 2, dx = X - pad, tilt = Math.abs(sh) * H / 2;
      // Un « 1 » s'arrête en haut et en bas ; un câble ou un montant continue des deux côtés, aussi fin
      const goes = (d, y0, y1) => { const e = Math.round(0.1 * H); let n = 0; for (let y = y0; y < y1; y++) { if (y + haut < 0 || y + haut >= tall.h) { n++; continue; } const k = Math.round(sh * (y - H / 2)) + pad, X0 = d.x0 - k, X1 = d.x1 - k; if (on(X0 - e, y) || on(X1 + e, y)) continue; for (let x = X0 - 1; x <= X1 + 1; x++) if (on(x, y)) { n++; break; } } return n > (y1 - y0) / 2; };
      const line = (d) => { const h = d.y1 - d.y0, e = Math.round(0.05 * h), f = Math.round(0.15 * h); return d.x1 - d.x0 < 0.4 * h && goes(d, d.y0 - f, d.y0 - e) && goes(d, d.y1 + e, d.y1 + f); };
      const wall = (d) => { const col = X === 0 && d.x0 - pad <= 1 + tilt ? 0 : X + w >= board.w && d.x1 - pad >= w - 2 - tilt ? w - 1 : -1; return col >= 0 && d.x1 - d.x0 < 0.4 * H && atEdge((y) => on(col, y), d.y0, d.y1); };
      return { digits: digits.map(({ box: d }) => ({ x0: d.x0 + dx, x1: d.x1 + dx, y0: d.y0, y1: d.y1, w: d.x1 - d.x0 + 1, h: d.y1 - d.y0 + 1, line: line(d), wall: wall(d) })), seps: seps.map((p) => ({ x: p.x + dx, y: p.cy * H })) };
    },
  };
}

function readNumber(board, zone, others) {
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
  const next = others.filter((o) => o !== zone && Math.min(o.y + o.h, zone.y + zone.h) - Math.max(o.y, zone.y) > 0.3 * Math.min(o.h, zone.h));
  const taken = (d) => next.some((o) => mid(d) > o.x * W && mid(d) < (o.x + o.w) * W);
  // Les chiffres qui se suivent d'un côté. Si on arrive au nombre d'à côté, la coupure est au plus grand écart (à égalité, au nombre de droite : ils sont calés à droite)
  const follow = (dir, limit) => {
    const out = [], gaps = []; let d = dir < 0 ? own[0] : own[own.length - 1];
    for (let i = row.indexOf(d) + dir; row[i]; i += dir) {
      const c = row[i], gap = dir < 0 ? left(d) - c.x1 : left(c) - d.x1; if (gap > limit * h) break;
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
  if (whole && base.ok && chain.length === own.length) return finish(base, zone, board);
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
const isFoul = (zone) => zone.field === 'homeFouls' || zone.field === 'awayFouls';
function readFoul(board, zone) {
  const z = { ...zone, kind: 'score', minBrightness: Math.max(120, Number(zone.minBrightness) || 0) }, res = analyzeZone(board, z), H = res.size.h; // des LED éteintes se devinent : jamais sous 120
  const count = (img, skip = () => false) => { const { mask } = litMask(img, z, res.thr); let n = 0; for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) if (mask[y * img.w + x] && !skip(x)) n++; return n; };
  const px = 2 * zone.h * board.h / board.w, a = Math.max(0, zone.x - px), b = Math.min(1, zone.x + zone.w + px), X = Math.round(a * board.w), cell = crop(board, z), left = Math.round(zone.x * board.w) - X;
  const near = count(crop(board, { ...z, x: a, w: b - a }), (x) => x > left - 3 && x < left + cell.w + 3) > 0.02 * H * H, base = { ...res, near, off: false, ok: false, value: null };
  if (count(cell) < 0.004 * cell.w * cell.h) return { ...base, text: '', off: true };
  if (!res.ok || res.digits.length !== 1) return base;
  const { box, digit } = res.digits[0], mid = (box.x0 + box.x1) / 2 - (res.size.w - cell.w) / 2;
  // trop petit : un reflet ; de haut en bas du cadre : un câble ; un « 1 » n'allume que le côté droit de sa case
  if (box.y1 - box.y0 + 1 < 0.55 * H || (box.y0 === 0 && box.y1 === H - 1) || (digit === 1 && mid < 0.5 * cell.w)) return base;
  return { ...base, ok: true, value: digit };
}

// ---------- Profil complet ----------
function readZones(board, zones) {
  const results = {};
  for (const z of zones) {
    try { results[z.id] = isFoul(z) ? readFoul(board, z) : readNumber(board, z, zones); } catch (e) { results[z.id] = { ok: false, error: e.message }; }
  }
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
  const thr = Math.max(150, otsu(vals) * 1.25); // assez haut pour ignorer les reflets
  const white = !!opts.white;
  for (let i = 0; i < n; i++) mask[i] = vals[i] >= thr && (white || sat[i] > 0.35) ? 1 : 0;
  const r = Math.max(1, Math.round(H * 0.012));
  let m = dilate(mask, W, H, r); m = erode(m, W, H, Math.max(0, Math.round(r * 0.6)));
  const meanHue = (c) => {
    let sx = 0, sy = 0;
    for (let y = c.y0; y <= c.y1; y += 2) for (let x = c.x0; x <= c.x1; x += 2) { const i = y * W + x; if (mask[i]) { const a = hue[i] * Math.PI / 180; sx += Math.cos(a); sy += Math.sin(a); } }
    return ((Math.atan2(sy, sx) * 180 / Math.PI) + 360) % 360;
  };
  const wall = (c) => c.x1 - c.x0 < 0.4 * (c.y1 - c.y0) && ((c.x0 <= 1 && atEdge((y) => mask[y * W], c.y0, c.y1)) || (c.x1 >= W - 2 && atEdge((y) => mask[y * W + W - 1], c.y0, c.y1)));
  const comps = components(m, W, H).map((c) => ({ ...c, w: c.x1 - c.x0 + 1, h: c.y1 - c.y0 + 1 }))
    .filter((c) => c.h > H * 0.07 && c.h < H * 0.65 && c.w < c.h * 1.3 && c.area > c.w * c.h * 0.12 && !wall(c))
    .map((c) => ({ ...c, hue: meanHue(c) }));
  comps.sort((a, b) => a.x0 - b.x0);
  const groups = [];
  for (const c of comps) {
    const g = groups.find((g) => {
      // on compare à la bande de hauteur du premier chiffre (évite d'avaler les reflets)
      const ov = Math.min(g.ry1, c.y1) - Math.max(g.ry0, c.y0);
      const rh = g.ry1 - g.ry0 + 1, hh = Math.min(rh, c.h);
      return ov > hh * 0.6 && Math.max(rh, c.h) / hh < 1.6 && c.x0 - g.x1 < Math.max(rh, c.h) * 1.4 && (white || hueGap(g.hue, c.hue) < 25);
    });
    if (g) { g.x0 = Math.min(g.x0, c.x0); g.x1 = Math.max(g.x1, c.x1); g.y0 = Math.min(g.y0, c.y0); g.y1 = Math.max(g.y1, c.y1); g.h = g.y1 - g.y0 + 1; g.n++; }
    else groups.push({ x0: c.x0, x1: c.x1, y0: c.y0, y1: c.y1, ry0: c.y0, ry1: c.y1, h: c.h, n: 1, hue: c.hue });
  }
  const found = [];
  for (const g of groups) {
    if (g.h > H * 0.6 || g.x1 - g.x0 < g.h * 0.15) continue;
    const mg = g.h * (opts.margin ?? 0.12);
    const x0 = Math.max(0, g.x0 - mg), y0 = Math.max(0, g.y0 - mg), x1 = Math.min(W, g.x1 + mg), y1 = Math.min(H, g.y1 + mg);
    const zone = { x: x0 / W, y: y0 / H, w: (x1 - x0) / W, h: (y1 - y0) / H, color: white ? '' : String(Math.round(g.hue / 5) * 5), sensitivity: 50, mode: 'segments', join: 0.04 };
    zone.minBrightness = white ? 200 : Math.round(Math.min(230, thr * (opts.mbk ?? 1.0)));
    const res = analyzeZone(board, { ...zone, kind: 'clock' });
    if (!res.ok || res.digits.length > 4) continue;
    const edge = g.x0 <= W * 0.01 || g.x1 >= W * 0.99 || g.y0 <= H * 0.005 && g.x1 - g.x0 < g.h * 0.4;
    found.push({ zone, text: res.text, digits: res.digits.length, seps: res.seps.length, h: g.h, cx: (x0 + x1) / 2 / W, edge, conf: res.conf, hue: g.hue, box: g });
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
  const found = findNumbers(board);
  for (const f of found) if (zones.some((z) => { const px = 0.8 * z.h * board.h / board.w, a = f.zone; return a.x < z.x + z.w + px && a.x + a.w > z.x - px && Math.min(a.y + a.h, z.y + z.h) - Math.max(a.y, z.y) > 0.3 * Math.min(a.h, z.h); })) f.guess = 'taken';
  const pair = foulPair(found, board); return pair && pair.map((f) => ({ field: f.guess, text: f.text, ...f.zone }));
}

function autoDetect(board, opts = {}) {
  const H = board.h, found = findNumbers(board, opts), white = !!opts.white;
  // Devine. Chrono : 3-4 chiffres et un séparateur, à défaut l'un des deux ; puis le plus grand et le plus au centre.
  const central = (f, k = 120) => f.h - Math.abs(f.cx - 0.5) * k - (f.edge ? 60 : 0), full = (f) => (f.digits >= 3 && f.seps ? 1 : 0);
  const clock = found.filter((f) => f.digits >= 3 || f.seps).sort((a, b) => full(b) - full(a) || central(b) - central(a))[0];
  if (clock) clock.guess = 'clock';
  // Scores : on choisit la paire. Grands, de même taille, sur la même ligne, chacun de son côté : un compteur de fautes
  // aussi haut que les scores n'y ressemble pas, et un score qui touche le bord (coins posés trop serrés) reste un score.
  const rest = found.filter((f) => !f.guess && f.digits <= 3), my = (f) => (f.zone.y + f.zone.h / 2) * H;
  let pair = null, best = -Infinity;
  for (const a of rest) for (const b of rest) {
    if (a === b || a.cx > b.cx) continue;
    const v = Math.min(a.h, b.h) - Math.abs(a.h - b.h) - Math.abs(my(a) - my(b)) * 0.5 - (a.cx > 0.5 || b.cx < 0.5 ? 60 : 0)
      + 25 * (Math.min(2, a.digits) + Math.min(2, b.digits)) - 20 * ((a.edge ? 1 : 0) + (b.edge ? 1 : 0)) - (my(a) + my(b)) * 0.05;
    if (v > best) { best = v; pair = [a, b]; }
  }
  if (pair) { pair[0].guess = 'home'; pair[1].guess = 'away'; }
  if (opts.fouls && !white) foulPair(found, board); // avant la période : une faute ne doit pas être prise pour elle
  // période : chiffre seul hors du chrono, au centre avant tout (souvent plus petit que les fautes), jamais un reflet collé au bord
  const inClock = (f) => clock && f.cx > clock.zone.x && f.cx < clock.zone.x + clock.zone.w && f.zone.y + f.zone.h / 2 > clock.zone.y && f.zone.y + f.zone.h / 2 < clock.zone.y + clock.zone.h;
  const per = found.filter((f) => !f.guess && f.digits === 1 && !f.edge && !inClock(f)).sort((a, b) => central(b, 240) - central(a, 240))[0];
  if (per) per.guess = 'period';
  for (const f of found) if (!f.guess) f.guess = 'none';
  if (!found.length && !white) return autoDetect(board, { ...opts, white: true }); // tableau à LED blanches
  return found.map(({ zone, text, guess }) => ({ zone, text, guess }));
}

module.exports = { autoDetect, findFouls, isFoul, decodeJpeg, encodeJpeg, warp, boardSize, analyzeZone, readZones, readBoard, maskToJpeg, glyphFeatures, parseValue };
