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
function litMask(img, zone) {
  const n = img.w * img.h, v = new Uint8Array(n), ok = new Uint8Array(n);
  const hue = zone.color === null || zone.color === undefined || zone.color === '' ? null : Number(zone.color);
  for (let i = 0; i < n; i++) {
    const r = img.data[i * 4], g = img.data[i * 4 + 1], b = img.data[i * 4 + 2];
    const c = rgbToHue(r, g, b);
    v[i] = c.v;
    if (hue === null) ok[i] = 1;
    else {
      let dh = Math.abs(c.h - hue); if (dh > 180) dh = 360 - dh;
      // Les LED très lumineuses saturent vers le blanc : on tolère une faible saturation si très brillant.
      ok[i] = (dh < 45 && c.s > 0.25) || (c.v > 235 && c.s > 0.08 && dh < 70) ? 1 : 0;
    }
  }
  const t0 = otsu(v);
  const sens = zone.sensitivity === undefined ? 50 : Number(zone.sensitivity);
  // sens 50 -> seuil Otsu ; 100 -> seuil * 0.55 ; 0 -> seuil * 1.45
  let thr = t0 * (1 + (50 - sens) / 110);
  thr = Math.max(thr, zone.minBrightness !== undefined ? zone.minBrightness : 70);
  const mask = new Uint8Array(n);
  for (let i = 0; i < n; i++) mask[i] = ok[i] && v[i] >= thr ? 1 : 0;
  return { mask, threshold: Math.round(thr) };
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
  let best = null, bestD = 99;
  for (const [p, d] of PATTERNS) {
    let dist = 0;
    for (const s of SEG_KEYS) if (p.includes(s) !== lit.includes(s)) dist++;
    if (dist < bestD) { bestD = dist; best = d; }
  }
  if (bestD > 1) return { digit: null, conf: 0, segs: lit };
  return { digit: best, conf: bestD === 0 ? 1 : 0.6, segs: lit };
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

function analyzeZone(board, zone) {
  const img = crop(board, zone);
  const { mask, threshold } = litMask(img, zone);
  const join = zone.join === undefined ? 0.04 : Number(zone.join);
  const r = Math.max(0, Math.round(img.h * join));
  let m0 = dilate(mask, img.w, img.h, r);
  m0 = erode(m0, img.w, img.h, Math.max(0, Math.round(r * 0.6)));
  // Chiffres en italique : on essaie plusieurs redressements et on garde la lecture la plus cohérente.
  const shears = zone.mode === 'learned' ? [Number(zone.shear) || 0]
    : (zone.shear !== undefined && zone.shear !== null && zone.shear !== 'auto' ? [Number(zone.shear)] : [0, 0.08, -0.08, 0.16, -0.16, 0.24, -0.24]);
  let best = null;
  for (const sh of shears) {
    const S = shearMask(m0, img.w, img.h, sh);
    const ex = extractDigits(S.m, S.w, S.h, zone);
    const cost = ex.digits.reduce((c, d) => c + (d.digit === null ? 3 : (1 - d.conf) * 2), 0) + Math.abs(sh) * 1.2 + (ex.digits.length ? 0 : 99);
    if (!best || cost < best.cost) best = { cost, sh, S, ex };
  }
  const { digits, seps } = best.ex;
  const m = best.S.m;
  img.w = best.S.w; img.h = best.S.h;
  const ok = digits.length > 0 && digits.every((d) => d.digit !== null);
  const text = digits.map((d) => (d.digit === null ? '?' : d.digit)).join('');
  const out = { text, ok, digits, seps, threshold, shear: best.sh, size: { w: img.w, h: img.h }, mask: m };
  out.value = ok ? parseValue(zone.kind, digits, seps) : null;
  out.conf = digits.length ? Math.min(...digits.map((d) => d.conf)) : 0;
  return out;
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

// ---------- Profil complet ----------
function readBoard(img, profile) {
  const board = warp(img, profile.corners);
  const results = {};
  for (const z of profile.zones || []) {
    try { results[z.id] = analyzeZone(board, z); } catch (e) { results[z.id] = { ok: false, error: e.message }; }
  }
  return { board, results };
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

// ---------- Filtre de stabilité ----------
class Stabilizer {
  constructor(needed = 3) { this.needed = needed; this.last = null; this.count = 0; this.value = null; }
  push(v) {
    const key = v === null || v === undefined ? null : JSON.stringify(v);
    if (key === null) { this.count = 0; this.last = null; return null; }
    if (key === this.last) this.count++; else { this.last = key; this.count = 1; }
    if (this.count >= this.needed && key !== JSON.stringify(this.value)) { this.value = v; return v; }
    return null;
  }
}

// ---------- Détection automatique des nombres du tableau (calibrage en 3 gestes) ----------
// Cherche sur le tableau redressé les groupes de chiffres allumés et devine leur rôle.
function autoDetect(board, opts = {}) {
  const W = board.w, H = board.h, n = W * H;
  // Pixels allumés et colorés (les LED) : on écarte le lettrage blanc peint (LOCAUX, VISITEURS...)
  const hue = new Float32Array(n), mask = new Uint8Array(n);
  const vals = new Uint8Array(n);
  for (let i = 0; i < n; i++) { const c = rgbToHue(board.data[i * 4], board.data[i * 4 + 1], board.data[i * 4 + 2]); hue[i] = c.h; vals[i] = c.v; mask[i] = c.s; }
  const thr = Math.max(150, otsu(vals) * 1.25); // assez haut pour ignorer les reflets
  const white = !!opts.white;
  for (let i = 0; i < n; i++) {
    const c = rgbToHue(board.data[i * 4], board.data[i * 4 + 1], board.data[i * 4 + 2]);
    mask[i] = vals[i] >= thr && (white || c.s > 0.35) ? 1 : 0;
  }
  const r = Math.max(1, Math.round(H * 0.012));
  let m = dilate(mask, W, H, r); m = erode(m, W, H, Math.max(0, Math.round(r * 0.6)));
  const meanHue = (c) => {
    let sx = 0, sy = 0;
    for (let y = c.y0; y <= c.y1; y += 2) for (let x = c.x0; x <= c.x1; x += 2) { const i = y * W + x; if (mask[i]) { const a = hue[i] * Math.PI / 180; sx += Math.cos(a); sy += Math.sin(a); } }
    return ((Math.atan2(sy, sx) * 180 / Math.PI) + 360) % 360;
  };
  const comps = components(m, W, H).map((c) => ({ ...c, w: c.x1 - c.x0 + 1, h: c.y1 - c.y0 + 1 }))
    .filter((c) => c.h > H * 0.07 && c.h < H * 0.65 && c.w < c.h * 1.3 && c.area > c.w * c.h * 0.12)
    .map((c) => ({ ...c, hue: meanHue(c) }));
  comps.sort((a, b) => a.x0 - b.x0);
  const hd = (a, b) => { const d = Math.abs(a - b); return d > 180 ? 360 - d : d; };
  const groups = [];
  for (const c of comps) {
    const g = groups.find((g) => {
      // on compare à la bande de hauteur du premier chiffre (évite d'avaler les reflets)
      const ov = Math.min(g.ry1, c.y1) - Math.max(g.ry0, c.y0);
      const rh = g.ry1 - g.ry0 + 1, hh = Math.min(rh, c.h);
      return ov > hh * 0.6 && Math.max(rh, c.h) / hh < 1.6 && c.x0 - g.x1 < Math.max(rh, c.h) * 1.4 && (white || hd(g.hue, c.hue) < 25);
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
    found.push({ zone, text: res.text, digits: res.digits.length, seps: res.seps.length, h: g.h, cx: (x0 + x1) / 2 / W, edge });
  }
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
  // période : chiffre seul hors du chrono, au centre avant tout (souvent plus petit que les fautes), jamais un reflet collé au bord
  const inClock = (f) => clock && f.cx > clock.zone.x && f.cx < clock.zone.x + clock.zone.w && f.zone.y + f.zone.h / 2 > clock.zone.y && f.zone.y + f.zone.h / 2 < clock.zone.y + clock.zone.h;
  const per = found.filter((f) => !f.guess && f.digits === 1 && !f.edge && !inClock(f)).sort((a, b) => central(b, 240) - central(a, 240))[0];
  if (per) per.guess = 'period';
  for (const f of found) if (!f.guess) f.guess = 'none';
  if (!found.length && !white) return autoDetect(board, { white: true }); // tableau à LED blanches
  return found.map(({ zone, text, guess }) => ({ zone, text, guess }));
}

module.exports = { autoDetect, decodeJpeg, encodeJpeg, warp, boardSize, analyzeZone, readBoard, maskToJpeg, glyphFeatures, Stabilizer, parseValue };
