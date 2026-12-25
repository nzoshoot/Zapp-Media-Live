'use strict';
// ZAPP MEDIA LIVE — les formes des clips et de la carte de fin : les mêmes qu'à l'antenne.
// ffmpeg ne trace que des rectangles : les cases coupées en diagonale, les dégradés d'équipe et les ronds des logos
// sont dessinés ici, dans une image transparente qu'il pose ensuite sur la vidéo.
// Toutes les mesures suivent la suite de Fibonacci ; une coupe recule de 13, 21, 34 ou 55 pour 55, 89, 144 ou 233 de haut : toujours 13,3°.
const fs = require('fs'), zlib = require('zlib');
const { crc32 } = require('./zip');

const NAVY = [8, 18, 38], ACCENT = [46, 123, 255], JAUNE = [255, 212, 59], BLANC = [255, 255, 255];
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hexa = (c) => '0x' + c.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
const mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
// couleur d'une équipe : un dégradé vers la nuit, et une écriture blanche ou marine selon ce qui se lit le mieux (même calcul que « paint » dans overlay.html)
function teinte(color, sinon = '#2E7BFF') {
  const c = rgb(/^#[0-9a-f]{6}$/i.test(color || '') ? color : sinon), clair = 1.05 / (lum(c) + 0.05) < 3.6;
  return { c, c1: clair ? c : mix(c, BLANC, 0.08), c2: mix(c, NAVY, clair ? 0.16 : 0.45), encre: clair ? NAVY : BLANC };
}

class Toile {
  constructor(w, h) { this.w = w; this.h = h; this.px = Buffer.alloc(w * h * 4); }
  point(x, y, c, a) { // par-dessus ce qui est déjà dessiné
    if (a <= 0 || x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4, p = this.px, b = p[i + 3] / 255, o = a + b * (1 - a);
    for (let k = 0; k < 3; k++) p[i + k] = Math.round((c[k] * a + p[i + k] * b * (1 - a)) / o);
    p[i + 3] = Math.round(o * 255);
  }
  // une case : pente du bord gauche (g) et du bord droit (d), couleur unie ou dégradé [de, à, angle]
  case(x, y, w, h, c, { g = 0, d = 0, a = 1 } = {}) {
    const [de, vers, deg] = Array.isArray(c[0]) ? c : [c, c, 180], r = deg * Math.PI / 180, sx = Math.sin(r), sy = -Math.cos(r), L = Math.abs(w * sx) + Math.abs(h * sy);
    const pas = de === vers ? null : Array.from({ length: 256 }, (_, i) => mix(de, vers, i / 255));
    for (let j = 0; j < h; j++) {
      const t = (j + 0.5) / h, x0 = x + g * (1 - t), x1 = x + w - d * t;
      for (let i = Math.floor(x0); i < Math.ceil(x1); i++) {
        const couvre = Math.min(i + 1, x1) - Math.max(i, x0); if (couvre <= 0) continue;
        const k = Math.max(0, Math.min(1, ((i + 0.5 - x - w / 2) * sx + (j + 0.5 - h / 2) * sy) / L + 0.5));
        this.point(i, y + j, pas ? pas[Math.round(k * 255)] : de, Math.min(1, couvre) * a);
      }
    }
    return this;
  }
  rond(cx, cy, r, c, a = 1) {
    for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) this.point(x, y, c, Math.max(0, Math.min(1, r + 0.5 - Math.hypot(x + 0.5 - cx, y + 0.5 - cy))) * a);
    return this;
  }
  png() {
    const brut = Buffer.alloc((this.w * 4 + 1) * this.h);
    for (let y = 0; y < this.h; y++) this.px.copy(brut, y * (this.w * 4 + 1) + 1, y * this.w * 4, (y + 1) * this.w * 4);
    const bloc = (nom, d) => { const t = Buffer.concat([Buffer.from(nom, 'latin1'), d]), l = Buffer.alloc(4), k = Buffer.alloc(4); l.writeUInt32BE(d.length); k.writeUInt32BE(crc32(t) >>> 0); return Buffer.concat([l, t, k]); };
    const tete = Buffer.alloc(13); tete.writeUInt32BE(this.w, 0); tete.writeUInt32BE(this.h, 4); tete[8] = 8; tete[9] = 6;
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloc('IHDR', tete), bloc('IDAT', zlib.deflateSync(brut, { level: 3 })), bloc('IEND', Buffer.alloc(0))]);
  }
}

// largeur d'un texte, lue dans la police elle-même : une case épouse son texte, un nom trop long passe à la taille du dessous
const polices = {};
function police(file) {
  if (polices[file]) return polices[file];
  const d = fs.readFileSync(file), T = {};
  for (let i = 0; i < d.readUInt16BE(4); i++) T[d.toString('latin1', 12 + 16 * i, 16 + 16 * i)] = d.readUInt32BE(20 + 16 * i);
  const em = d.readUInt16BE(T.head + 18), n = d.readUInt16BE(T.hhea + 34), c = T.cmap + d.readUInt32BE(T.cmap + 8), seg = d.readUInt16BE(c + 6) / 2;
  const signe = (u) => {
    for (let i = 0; i < seg; i++) {
      if (u > d.readUInt16BE(c + 14 + 2 * i)) continue;
      const deb = d.readUInt16BE(c + 16 + 2 * seg + 2 * i), ecart = d.readUInt16BE(c + 16 + 4 * seg + 2 * i), o = c + 16 + 6 * seg + 2 * i, r = d.readUInt16BE(o);
      return u < deb ? 0 : r ? (d.readUInt16BE(o + r + 2 * (u - deb)) + ecart) & 65535 : (u + ecart) & 65535;
    }
    return 0;
  };
  return polices[file] = (t) => [...String(t)].reduce((s, ch) => s + d.readUInt16BE(T.hmtx + 4 * Math.min(signe(ch.codePointAt(0)), n - 1)), 0) / em;
}
const largeur = (file, texte, taille) => police(file)(texte) * taille;
// la plus grande taille de l'échelle qui tient ; sinon la plus petite, et le texte est coupé proprement
function ajuste(file, texte, max, tailles) {
  const s = tailles.find((t) => largeur(file, texte, t) <= max); if (s) return { texte, taille: s };
  const taille = tailles[tailles.length - 1]; let t = String(texte); while (t.length > 1 && largeur(file, t + '…', taille) > max) t = t.slice(0, -1).trimEnd();
  return { texte: t + '…', taille };
}

// un nom long passe à la ligne : après une espace d'abord, après un trait d'union seulement s'il le faut, en lignes les plus égales possible
// essais : [taille, lignes permises], de la plus grande à la plus petite
function lignes(file, texte, max, essais) {
  const net = String(texte).trim(), large = (x, taille) => largeur(file, x, taille);
  const ranger = (mots, n) => { // toutes les façons de répartir les mots sur n lignes
    if (n === 1) return [[mots.join('')]];
    const o = []; for (let i = 1; i <= mots.length - n + 1; i++) for (const r of ranger(mots.slice(i), n - 1)) o.push([mots.slice(0, i).join(''), ...r]);
    return o;
  };
  for (const [taille, n] of essais) for (const apres of [/(?<=\s)/, /(?<=[\s-])/]) {
    const mots = net.split(apres);
    for (let k = 1; k <= Math.min(n, mots.length); k++) {
      let mieux = null;
      for (const r of ranger(mots, k)) { const l = r.map((x) => x.trim()), w = Math.max(...l.map((x) => large(x, taille))); if (w <= max && (!mieux || w < mieux.w)) mieux = { w, l }; }
      if (mieux) return { lignes: mieux.l, taille };
    }
  }
  // trop long même en petit : on remplit les lignes, et la dernière est raccourcie
  const [taille, n] = essais[essais.length - 1], brut = [''];
  for (const m of net.split(/(?<=[\s-])/)) { const k = brut.length - 1; if (brut[k] && large((brut[k] + m).trimEnd(), taille) > max) brut.push(m); else brut[k] += m; }
  const L = brut.map((x) => x.trim());
  return { lignes: [...L.slice(0, n - 1), L.slice(n - 1).join(' ')].filter(Boolean).map((x) => ajuste(file, x, max, [taille]).texte), taille };
}

module.exports = { Toile, teinte, largeur, ajuste, lignes, hexa, NAVY, ACCENT, JAUNE, BLANC };
